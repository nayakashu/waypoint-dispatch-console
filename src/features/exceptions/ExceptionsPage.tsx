import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Can } from "@/app/guards";
import {
  ErrorState,
  ExceptionSeverityBadge,
  ExceptionStatusBadge,
  FilterBar,
  PageHeader,
  PersonChip,
  SearchInput,
} from "@/components/common";
import { DataTable, Pagination } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Card, DescriptionList, StatTile } from "@/components/ui/display";
import { FormField, Textarea } from "@/components/ui/inputs";
import { Sheet, SheetContent } from "@/components/ui/overlays";
import { MultiSelect } from "@/components/ui/select";
import { useLookups, useToastMutation } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { exceptionsRepo, type ExceptionListParams } from "@/data/repositories/operations";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { formatDateTime, formatRelative } from "@/lib/dates";
import {
  EXCEPTION_REASON_LABEL,
  EXCEPTION_SEVERITY_LABEL,
  EXCEPTION_STATUS_LABEL,
} from "@/lib/format";
import { useDepotScope } from "@/stores/depot";
import {
  EXCEPTION_REASONS,
  EXCEPTION_SEVERITIES,
  EXCEPTION_STATUSES,
  type DeliveryException,
  type ExceptionReason,
  type ExceptionSeverity,
  type ExceptionStatus,
} from "@/types/domain";

function pickValid<T extends string>(values: string[], allowed: readonly T[]): T[] {
  return values.filter((v): v is T => (allowed as readonly string[]).includes(v));
}

/**
 * Exception queue. Feature 2 turns this into a live desk with streaming
 * updates, presence and conflict handling on top of the versioned writes.
 */
export function ExceptionsPage() {
  useDocumentTitle("Exceptions");
  const url = useUrlParams();
  const lookups = useLookups();
  const depotId = useDepotScope((s) => s.depotId) ?? undefined;
  const rawStatus = url.getAll("status");
  const statuses = rawStatus.length
    ? pickValid<ExceptionStatus>(rawStatus, EXCEPTION_STATUSES)
    : (["open", "investigating"] as ExceptionStatus[]);
  const reasons = pickValid<ExceptionReason>(url.getAll("reason"), EXCEPTION_REASONS);
  const severities = pickValid<ExceptionSeverity>(url.getAll("severity"), EXCEPTION_SEVERITIES);
  const search = url.get("q") ?? "";
  const page = url.getNumber("page", 1);
  const selectedId = url.get("exception");

  const params: ExceptionListParams = {
    search,
    statuses,
    reasons,
    severities,
    ...(depotId ? { depotId } : {}),
    page,
  };
  const query = useQuery({
    queryKey: queryKeys.exceptions.list(params),
    queryFn: () => exceptionsRepo.list(params),
    placeholderData: keepPreviousData,
  });
  const openCount = useQuery({
    queryKey: queryKeys.exceptions.list({ statuses: ["open"], ...(depotId ? { depotId } : {}) }),
    queryFn: () => exceptionsRepo.list({ statuses: ["open"], ...(depotId ? { depotId } : {}) }),
  });

  const columns = useMemo<ColumnDef<DeliveryException, unknown>[]>(
    () => [
      {
        id: "severity",
        header: "Severity",
        size: 100,
        cell: ({ row }) => <ExceptionSeverityBadge severity={row.original.severity} />,
      },
      {
        id: "reason",
        header: "Reason",
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="font-medium">{EXCEPTION_REASON_LABEL[row.original.reason]}</p>
            <p className="truncate text-xs text-muted-foreground">{row.original.description}</p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        size: 120,
        cell: ({ row }) => <ExceptionStatusBadge status={row.original.status} />,
      },
      {
        id: "owner",
        header: "Owner",
        size: 170,
        cell: ({ row }) => (
          <PersonChip
            person={row.original.claimedBy ? lookups.people.get(row.original.claimedBy) : undefined}
          />
        ),
      },
      {
        id: "depot",
        header: "Depot",
        size: 120,
        cell: ({ row }) => lookups.depots.get(row.original.depotId)?.name ?? "",
      },
      {
        id: "age",
        header: "Raised",
        size: 120,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{formatRelative(row.original.createdAt)}</span>
        ),
      },
    ],
    [lookups],
  );

  const selected = query.data?.items.find((e) => e.id === selectedId) ?? null;

  return (
    <>
      <PageHeader
        title="Exceptions"
        description="Delivery problems that need a dispatcher. Unresolved items are listed first."
      />
      <section aria-label="Exception summary" className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatTile
          label="Open"
          value={openCount.data?.total ?? "..."}
          tone={openCount.data?.total ? "danger" : "success"}
        />
        <StatTile label="In this view" value={query.data?.total ?? "..."} />
        <StatTile
          label="Depot"
          value={depotId ? (lookups.depots.get(depotId)?.name ?? "") : "All"}
        />
      </section>
      <Card>
        <FilterBar
          active={Boolean(search || rawStatus.length || reasons.length || severities.length)}
          onReset={() => url.clear(["q", "status", "reason", "severity"])}
        >
          <SearchInput
            value={search}
            onChange={(q) => url.set({ q })}
            placeholder="Search shipment or text"
            label="Search exceptions"
          />
          <MultiSelect
            label="Status"
            values={statuses}
            onChange={(v) => url.set({ status: v })}
            options={EXCEPTION_STATUSES.map((s) => ({
              value: s,
              label: EXCEPTION_STATUS_LABEL[s],
            }))}
          />
          <MultiSelect
            label="Reason"
            values={reasons}
            onChange={(v) => url.set({ reason: v })}
            options={EXCEPTION_REASONS.map((r) => ({ value: r, label: EXCEPTION_REASON_LABEL[r] }))}
          />
          <MultiSelect
            label="Severity"
            values={severities}
            onChange={(v) => url.set({ severity: v })}
            options={EXCEPTION_SEVERITIES.map((s) => ({
              value: s,
              label: EXCEPTION_SEVERITY_LABEL[s],
            }))}
          />
        </FilterBar>
        {query.isError ? (
          <div className="p-4">
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable
              caption="Exceptions"
              data={query.data?.items ?? []}
              columns={columns}
              loading={query.isPending}
              onRowClick={(e) => url.set({ exception: e.id }, { resetPage: false })}
              getRowId={(e) => e.id}
              emptyTitle="No exceptions in this view"
            />
            {query.data ? (
              <Pagination
                page={query.data.page}
                pageSize={query.data.pageSize}
                total={query.data.total}
                onPageChange={(p) => url.set({ page: p })}
              />
            ) : null}
          </>
        )}
      </Card>
      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => (open ? null : url.set({ exception: null }, { resetPage: false }))}
      >
        {selected ? <ExceptionPanel exception={selected} /> : null}
      </Sheet>
    </>
  );
}

