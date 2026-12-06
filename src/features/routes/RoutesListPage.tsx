import type { ColumnDef } from "@tanstack/react-table";
import { addDays, format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router";
import {
  ErrorState,
  FilterBar,
  PageHeader,
  PersonChip,
  RouteStatusBadge,
  UtilizationBar,
} from "@/components/common";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Badge, Card, StatTile } from "@/components/ui/display";
import { Input } from "@/components/ui/inputs";
import { MultiSelect } from "@/components/ui/select";
import { useLookups } from "@/data/hooks";
import type { RouteSummary } from "@/data/repositories/operations";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { ROUTE_STATUS_LABEL, formatKm, formatNumber } from "@/lib/format";
import { useDepotScope } from "@/stores/depot";
import { ROUTE_STATUSES, type RouteStatus } from "@/types/domain";
import { useRouteSummaries, useUnplannedShipments } from "./api";

function shiftDate(date: string, days: number): string {
  return format(addDays(parseISO(date), days), "yyyy-MM-dd");
}

export function RoutesListPage() {
  useDocumentTitle("Routes");
  const navigate = useNavigate();
  const url = useUrlParams();
  const lookups = useLookups();
  const depotId = useDepotScope((s) => s.depotId) ?? undefined;
  const today = format(new Date(), "yyyy-MM-dd");
  const date = url.get("date") ?? today;
  const statuses = url
    .getAll("status")
    .filter((s): s is RouteStatus => (ROUTE_STATUSES as readonly string[]).includes(s));

  const params = { date, ...(depotId ? { depotId } : {}), statuses };
  const query = useRouteSummaries(params);
  const unplanned = useUnplannedShipments(date, depotId);

  const totals = useMemo(() => {
    const rows = query.data ?? [];
    return {
      routes: rows.length,
      stops: rows.reduce((n, r) => n + r.stopCount, 0),
      distance: rows.reduce((n, r) => n + r.distanceKm, 0),
      late: rows.reduce((n, r) => n + r.lateStops, 0),
    };
  }, [query.data]);

  const columns = useMemo<ColumnDef<RouteSummary, unknown>[]>(
    () => [
      {
        id: "code",
        header: "Route",
        size: 150,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.route.code}</span>,
      },
      {
        id: "status",
        header: "Status",
        size: 120,
        cell: ({ row }) => <RouteStatusBadge status={row.original.route.status} />,
      },
      {
        id: "driver",
        header: "Driver",
        cell: ({ row }) => {
          const driver = row.original.route.driverId
            ? lookups.drivers.get(row.original.route.driverId)
            : undefined;
          return <PersonChip person={driver} />;
        },
      },
      {
        id: "vehicle",
        header: "Vehicle",
        size: 110,
        cell: ({ row }) =>
          row.original.route.vehicleId
            ? (lookups.vehicles.get(row.original.route.vehicleId)?.plate ?? "Unknown")
            : "None",
      },
      {
        id: "stops",
        header: "Stops",
        size: 70,
        cell: ({ row }) => <span className="tabular-nums">{row.original.stopCount}</span>,
      },
      {
        id: "distance",
        header: "Distance",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">{formatKm(row.original.distanceKm)}</span>
        ),
      },
      {
        id: "load",
        header: "Load",
        size: 140,
        cell: ({ row }) => (
          <UtilizationBar
            value={row.original.load.peak}
            label={`Load for ${row.original.route.code}`}
          />
        ),
      },
      {
        id: "late",
        header: "Late stops",
        size: 100,
        cell: ({ row }) =>
          row.original.lateStops ? (
            <Badge tone="danger">{row.original.lateStops} late</Badge>
          ) : (
            <span className="text-muted-foreground">On time</span>
          ),
      },
    ],
    [lookups],
  );

  return (
    <>
      <PageHeader
        title="Routes"
        description="Planned and dispatched routes for one day. The planning board builds on this view."
      />
      <section aria-label="Day summary" className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Routes" value={formatNumber(totals.routes)} />
        <StatTile
          label="Stops"
          value={formatNumber(totals.stops)}
          hint={formatKm(totals.distance)}
        />
        <StatTile
          label="Late stops"
          value={formatNumber(totals.late)}
          tone={totals.late ? "danger" : "success"}
        />
        <StatTile
          label="Unplanned shipments"
          value={unplanned.data ? formatNumber(unplanned.data.length) : "..."}
          hint={
            <Link
              to={`/shipments?status=created&date=${date}`}
              className="text-primary hover:underline"
            >
              View unplanned
            </Link>
          }
        />
      </section>
      <Card>
        <FilterBar>
          <Button
            variant="secondary"
            size="sm"
            aria-label="Previous day"
            onClick={() => url.set({ date: shiftDate(date, -1) })}
          >
            <ChevronLeft />
          </Button>
          <Input
            type="date"
            aria-label="Route date"
            className="w-40"
            value={date}
            onChange={(e) => url.set({ date: e.target.value || null })}
          />
          <Button
            variant="secondary"
            size="sm"
            aria-label="Next day"
            onClick={() => url.set({ date: shiftDate(date, 1) })}
          >
            <ChevronRight />
          </Button>
          {date !== today ? (
            <Button variant="ghost" size="sm" onClick={() => url.set({ date: null })}>
              Today
            </Button>
          ) : null}
          <MultiSelect
            label="Status"
            values={statuses}
            onChange={(v) => url.set({ status: v })}
            options={ROUTE_STATUSES.map((s) => ({ value: s, label: ROUTE_STATUS_LABEL[s] }))}
          />
        </FilterBar>
        {query.isError ? (
          <div className="p-4">
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : (
          <DataTable
            caption="Routes"
            data={query.data ?? []}
            columns={columns}
            loading={query.isPending}
            onRowClick={(summary) => navigate(`/routes/${summary.route.id}`)}
            getRowId={(summary) => summary.route.id}
            emptyTitle="No routes for this day"
            emptyDescription="Routes appear here once shipments are planned."
          />
        )}
      </Card>
    </>
  );
}
