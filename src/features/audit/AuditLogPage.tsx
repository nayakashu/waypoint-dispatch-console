import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { ErrorState, FilterBar, PageHeader, PersonChip, SearchInput } from "@/components/common";
import { DataTable, Pagination } from "@/components/data-table";
import { Badge, Card, type BadgeProps } from "@/components/ui/display";
import { Select } from "@/components/ui/select";
import { useLookups } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { auditRepo, type AuditListParams } from "@/data/repositories/admin";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/format";
import {
  AUDIT_ACTIONS,
  ENTITY_NAMES,
  type AuditAction,
  type AuditEntry,
  type EntityName,
} from "@/types/domain";

const ACTION_TONE: Record<AuditAction, BadgeProps["tone"]> = {
  create: "success",
  update: "info",
  delete: "danger",
};

export function AuditLogPage() {
  useDocumentTitle("Audit log");
  const url = useUrlParams();
  const lookups = useLookups();
  const search = url.get("q") ?? "";
  const entityRaw = url.get("entity");
  const actionRaw = url.get("action");
  const entity = (ENTITY_NAMES as readonly string[]).includes(entityRaw ?? "")
    ? (entityRaw as EntityName)
    : undefined;
  const action = (AUDIT_ACTIONS as readonly string[]).includes(actionRaw ?? "")
    ? (actionRaw as AuditAction)
    : undefined;
  const params: AuditListParams = {
    search,
    page: url.getNumber("page", 1),
    ...(entity ? { entity } : {}),
    ...(action ? { action } : {}),
  };
  const query = useQuery({
    queryKey: queryKeys.audit.list(params),
    queryFn: () => auditRepo.list(params),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<AuditEntry, unknown>[]>(
    () => [
      {
        id: "when",
        header: "When",
        size: 170,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {formatDateTime(row.original.createdAt)}
          </span>
        ),
      },
      {
        id: "actor",
        header: "Actor",
        size: 200,
        cell: ({ row }) => <PersonChip person={lookups.people.get(row.original.actorId)} />,
      },
      {
        id: "action",
        header: "Action",
        size: 100,
        cell: ({ row }) => (
          <Badge tone={ACTION_TONE[row.original.action]}>{titleCase(row.original.action)}</Badge>
        ),
      },
      {
        id: "entity",
        header: "Entity",
        size: 110,
        cell: ({ row }) => titleCase(row.original.entity),
      },
      { id: "summary", header: "Summary", cell: ({ row }) => row.original.summary },
    ],
    [lookups],
  );

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every change made through Waypoint, newest first."
      />
      <Card>
        <FilterBar
          active={Boolean(search || entity || action)}
          onReset={() => url.clear(["q", "entity", "action"])}
        >
          <SearchInput
            value={search}
            onChange={(q) => url.set({ q })}
            placeholder="Search summaries"
            label="Search audit log"
          />
          <div className="w-40">
            <Select
              aria-label="Entity"
              value={entity ?? "all"}
              onValueChange={(v) => url.set({ entity: v === "all" ? null : v })}
              options={[
                { value: "all", label: "All entities" },
                ...ENTITY_NAMES.map((e) => ({ value: e, label: titleCase(e) })),
              ]}
            />
          </div>
          <div className="w-36">
            <Select
              aria-label="Action"
              value={action ?? "all"}
              onValueChange={(v) => url.set({ action: v === "all" ? null : v })}
              options={[
                { value: "all", label: "All actions" },
                ...AUDIT_ACTIONS.map((a) => ({ value: a, label: titleCase(a) })),
              ]}
            />
          </div>
        </FilterBar>
        {query.isError ? (
          <div className="p-4">
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable
              caption="Audit entries"
              data={query.data?.items ?? []}
              columns={columns}
              loading={query.isPending}
              getRowId={(e) => e.id}
              emptyTitle="No matching entries"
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
    </>
  );
}