function ExceptionPanel({ exception }: { exception: DeliveryException }) {
  const lookups = useLookups();
  const [resolution, setResolution] = useState("");
  const [error, setError] = useState<string | null>(null);
  const invalidate = [queryKeys.exceptions.all];
  const claim = useToastMutation({
    mutationFn: () => exceptionsRepo.claim(exception.id, exception.version),
    invalidate,
    success: "Exception claimed",
  });
  const resolve = useToastMutation({
    mutationFn: (text: string) => exceptionsRepo.resolve(exception.id, exception.version, text),
    invalidate: [...invalidate, queryKeys.shipments.all],
    success: "Exception resolved",
    onSuccess: () => setResolution(""),
  });
  const resolved = exception.status === "resolved";

  return (
    <SheetContent
      title={EXCEPTION_REASON_LABEL[exception.reason]}
      description={`Raised ${formatDateTime(exception.createdAt)}`}
    >
      <div className="flex flex-col gap-5">
        <DescriptionList
          items={[
            { label: "Status", value: <ExceptionStatusBadge status={exception.status} /> },
            { label: "Severity", value: <ExceptionSeverityBadge severity={exception.severity} /> },
            {
              label: "Shipment",
              value: (
                <Link
                  to={`/shipments/${exception.shipmentId}`}
                  className="text-primary hover:underline"
                >
                  Open shipment
                </Link>
              ),
            },
            { label: "Depot", value: lookups.depots.get(exception.depotId)?.name ?? "" },
            {
              label: "Owner",
              value: (
                <PersonChip
                  person={exception.claimedBy ? lookups.people.get(exception.claimedBy) : undefined}
                />
              ),
            },
            { label: "Description", value: exception.description },
            { label: "Resolution", value: exception.resolution ?? "None yet" },
            { label: "Version", value: exception.version },
          ]}
        />
        {!resolved ? (
          <Can permission="exception:resolve">
            <div className="flex flex-col gap-3 border-t pt-4">
              {exception.status === "open" ? (
                <Button
                  variant="secondary"
                  loading={claim.isPending}
                  onClick={() => claim.mutate()}
                >
                  Claim
                </Button>
              ) : null}
              <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (resolution.trim().length < 5) {
                    setError("Describe the resolution");
                    return;
                  }
                  setError(null);
                  resolve.mutate(resolution);
                }}
              >
                <FormField label="Resolution" error={error ?? undefined}>
                  {(a) => (
                    <Textarea
                      {...a}
                      rows={3}
                      value={resolution}
                      onChange={(e) => setResolution(e.target.value)}
                      placeholder="Redelivery booked for tomorrow morning"
                    />
                  )}
                </FormField>
                <div>
                  <Button type="submit" loading={resolve.isPending}>
                    Resolve
                  </Button>
                </div>
              </form>
            </div>
          </Can>
        ) : null}
      </div>
    </SheetContent>
  );
}
