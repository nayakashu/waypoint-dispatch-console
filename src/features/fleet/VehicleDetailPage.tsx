import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import {
  DetailError,
  DetailSkeleton,
  PageHeader,
  RouteStatusBadge,
  VehicleStatusBadge,
} from "@/components/common";
import { RegionMap } from "@/components/region-map";
import { Card, CardBody, CardHeader, DescriptionList, Skeleton } from "@/components/ui/display";
import { Select } from "@/components/ui/select";
import { useLookups, useToastMutation } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { vehiclesRepo } from "@/data/repositories/catalog";
import { telemetryRepo } from "@/data/repositories/operations";
import { useDocumentTitle } from "@/hooks";
import { formatDate, formatRelative } from "@/lib/dates";
import { boundsOf } from "@/lib/geo";
import { formatMoney } from "@/lib/money";
import {
  VEHICLE_STATUS_LABEL,
  VEHICLE_TYPE_LABEL,
  formatNumber,
  formatVolume,
  formatWeight,
  titleCase,
} from "@/lib/format";
import { usePermission } from "@/stores/session";
import { VEHICLE_STATUSES, type Vehicle, type VehicleStatus } from "@/types/domain";
import { useRouteHistory } from "../routes/api";

export function VehicleDetailPage() {
  const { vehicleId = "" } = useParams();
  const query = useQuery({
    queryKey: queryKeys.vehicles.detail(vehicleId),
    queryFn: () => vehiclesRepo.get(vehicleId),
  });
  useDocumentTitle(query.data ? query.data.plate : "Vehicle");
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <DetailError
        error={query.error}
        entity="Vehicle"
        backTo="/fleet"
        backLabel="Back to fleet"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <VehicleDetail vehicle={query.data} />;
}

function VehicleDetail({ vehicle }: { vehicle: Vehicle }) {
  const lookups = useLookups();
  const canWrite = usePermission("fleet:write");
  const depot = lookups.depots.get(vehicle.depotId);
  const setStatus = useToastMutation({
    mutationFn: (status: VehicleStatus) => vehiclesRepo.setStatus(vehicle.id, status),
    invalidate: [queryKeys.vehicles.all, ["metrics"]],
    success: (v) => `${v.plate} is now ${VEHICLE_STATUS_LABEL[v.status].toLowerCase()}`,
  });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Fleet", to: "/fleet" }, { label: vehicle.plate }]}
        title={
          <span className="flex items-center gap-2">
            {vehicle.plate}
            <VehicleStatusBadge status={vehicle.status} />
          </span>
        }
        description={`${VEHICLE_TYPE_LABEL[vehicle.type]} based at ${depot?.name ?? "an unknown depot"}`}
        actions={
          canWrite ? (
            <div className="w-48">
              <Select
                aria-label="Vehicle status"
                value={vehicle.status}
                disabled={setStatus.isPending}
                onValueChange={(v) => setStatus.mutate(v)}
                options={VEHICLE_STATUSES.map((s) => ({
                  value: s,
                  label: VEHICLE_STATUS_LABEL[s],
                }))}
              />
            </div>
          ) : null
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader title="Specification" />
            <CardBody>
              <DescriptionList
                items={[
                  { label: "Type", value: VEHICLE_TYPE_LABEL[vehicle.type] },
                  { label: "Max weight", value: formatWeight(vehicle.capacity.weightKg) },
                  { label: "Max volume", value: formatVolume(vehicle.capacity.volumeM3) },
                  { label: "Pallet spaces", value: vehicle.capacity.pallets },
                  { label: "Odometer", value: `${formatNumber(vehicle.odometerKm)} km` },
                  { label: "In service since", value: formatDate(vehicle.createdAt) },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Maintenance log" />
            <table className="w-full text-sm">
              <caption className="sr-only">Maintenance log</caption>
              <thead>
                <tr className="border-b bg-surface-muted/60 text-left text-xs uppercase text-muted-foreground">
                  <th scope="col" className="px-4 py-2">
                    Date
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Kind
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Note
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    Cost
                  </th>
                </tr>
              </thead>
              <tbody>
                {vehicle.maintenance.map((m) => (
                  <tr key={m.id} className="border-b last:border-0">
                    <td className="px-4 py-2 tabular-nums">{m.date}</td>
                    <td className="px-4 py-2">{titleCase(m.kind)}</td>
                    <td className="px-4 py-2 text-muted-foreground">{m.note}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatMoney(m.costMinor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <RecentRoutes vehicleId={vehicle.id} />
        </div>
        <TelemetryCard vehicle={vehicle} />
      </div>
    </>
  );
}

function RecentRoutes({ vehicleId }: { vehicleId: string }) {
  const history = useRouteHistory({ vehicleId });
  return (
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
                <span className="text-muted-foreground">{route.stops.length} stops</span>
                <RouteStatusBadge status={route.status} />
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

/** Recent pings drawn as a breadcrumb trail. Feature 2 makes this live. */
function TelemetryCard({ vehicle }: { vehicle: Vehicle }) {
  const pings = useQuery({
    queryKey: queryKeys.vehicles.telemetry(vehicle.id),
    queryFn: () => telemetryRepo.history(vehicle.id),
  });
  const points = (pings.data ?? []).map((p) => p.position);
  const last = pings.data?.[pings.data.length - 1];
  const position = last?.position ?? vehicle.lastPosition;
  return (
    <Card>
      <CardHeader
        title="Last known position"
        description={
          vehicle.lastPingAt ? `Updated ${formatRelative(vehicle.lastPingAt)}` : "No telemetry yet"
        }
      />
      <CardBody className="flex flex-col gap-3">
        {position ? (
          <RegionMap
            title={`Position of ${vehicle.plate}`}
            height={260}
            bounds={boundsOf(points.length ? points : [position], 6)}
            paths={
              points.length > 1
                ? [{ id: "trail", points, color: "var(--primary)", dashed: true }]
                : []
            }
            markers={[{ id: vehicle.id, point: position, kind: "vehicle", label: vehicle.plate }]}
          />
        ) : null}
        {last ? (
          <DescriptionList
            items={[
              { label: "Speed", value: `${last.speedKph} km/h` },
              { label: "Heading", value: `${last.heading}°` },
              { label: "Pings", value: pings.data?.length ?? 0 },
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">This vehicle is not reporting.</p>
        )}
      </CardBody>
    </Card>
  );
}
