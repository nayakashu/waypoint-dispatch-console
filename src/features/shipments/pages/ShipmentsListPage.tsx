import type { ColumnDef, SortingState } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { Can } from "@/app/guards";
import {
  ErrorState,
  FilterBar,
  PageHeader,
  PriorityBadge,
  SearchInput,
  ShipmentStatusBadge,
} from "@/components/common";
import { DataTable, Pagination } from "@/components/data-table";
import { sortingFromParam, sortingToParam } from "@/components/table-sort";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Input } from "@/components/ui/inputs";
import { Combobox, MultiSelect } from "@/components/ui/select";
import { useLookups } from "@/data/hooks";
import type { ShipmentListParams, ShipmentSortKey } from "@/data/repositories/shipments";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { formatTime } from "@/lib/dates";
import { PRIORITY_LABEL, SHIPMENT_STATUS_LABEL, formatWeight } from "@/lib/format";
import { isOverdue } from "@/lib/shipmentStatus";
import { useDepotScope } from "@/stores/depot";
import {
  PRIORITIES,
  SHIPMENT_STATUSES,
  type Priority,
  type Shipment,
  type ShipmentStatus,
} from "@/types/domain";
import { useCreateShipment, useShipments } from "../api";
import { ShipmentFormDialog } from "../components/ShipmentFormDialog";

const SORT_KEYS: readonly ShipmentSortKey[] = [
  "reference",
  "status",
  "priority",
  "promisedDate",
  "createdAt",
  "weightKg",
];
const PAGE_SIZE = 20;

function pickValid<T extends string>(values: string[], allowed: readonly T[]): T[] {
  return values.filter((v): v is T => (allowed as readonly string[]).includes(v));
}

export function ShipmentsListPage() {
  useDocumentTitle("Shipments");
  const navigate = useNavigate();
  const url = useUrlParams();
  const lookups = useLookups();
  const scopedDepot = useDepotScope((s) => s.depotId);

  const statuses = pickValid<ShipmentStatus>(url.getAll("status"), SHIPMENT_STATUSES);
  const priorities = pickValid<Priority>(url.getAll("priority"), PRIORITIES);
  const sorting = sortingFromParam(url.get("sort") ?? "createdAt:desc");
  const sortFirst = sorting[0];
  const search = url.get("q") ?? "";
  const customerId = url.get("customer");
  const promisedDate = url.get("date");
  const page = url.getNumber("page", 1);

  const params: ShipmentListParams = {
    search,
    statuses,
    priorities,
    ...(scopedDepot ? { depotId: scopedDepot } : {}),
    ...(customerId ? { customerId } : {}),
    ...(promisedDate ? { promisedDate } : {}),
    page,
    pageSize: PAGE_SIZE,
    ...(sortFirst && (SORT_KEYS as readonly string[]).includes(sortFirst.id)
      ? { sort: { id: sortFirst.id as ShipmentSortKey, desc: sortFirst.desc } }
      : {}),
  };
  const query = useShipments(params);

  const creating = url.get("new") === "1";
  const create = useCreateShipment((shipment) => {
    url.set({ new: null });
    navigate(`/shipments/${shipment.id}`);
  });

  const columns = useMemo<ColumnDef<Shipment, unknown>[]>(
    () => [
      {
        accessorKey: "reference",
        id: "reference",
        header: "Reference",
        size: 120,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.reference}</span>,
      },
      {
        id: "customer",
        header: "Customer",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="truncate font-medium">
              {lookups.customers.get(row.original.customerId)?.name ?? "Unknown customer"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {row.original.destination.address}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        id: "status",
        header: "Status",
        size: 120,
        cell: ({ row }) => <ShipmentStatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "priority",
        id: "priority",
        header: "Priority",
        size: 110,
        cell: ({ row }) => <PriorityBadge priority={row.original.priority} />,
      },
      {
        id: "promisedDate",
        header: "Window",
        size: 170,
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.promisedDate} {formatTime(row.original.timeWindow.start)} to{" "}
            {formatTime(row.original.timeWindow.end)}
            {isOverdue(row.original) ? (
              <span className="ml-1 text-xs font-medium text-danger">Overdue</span>
            ) : null}
          </span>
        ),
      },
      {
        id: "weightKg",
        header: "Weight",
        size: 90,
        cell: ({ row }) => (
          <span className="tabular-nums">{formatWeight(row.original.totals.weightKg)}</span>
        ),
      },
      {
        id: "depot",
        header: "Depot",
        enableSorting: false,
        size: 120,
        cell: ({ row }) => lookups.depots.get(row.original.depotId)?.name ?? "",
      },
    ],
    [lookups],
  );

  const filtersActive = Boolean(
    search || statuses.length || priorities.length || customerId || promisedDate,
  );

  return (
    <>
      <PageHeader
        title="Shipments"
        description={
          scopedDepot
            ? `Shipments for ${lookups.depots.get(scopedDepot)?.name ?? "the selected depot"}.`
            : "Every shipment across the network, newest first."
        }
        actions={
          <Can permission="shipment:write">
            <Button onClick={() => url.set({ new: "1" }, { resetPage: false })}>
              <Plus />
              New shipment
            </Button>
          </Can>
        }
      />
      <Card>
        <FilterBar
          active={filtersActive}
          onReset={() => url.clear(["q", "status", "priority", "customer", "date"])}
        >
          <SearchInput
            value={search}
            onChange={(q) => url.set({ q })}
            placeholder="Search reference or address"
            label="Search shipments"
          />
          <MultiSelect
            label="Status"
            values={statuses}
            onChange={(v) => url.set({ status: v })}
            options={SHIPMENT_STATUSES.map((s) => ({ value: s, label: SHIPMENT_STATUS_LABEL[s] }))}
          />
          <MultiSelect
            label="Priority"
            values={priorities}
            onChange={(v) => url.set({ priority: v })}
            options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
          />
          <div className="w-52">
            <Combobox
              clearable
              value={customerId ?? null}
              onChange={(v) => url.set({ customer: v })}
              placeholder="All customers"
              options={Array.from(lookups.customers.values()).map((c) => ({
                value: c.id,
                label: c.name,
              }))}
            />
          </div>
          <Input
            type="date"
            aria-label="Delivery date"
            className="w-40"
            value={promisedDate ?? ""}
            onChange={(e) => url.set({ date: e.target.value || null })}
          />
        </FilterBar>
        {query.isError ? (
          <div className="p-4">
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable
              caption="Shipments"
              data={query.data?.items ?? []}
              columns={columns}
              loading={query.isPending}
              sorting={sorting}
              onSortingChange={(updater) => {
                const next: SortingState =
                  typeof updater === "function" ? updater(sorting) : updater;
                url.set({ sort: sortingToParam(next) });
              }}
              onRowClick={(shipment) => navigate(`/shipments/${shipment.id}`)}
              getRowId={(shipment) => shipment.id}
              emptyTitle={filtersActive ? "No shipments match these filters" : "No shipments yet"}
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
      <ShipmentFormDialog
        open={creating}
        onOpenChange={(open) => url.set({ new: open ? "1" : null }, { resetPage: false })}
        submitting={create.isPending}
        onSubmit={(input) => create.mutate(input)}
      />
    </>
  );
}
