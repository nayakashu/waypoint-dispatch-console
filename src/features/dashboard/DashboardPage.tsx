import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Link } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DateRangePicker, ErrorState, PageHeader } from "@/components/common";
import {
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Skeleton,
  StatTile,
} from "@/components/ui/display";
import { useLookups } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { metricsRepo, type DashboardMetrics } from "@/data/repositories/metrics";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { RANGE_PRESETS, rangeFromPreset, type RangePresetId } from "@/lib/dates";
import { EXCEPTION_REASON_LABEL, formatNumber, formatPercent } from "@/lib/format";
import { useDepotScope } from "@/stores/depot";
import { useSession } from "@/stores/session";

/** Chart colors kept as literals for SVG fills. */
const COLORS = { onTime: "#16a34a", late: "#f59e0b", failed: "#dc2626", reason: "#6366f1" };

function isPreset(value: string | undefined): value is RangePresetId {
  return RANGE_PRESETS.some((p) => p.id === value);
}

export function DashboardPage() {
  useDocumentTitle("Dashboard");
  const user = useSession((s) => s.user);
  const depotId = useDepotScope((s) => s.depotId) ?? undefined;
  const lookups = useLookups();
  const params = useUrlParams();
  const rawRange = params.get("range");
  const preset: RangePresetId = isPreset(rawRange) ? rawRange : "14d";
  // Round to the minute so the query key is stable between renders.
  const range = useMemo(() => {
    const now = new Date();
    now.setSeconds(0, 0);
    return rangeFromPreset(preset, now);
  }, [preset]);

  const query = useQuery({
    queryKey: queryKeys.metrics.dashboard(
      range.from.toISOString(),
      range.to.toISOString(),
      depotId,
    ),
    queryFn: () => metricsRepo.dashboard(range, depotId),
  });

  const scope = depotId ? (lookups.depots.get(depotId)?.name ?? "this depot") : "the whole network";

  return (
    <>
      <PageHeader
        title={`Welcome back${user ? `, ${user.name.split(" ")[0]}` : ""}`}
        description={`Delivery performance for ${scope}.`}
        actions={<DateRangePicker value={preset} onChange={(v) => params.set({ range: v })} />}
      />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DashboardContent data={query.data} loading={query.isPending} />
      )}
    </>
  );
}

function DashboardContent({
  data,
  loading,
}: {
  data: DashboardMetrics | undefined;
  loading: boolean;
}) {
  const lookups = useLookups();
  if (loading || !data) {
    return (
      <div className="grid gap-4 md:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
        <Skeleton className="h-72 md:col-span-3" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  const maxZone = data.busiestZones[0]?.shipments ?? 1;
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="On time delivery"
          value={formatPercent(data.onTimeRate)}
          hint={`${formatNumber(data.deliveredCount)} delivered in range`}
          tone={data.onTimeRate !== null && data.onTimeRate < 0.9 ? "danger" : "success"}
        />
        <StatTile
          label="In transit"
          value={formatNumber(data.inTransitCount)}
          hint={
            <Link to="/shipments?status=in_transit" className="text-primary hover:underline">
              View shipments
            </Link>
          }
        />
        <StatTile
          label="Open exceptions"
          value={formatNumber(data.openExceptions)}
          hint={`${data.highExceptions} high severity`}
          tone={data.highExceptions > 0 ? "danger" : "neutral"}
        />
        <StatTile
          label="Fleet utilization"
          value={formatPercent(data.fleetUtilization, 0)}
          hint={`${data.vehiclesOnRoute} of ${data.activeVehicles} vehicles on route`}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Deliveries per day" description="On time, late and failed" />
          <CardBody>
            <div className="h-64" role="img" aria-label="Bar chart of deliveries per day">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.daily}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="onTime" stackId="d" fill={COLORS.onTime} name="On time" />
                  <Bar dataKey="late" stackId="d" fill={COLORS.late} name="Late" />
                  <Bar dataKey="failed" stackId="d" fill={COLORS.failed} name="Failed" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Exceptions by reason" />
          <CardBody>
            {data.exceptionsByReason.every((r) => r.count === 0) ? (
              <EmptyState title="No exceptions in range" />
            ) : (
              <div className="h-64" role="img" aria-label="Bar chart of exceptions by reason">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.exceptionsByReason.map((r) => ({
                      name: EXCEPTION_REASON_LABEL[r.reason],
                      count: r.count,
                    }))}
                    layout="vertical"
                  >
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill={COLORS.reason} name="Exceptions" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Busiest zones"
          description="Most shipments promised in the selected range"
        />
        <CardBody className="p-0">
          {data.busiestZones.length === 0 ? (
            <EmptyState title="No shipments in range" />
          ) : (
            <ol className="divide-y">
              {data.busiestZones.map((zone) => (
                <li key={zone.zoneId} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                  <span className="w-48 truncate font-medium">{zone.name}</span>
                  <span className="w-28 truncate text-muted-foreground">
                    {lookups.depots.get(zone.depotId)?.code}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${(zone.shipments / maxZone) * 100}%` }}
                    />
                  </div>
                  <span className="w-24 text-right tabular-nums">
                    {formatNumber(zone.shipments)}
                    {zone.failed ? (
                      <span className="text-danger"> ({zone.failed} failed)</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
