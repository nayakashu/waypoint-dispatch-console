import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import {
  DetailError,
  DetailSkeleton,
  PageHeader,
  PersonChip,
  PriorityBadge,
  RouteStatusBadge,
  ShipmentStatusBadge,
  UtilizationBar,
} from "@/components/common";
import { RegionMap, type MapMarker } from "@/components/region-map";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DescriptionList,
  StatTile,
} from "@/components/ui/display";
import { useLookups } from "@/data/hooks";
import type { RouteDetail } from "@/data/repositories/operations";
import { useDocumentTitle } from "@/hooks";
import { formatTime } from "@/lib/dates";
import { boundsOf } from "@/lib/geo";
import { formatKm, formatMinutes, formatVolume, formatWeight } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useRouteDetail } from "./api";

export function RouteDetailPage() {
  const { routeId = "" } = useParams();
  const query = useRouteDetail(routeId);
  useDocumentTitle(query.data ? `Route ${query.data.route.code}` : "Route");
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <DetailError
        error={query.error}
        entity="Route"
        backTo="/routes"
        backLabel="Back to routes"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <RouteDetailView detail={query.data} />;
}

function RouteDetailView({ detail }: { detail: RouteDetail }) {
  const { route, etas, shipments, load } = detail;
  const lookups = useLookups();
  const [selected, setSelected] = useState<string | null>(null);
  const depot = lookups.depots.get(route.depotId);
  const driver = route.driverId ? lookups.drivers.get(route.driverId) : undefined;
  const vehicle = route.vehicleId ? lookups.vehicles.get(route.vehicleId) : undefined;
  const byId = useMemo(() => new Map(shipments.map((s) => [s.id, s])), [shipments]);
  const ordered = useMemo(
    () => [...route.stops].sort((a, b) => a.sequence - b.sequence),
    [route.stops],
  );
  const lastEta = etas[etas.length - 1];

  const markers: MapMarker[] = [
    ...(depot
      ? [{ id: depot.id, point: depot.location, kind: "depot" as const, label: depot.name }]
      : []),
    ...ordered.flatMap((stop) => {
      const shipment = byId.get(stop.shipmentId);
      const eta = etas.find((e) => e.stopId === stop.id);
      if (!shipment) return [];
      return [
        {
          id: stop.id,
          point: shipment.destination.location,
          kind: "stop" as const,
          label: `Stop ${stop.sequence}: ${shipment.reference}`,
          badge: String(stop.sequence),
          tone: eta && eta.lateMinutes > 0 ? ("danger" as const) : ("default" as const),
          highlighted: selected === stop.id,
        },
      ];
    }),
  ];
  const pathPoints = [
    ...(depot ? [depot.location] : []),
    ...ordered.flatMap((s) => {
      const shipment = byId.get(s.shipmentId);
      return shipment ? [shipment.destination.location] : [];
    }),
    ...(depot ? [depot.location] : []),
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Routes", to: `/routes?date=${route.date}` }, { label: route.code }]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            Route {route.code}
            <RouteStatusBadge status={route.status} />
          </span>
        }
        description={`${depot?.name ?? "Unknown depot"} on ${route.date}, departing ${formatTime(route.plannedStart)}`}
      />
      <section aria-label="Route summary" className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Stops" value={detail.stopCount} />
        <StatTile label="Distance" value={formatKm(detail.distanceKm)} />
        <StatTile
          label="Late stops"
          value={detail.lateStops}
          tone={detail.lateStops ? "danger" : "success"}
        />
        <StatTile
          label="Last stop done"
          value={lastEta ? formatTime(lastEta.departure) : "N/A"}
          hint={
            lastEta
              ? `${formatMinutes((new Date(lastEta.departure).getTime() - new Date(route.plannedStart).getTime()) / 60000)} on the road`
              : undefined
          }
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Stops"
            description="Estimated with straight line distance at the average speed."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Route stops</caption>
              <thead>
                <tr className="border-b bg-surface-muted/60 text-left text-xs uppercase text-muted-foreground">
                  <th scope="col" className="px-3 py-2">
                    #
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Shipment
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Window
                  </th>
                  <th scope="col" className="px-3 py-2">
                    ETA
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((stop) => {
                  const shipment = byId.get(stop.shipmentId);
                  const eta = etas.find((e) => e.stopId === stop.id);
                  if (!shipment) return null;
                  return (
                    <tr
                      key={stop.id}
                      onMouseEnter={() => setSelected(stop.id)}
                      onMouseLeave={() => setSelected(null)}
                      className={cn(
                        "border-b last:border-0",
                        selected === stop.id && "bg-primary/5",
                      )}
                    >
                      <td className="px-3 py-2 tabular-nums">{stop.sequence}</td>
                      <td className="px-3 py-2">
                        <Link
                          to={`/shipments/${shipment.id}`}
                          className="font-mono text-xs hover:underline"
                        >
                          {shipment.reference}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {lookups.customers.get(shipment.customerId)?.name}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {formatTime(shipment.timeWindow.start)} to{" "}
                        {formatTime(shipment.timeWindow.end)}
                        {shipment.priority !== "standard" ? (
                          <span className="ml-1">
                            <PriorityBadge priority={shipment.priority} />
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {eta ? formatTime(eta.arrival) : "N/A"}
                        {eta && eta.lateMinutes > 0 ? (
                          <Badge tone="danger" className="ml-1">
                            {formatMinutes(eta.lateMinutes)} late
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <ShipmentStatusBadge status={shipment.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader title="Map" />
            <CardBody>
              <RegionMap
                title={`Map of route ${route.code}`}
                height={300}
                bounds={boundsOf(pathPoints, 4)}
                markers={markers}
                paths={[
                  { id: route.id, points: pathPoints, color: "var(--primary)", label: route.code },
                ]}
                onMarkerHover={(m) => setSelected(m && m.kind === "stop" ? m.id : null)}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Crew and load" />
            <CardBody className="flex flex-col gap-4">
              <DescriptionList
                items={[
                  {
                    label: "Driver",
                    value: driver ? (
                      <Link to={`/drivers/${driver.id}`} className="hover:underline">
                        <PersonChip person={driver} />
                      </Link>
                    ) : (
                      "Unassigned"
                    ),
                  },
                  {
                    label: "Vehicle",
                    value: vehicle ? (
                      <Link to={`/fleet/${vehicle.id}`} className="text-primary hover:underline">
                        {vehicle.plate}
                      </Link>
                    ) : (
                      "Unassigned"
                    ),
                  },
                  {
                    label: "Load",
                    value: `${formatWeight(load.load.weightKg)}, ${formatVolume(load.load.volumeM3)}, ${load.load.pallets} pallets`,
                  },
                ]}
              />
              {vehicle ? (
                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    Weight <UtilizationBar value={load.weight} label="Weight utilization" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    Volume <UtilizationBar value={load.volume} label="Volume utilization" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    Pallets <UtilizationBar value={load.pallets} label="Pallet utilization" />
                  </div>
                </div>
              ) : null}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
