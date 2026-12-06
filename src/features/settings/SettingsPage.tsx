import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { useStore } from "zustand";
import { z } from "zod";
import { ErrorState, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardBody,
  CardHeader,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/display";
import { FormField, Input, Switch } from "@/components/ui/inputs";
import { Select } from "@/components/ui/select";
import { useToastMutation } from "@/data/hooks";
import { resetDb } from "@/data/instance";
import { queryKeys } from "@/data/queryKeys";
import { peopleRepo } from "@/data/repositories/catalog";
import { settingsRepo } from "@/data/repositories/admin";
import { networkStore } from "@/data/simulate";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { COMMON_TIMEZONES } from "@/lib/dates";
import { EXCEPTION_SEVERITY_LABEL } from "@/lib/format";
import { useDepots } from "@/data/hooks";
import { useSession, usePermission } from "@/stores/session";
import {
  EXCEPTION_SEVERITIES,
  type NotificationPrefs,
  type OrgSettings,
  type Person,
} from "@/types/domain";

const TABS = ["profile", "notifications", "organization", "developer"] as const;
type Tab = (typeof TABS)[number];

export function SettingsPage() {
  useDocumentTitle("Settings");
  const url = useUrlParams();
  const canOrg = usePermission("settings:org");
  const raw = url.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? "") ? (raw as Tab) : "profile";
  const user = useSession((s) => s.user);
  if (!user) return null;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your profile, notifications and workspace configuration."
      />
      <Tabs value={tab} onValueChange={(v) => url.set({ tab: v })}>
        <TabsList aria-label="Settings sections">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          {canOrg ? <TabsTrigger value="organization">Organization</TabsTrigger> : null}
          <TabsTrigger value="developer">Developer</TabsTrigger>
        </TabsList>
        <div className="mt-4 max-w-2xl">
          <TabsContent value="profile">
            <ProfileForm person={user} />
          </TabsContent>
          <TabsContent value="notifications">
            <NotificationsForm personId={user.id} />
          </TabsContent>
          {canOrg ? (
            <TabsContent value="organization">
              <OrganizationForm />
            </TabsContent>
          ) : null}
          <TabsContent value="developer">
            <DeveloperPanel />
          </TabsContent>
        </div>
      </Tabs>
    </>
  );
}

/* ---------- Profile ---------- */

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  title: z.string().trim().min(2, "Title is required"),
  timezone: z.string().min(1),
  depotId: z.string().min(1, "Choose a home depot"),
});
type ProfileValues = z.infer<typeof profileSchema>;

