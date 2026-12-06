import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import {
  ErrorState,
  FilterBar,
  PageHeader,
  SearchInput,
  VehicleStatusBadge,
} from "@/components/common";
import { DataTable, Pagination } from "@/components/data-table";
import { sortingFromParam, sortingToParam } from "@/components/table-sort";
import { Card, StatTile } from "@/components/ui/display";
import { MultiSelect } from "@/components/ui/select";
import { useLookups } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import {
  vehiclesRepo,
  type VehicleListParams,
  type VehicleSortKey,
} from "@/data/repositories/catalog";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { formatRelative } from "@/lib/dates";
import {
  VEHICLE_STATUS_LABEL,
  VEHICLE_TYPE_LABEL,
  formatNumber,
  formatVolume,
  formatWeight,
} from "@/lib/format";
import { useDepotScope } from "@/stores/depot";
import {
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  type Vehicle,
  type VehicleStatus,
  type VehicleType,
} from "@/types/domain";

const SORT_KEYS: readonly VehicleSortKey[] = ["plate", "type", "status", "odometerKm"];

export function VehiclesListPage() {
  useDocumentTitle("Fleet");
  const navigate = useNavigate();
  const url = useUrlParams();
  const lookups = useLookups();
  const depotId = useDepotScope((s) => s.depotId) ?? undefined;
  const types = url
    .getAll("type")
    .filter((t): t is VehicleType => (VEHICLE_TYPES as readonly string[]).includes(t));
  const statuses = url
    .getAll("status")
    .filter((s): s is VehicleStatus => (VEHICLE_STATUSES as readonly string[]).includes(s));
  const search = url.get("q") ?? "";
  const sorting = sortingFromParam(url.get("sort") ?? "plate:asc");
  const sortFirst = sorting[0];
  const params: VehicleListParams = {
    search,
    types,
    statuses,
    ...(depotId ? { depotId } : {}),
    page: url.getNumber("page", 1),
    ...(sortFirst && (SORT_KEYS as readonly string[]).includes(sortFirst.id)
      ? { sort: { id: sortFirst.id as VehicleSortKey, desc: sortFirst.desc } }
      : {}),
  };
  const query = useQuery({
    queryKey: queryKeys.vehicles.list(params),
    queryFn: () => vehiclesRepo.list(params),
    placeholderData: keepPreviousData,
  });

  const fleet = useMemo(() => {
    const all = Array.from(lookups.vehicles.values()).filter(
      (v) => !depotId || v.depotId === depotId,
    );
    const count = (status: VehicleStatus) => all.filter((v) => v.status === status).length;
    return {
      total: all.length,
      onRoute: count("on_route"),
      available: count("available"),
      down: count("maintenance") + count("out_of_service"),
    };
  }, [lookups.vehicles, depotId]);

  const columns = useMemo<ColumnDef<Vehicle, unknown>[]>(
    () => [
      {
        id: "plate",
        header: "Plate",
        size: 120,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.plate}</span>,
      },
      {
        id: "type",
        header: "Type",
        size: 120,
        cell: ({ row }) => VEHICLE_TYPE_LABEL[row.original.type],
      },
      {
        id: "status",
        header: "Status",
        size: 140,
        cell: ({ row }) => <VehicleStatusBadge status={row.original.status} />,
      },
      {
        id: "capacity",
        header: "Capacity",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {formatWeight(row.original.capacity.weightKg)},{" "}
            {formatVolume(row.original.capacity.volumeM3)}, {row.original.capacity.pallets} pallets
          </span>
        ),
      },
      {
        id: "depot",
        header: "Depot",
        enableSorting: false,
        size: 130,
        cell: ({ row }) => lookups.depots.get(row.original.depotId)?.name ?? "",
      },
      {
        id: "odometerKm",
        header: "Odometer",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">{formatNumber(row.original.odometerKm)} km</span>
        ),
      },
      {
        id: "ping",
        header: "Last ping",
        enableSorting: false,
        size: 130,
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.lastPingAt ? formatRelative(row.original.lastPingAt) : "Never"}
          </span>
        ),
      },
    ],
    [lookups],
  );

  return (
    <>
      <PageHeader title="Fleet" description="Vehicles, capacity and availability by depot." />
      <section aria-label="Fleet summary" className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Vehicles" value={fleet.total} />
        <StatTile label="On route" value={fleet.onRoute} />
        <StatTile label="Available" value={fleet.available} tone="success" />
        <StatTile label="In the shop" value={fleet.down} tone={fleet.down ? "danger" : "neutral"} />
      </section>
      <Card>
        <FilterBar
          active={Boolean(search || types.length || statuses.length)}
          onReset={() => url.clear(["q", "type", "status"])}
        >
          <SearchInput
            value={search}
            onChange={(q) => url.set({ q })}
            placeholder="Search plate"
            label="Search vehicles"
          />
          <MultiSelect
            label="Type"
            values={types}
            onChange={(v) => url.set({ type: v })}
            options={VEHICLE_TYPES.map((t) => ({ value: t, label: VEHICLE_TYPE_LABEL[t] }))}
          />
          <MultiSelect
            label="Status"
            values={statuses}
            onChange={(v) => url.set({ status: v })}
            options={VEHICLE_STATUSES.map((s) => ({ value: s, label: VEHICLE_STATUS_LABEL[s] }))}
          />
        </FilterBar>
        {query.isError ? (
          <div className="p-4">
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable
              caption="Vehicles"
              data={query.data?.items ?? []}
              columns={columns}
              loading={query.isPending}
              sorting={sorting}
              onSortingChange={(updater) => {
                const next: SortingState =
                  typeof updater === "function" ? updater(sorting) : updater;
                url.set({ sort: sortingToParam(next) });
              }}
              onRowClick={(v) => navigate(`/fleet/${v.id}`)}
              getRowId={(v) => v.id}
              emptyTitle="No vehicles match these filters"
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
