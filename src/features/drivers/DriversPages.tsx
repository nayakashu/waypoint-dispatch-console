import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  DetailError,
  DetailSkeleton,
  DriverStatusBadge,
  ErrorState,
  FilterBar,
  PageHeader,
  PersonChip,
  RouteStatusBadge,
  SearchInput,
} from "@/components/common";
import { DataTable, Pagination } from "@/components/data-table";
import {
  Avatar,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DescriptionList,
  Skeleton,
} from "@/components/ui/display";
import { MultiSelect } from "@/components/ui/select";
import { useLookups } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { driversRepo, type DriverListParams } from "@/data/repositories/catalog";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { formatDate } from "@/lib/dates";
import { DRIVER_STATUS_LABEL, formatMinutes } from "@/lib/format";
import { useDepotScope } from "@/stores/depot";
import { DRIVER_STATUSES, type Driver, type DriverStatus } from "@/types/domain";
import { useRouteHistory } from "../routes/api";

export function DriversListPage() {
  useDocumentTitle("Drivers");
  const navigate = useNavigate();
  const url = useUrlParams();
  const lookups = useLookups();
  const depotId = useDepotScope((s) => s.depotId) ?? undefined;
  const statuses = url
    .getAll("status")
    .filter((s): s is DriverStatus => (DRIVER_STATUSES as readonly string[]).includes(s));
  const search = url.get("q") ?? "";
  const params: DriverListParams = {
    search,
    statuses,
    ...(depotId ? { depotId } : {}),
    page: url.getNumber("page", 1),
  };
  const query = useQuery({
    queryKey: queryKeys.drivers.list(params),
    queryFn: () => driversRepo.list(params),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<Driver, unknown>[]>(
    () => [
      { id: "name", header: "Driver", cell: ({ row }) => <PersonChip person={row.original} /> },
      {
        id: "status",
        header: "Status",
        size: 120,
        cell: ({ row }) => <DriverStatusBadge status={row.original.status} />,
      },
      {
        id: "licence",
        header: "Licences",
        size: 160,
        cell: ({ row }) => (
          <span className="flex gap-1">
            {row.original.licenceClasses.map((c) => (
              <Badge key={c}>{c}</Badge>
            ))}
          </span>
        ),
      },
      { id: "shift", header: "Shift start", size: 110, cell: ({ row }) => row.original.shiftStart },
      {
        id: "depot",
        header: "Depot",
        size: 140,
        cell: ({ row }) => lookups.depots.get(row.original.depotId)?.name ?? "",
      },
    ],
    [lookups],
  );

  return (
    <>
      <PageHeader title="Drivers" description="Drivers, licence classes and shift limits." />
      <Card>
        <FilterBar
          active={Boolean(search || statuses.length)}
          onReset={() => url.clear(["q", "status"])}
        >
          <SearchInput
            value={search}
            onChange={(q) => url.set({ q })}
            placeholder="Search name or phone"
            label="Search drivers"
          />
          <MultiSelect
            label="Status"
            values={statuses}
            onChange={(v) => url.set({ status: v })}
            options={DRIVER_STATUSES.map((s) => ({ value: s, label: DRIVER_STATUS_LABEL[s] }))}
          />
        </FilterBar>
        {query.isError ? (
          <div className="p-4">
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable
              caption="Drivers"
              data={query.data?.items ?? []}
              columns={columns}
              loading={query.isPending}
              onRowClick={(d) => navigate(`/drivers/${d.id}`)}
              getRowId={(d) => d.id}
              emptyTitle="No drivers match these filters"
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

export function DriverDetailPage() {
  const { driverId = "" } = useParams();
  const query = useQuery({
    queryKey: queryKeys.drivers.detail(driverId),
    queryFn: () => driversRepo.get(driverId),
  });
  useDocumentTitle(query.data ? query.data.name : "Driver");
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <DetailError
        error={query.error}
        entity="Driver"
        backTo="/drivers"
        backLabel="Back to drivers"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <DriverDetail driver={query.data} />;
}

function DriverDetail({ driver }: { driver: Driver }) {
  const lookups = useLookups();
  const history = useRouteHistory({ driverId: driver.id });
  const depot = lookups.depots.get(driver.depotId);
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Drivers", to: "/drivers" }, { label: driver.name }]}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={driver.name} color={driver.avatarColor} />
            {driver.name}
            <DriverStatusBadge status={driver.status} />
          </span>
        }
        description={depot ? `Based at ${depot.name}` : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profile" />
          <CardBody>
            <DescriptionList
              items={[
                { label: "Phone", value: driver.phone },
                { label: "Licences", value: driver.licenceClasses.join(", ") },
                { label: "Shift start", value: driver.shiftStart },
                { label: "Max shift", value: formatMinutes(driver.shiftLimits.maxShiftMinutes) },
                {
                  label: "Break rule",
                  value: `${driver.shiftLimits.breakMinutes} minutes after ${formatMinutes(driver.shiftLimits.breakAfterMinutes)}`,
                },
                { label: "Hired", value: formatDate(driver.hiredAt) },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent routes" />
          <CardBody>
            {history.isPending ? (
              <Skeleton className="h-16" />
            ) : !history.data?.length ? (
              <p className="text-sm text-muted-foreground">No routes yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {history.data.map((route) => (
                  <li key={route.id} className="flex items-center justify-between gap-2 py-2">
                    <Link to={`/routes/${route.id}`} className="font-mono text-xs hover:underline">
                      {route.code}
                    </Link>
                    <span className="text-muted-foreground">{route.date}</span>
                    <RouteStatusBadge status={route.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