function ProfileForm({ person }: { person: Person }) {
  const refreshUser = useSession((s) => s.refreshUser);
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: person.name,
      title: person.title,
      timezone: person.timezone,
      depotId: person.depotId,
    },
  });
  const save = useToastMutation({
    mutationFn: (values: ProfileValues) => peopleRepo.updateProfile(person.id, values),
    invalidate: [queryKeys.people.all],
    success: "Profile saved",
    onSuccess: (next) => {
      refreshUser();
      form.reset({
        name: next.name,
        title: next.title,
        timezone: next.timezone,
        depotId: next.depotId,
      });
    },
  });
  const { errors, isDirty } = form.formState;
  const zones = Array.from(new Set<string>([...COMMON_TIMEZONES, person.timezone]));
  const depots = useDepots();
  return (
    <Card>
      <CardHeader title="Profile" description={person.email} />
      <CardBody>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit((v) => save.mutate(v))}
        >
          <FormField label="Full name" required error={errors.name?.message}>
            {(a) => <Input {...a} {...form.register("name")} />}
          </FormField>
          <FormField label="Job title" required error={errors.title?.message}>
            {(a) => <Input {...a} {...form.register("title")} />}
          </FormField>
          <FormField label="Timezone">
            {(a) => (
              <Controller
                control={form.control}
                name="timezone"
                render={({ field }) => (
                  <Select
                    {...a}
                    value={field.value}
                    onValueChange={field.onChange}
                    options={zones.map((z) => ({ value: z, label: z }))}
                  />
                )}
              />
            )}
          </FormField>
          <FormField label="Home depot" error={errors.depotId?.message}>
            {(a) => (
              <Controller
                control={form.control}
                name="depotId"
                render={({ field }) => (
                  <Select
                    {...a}
                    value={field.value}
                    onValueChange={field.onChange}
                    options={(depots.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
                  />
                )}
              />
            )}
          </FormField>
          <div>
            <Button type="submit" loading={save.isPending} disabled={!isDirty}>
              Save profile
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

/* ---------- Notifications ---------- */

function NotificationsForm({ personId }: { personId: string }) {
  const query = useQuery({
    queryKey: queryKeys.settings.notifications(personId),
    queryFn: () => settingsRepo.notifications(personId),
  });
  if (query.isPending) return <Skeleton className="h-48" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <NotificationsEditor prefs={query.data} />;
}

function NotificationsEditor({ prefs }: { prefs: NotificationPrefs }) {
  const form = useForm<NotificationPrefs>({ defaultValues: prefs });
  const save = useToastMutation({
    mutationFn: (values: NotificationPrefs) => settingsRepo.updateNotifications(values),
    invalidate: [queryKeys.settings.notifications(prefs.personId)],
    success: "Notification preferences saved",
    onSuccess: (next) => form.reset(next),
  });
  const channels: Array<{ name: "email" | "sms" | "push"; label: string }> = [
    { name: "email", label: "Email" },
    { name: "sms", label: "SMS" },
    { name: "push", label: "Push" },
  ];
  return (
    <Card>
      <CardHeader
        title="Notifications"
        description="How Waypoint alerts you about delivery exceptions"
      />
      <CardBody>
        <form className="flex flex-col gap-5" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-medium">Channels</legend>
            {channels.map((c) => (
              <label key={c.name} className="flex items-center gap-3 text-sm">
                <Controller
                  control={form.control}
                  name={c.name}
                  render={({ field }) => (
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      aria-label={c.label}
                    />
                  )}
                />
                {c.label}
              </label>
            ))}
          </fieldset>
          <FormField
            label="Minimum exception severity"
            hint="You will not be alerted below this severity"
          >
            {(a) => (
              <Controller
                control={form.control}
                name="minimumExceptionSeverity"
                render={({ field }) => (
                  <Select
                    {...a}
                    value={field.value}
                    onValueChange={field.onChange}
                    options={EXCEPTION_SEVERITIES.map((s) => ({
                      value: s,
                      label: EXCEPTION_SEVERITY_LABEL[s],
                    }))}
                  />
                )}
              />
            )}
          </FormField>
          <label className="flex items-center gap-3 text-sm">
            <Controller
              control={form.control}
              name="dailyDigest"
              render={({ field }) => (
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  aria-label="Daily digest"
                />
              )}
            />
            Send me a daily performance digest
          </label>
          <div>
            <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
              Save preferences
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

/* ---------- Organization ---------- */

const orgSchema = z.object({
  name: z.string().trim().min(2, "Organization name is required"),
  defaultTimezone: z.string().min(1),
  currency: z.string().regex(/^[A-Z]{3}$/, "Use a three letter code such as CAD"),
  onTimeTarget: z
    .number({ error: "Enter a target" })
    .gt(0, "Must be above 0")
    .max(1, "Must be 1 or less"),
  lateGraceMinutes: z.number({ error: "Enter minutes" }).int().min(0, "Cannot be negative"),
  averageSpeedKph: z
    .number({ error: "Enter a speed" })
    .min(10, "At least 10")
    .max(120, "At most 120"),
});

function OrganizationForm() {
  const query = useQuery({ queryKey: queryKeys.settings.org, queryFn: () => settingsRepo.org() });
  if (query.isPending) return <Skeleton className="h-64" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <OrganizationEditor settings={query.data} />;
}

function OrganizationEditor({ settings }: { settings: OrgSettings }) {
  const form = useForm<OrgSettings>({ resolver: zodResolver(orgSchema), defaultValues: settings });
  const save = useToastMutation({
    mutationFn: (values: OrgSettings) => settingsRepo.updateOrg(values),
    invalidate: [queryKeys.settings.org],
    success: "Organization settings saved",
    onSuccess: (next) => form.reset(next),
  });
  const { errors } = form.formState;
  return (
    <Card>
      <CardHeader title="Organization" description="Applies to everyone in the workspace" />
      <CardBody>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit((v) => save.mutate(v))}
        >
          <FormField label="Organization name" required error={errors.name?.message}>
            {(a) => <Input {...a} {...form.register("name")} />}
          </FormField>
          <FormField label="Default timezone">
            {(a) => (
              <Controller
                control={form.control}
                name="defaultTimezone"
                render={({ field }) => (
                  <Select
                    {...a}
                    value={field.value}
                    onValueChange={field.onChange}
                    options={COMMON_TIMEZONES.map((z) => ({ value: z, label: z }))}
                  />
                )}
              />
            )}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Currency" error={errors.currency?.message}>
              {(a) => <Input {...a} {...form.register("currency")} />}
            </FormField>
            <FormField
              label="On time target"
              hint="Fraction between 0 and 1, for example 0.95"
              error={errors.onTimeTarget?.message}
            >
              {(a) => (
                <Input
                  type="number"
                  step="0.01"
                  {...a}
                  {...form.register("onTimeTarget", { valueAsNumber: true })}
                />
              )}
            </FormField>
            <FormField
              label="Late grace minutes"
              hint="Minutes after a window closes before a stop counts as late"
              error={errors.lateGraceMinutes?.message}
            >
              {(a) => (
                <Input
                  type="number"
                  min={0}
                  {...a}
                  {...form.register("lateGraceMinutes", { valueAsNumber: true })}
                />
              )}
            </FormField>
            <FormField
              label="Average speed (km/h)"
              hint="Used for ETA estimates"
              error={errors.averageSpeedKph?.message}
            >
              {(a) => (
                <Input
                  type="number"
                  {...a}
                  {...form.register("averageSpeedKph", { valueAsNumber: true })}
                />
              )}
            </FormField>
          </div>
          <div>
            <Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>
              Save organization
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

/* ---------- Developer: simulated network ---------- */

function DeveloperPanel() {
  const network = useStore(networkStore);
  const client = useQueryClient();
  const refreshUser = useSession((s) => s.refreshUser);
  return (
    <Card>
      <CardHeader
        title="Simulated network"
        description="Tune latency and failures of the in-memory API to exercise loading and error states."
      />
      <CardBody className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Minimum latency (ms)">
            {(a) => (
              <Input
                type="number"
                min={0}
                {...a}
                value={network.minLatencyMs}
                onChange={(e) => network.set({ minLatencyMs: Math.max(0, Number(e.target.value)) })}
              />
            )}
          </FormField>
          <FormField label="Maximum latency (ms)">
            {(a) => (
              <Input
                type="number"
                min={0}
                {...a}
                value={network.maxLatencyMs}
                onChange={(e) => network.set({ maxLatencyMs: Math.max(0, Number(e.target.value)) })}
              />
            )}
          </FormField>
          <FormField
            label="Query failure rate"
            hint={`${Math.round(network.queryFailureRate * 100)}% of reads fail`}
          >
            {(a) => (
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                {...a}
                value={network.queryFailureRate}
                onChange={(e) => network.set({ queryFailureRate: Number(e.target.value) })}
              />
            )}
          </FormField>
          <FormField
            label="Mutation failure rate"
            hint={`${Math.round(network.mutationFailureRate * 100)}% of writes fail`}
          >
            {(a) => (
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                {...a}
                value={network.mutationFailureRate}
                onChange={(e) => network.set({ mutationFailureRate: Number(e.target.value) })}
              />
            )}
          </FormField>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => network.reset()}>
            Reset network
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              resetDb();
              refreshUser();
              client.clear();
              toast.success("Demo data reseeded");
            }}
          >
            <RotateCcw />
            Reseed demo data
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
