import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Building2 } from "lucide-react";
import { Link, useParams } from "react-router";
import {
  DetailError,
  DetailSkeleton,
  ErrorState,
  PageHeader,
  PersonChip,
} from "@/components/common";
import { RegionMap, type MapMarker } from "@/components/region-map";
import {
  Card,
  CardBody,
  CardHeader,
  DescriptionList,
  Skeleton,
  StatTile,
} from "@/components/ui/display";
import { useDepots, useLookups } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { depotsRepo } from "@/data/repositories/catalog";
import { useDocumentTitle } from "@/hooks";
import { boundsOf } from "@/lib/geo";
import type { Depot } from "@/types/domain";
import { useRouteSummaries } from "../routes/api";

export function DepotsListPage() {
  useDocumentTitle("Depots");
  const depots = useDepots();
  const lookups = useLookups();
  const zones = Array.from(lookups.zones.values());
  const markers: MapMarker[] = (depots.data ?? []).map((d) => ({
    id: d.id,
    point: d.location,
    kind: "depot",
    label: d.name,
  }));
  return (
    <>
      <PageHeader
        title="Depots"
        description="The Harbor Valley network: depots and the zones they serve."
      />
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Network map"
            description="Drag to pan, scroll or use the buttons to zoom."
          />
          <CardBody>
            <RegionMap
              title="Harbor Valley network"
              height={420}
              zones={zones.map((z) => ({
                id: z.id,
                polygon: z.polygon,
                color: z.color,
                label: z.code,
              }))}
              markers={markers}
            />
          </CardBody>
        </Card>
        <div className="flex flex-col gap-3 lg:col-span-2">
          {depots.isPending ? (
            <Skeleton className="h-64" />
          ) : depots.isError ? (
            <ErrorState error={depots.error} onRetry={() => void depots.refetch()} />
          ) : (
            depots.data.map((depot) => (
              <Card key={depot.id}>
                <Link
                  to={`/depots/${depot.id}`}
                  className="flex items-start gap-3 p-4 hover:bg-surface-muted/60"
                >
                  <Building2 className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {depot.name}{" "}
                      <span className="text-xs text-muted-foreground">{depot.code}</span>
                    </p>
                    <p className="truncate text-sm text-muted-foreground">{depot.address}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {depot.zoneIds.length} zones · {depot.docks} docks · cut off{" "}
                      {depot.cutoffTime}
                    </p>
                  </div>
                </Link>
              </Card>
            ))
          )}
        </div>
      </div>
    </>
  );
}

export function DepotDetailPage() {
  const { depotId = "" } = useParams();
  const query = useQuery({
    queryKey: queryKeys.depots.detail(depotId),
    queryFn: () => depotsRepo.get(depotId),
  });
  useDocumentTitle(query.data ? query.data.name : "Depot");
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <DetailError
        error={query.error}
        entity="Depot"
        backTo="/depots"
        backLabel="Back to depots"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <DepotDetail depot={query.data} />;
}

function DepotDetail({ depot }: { depot: Depot }) {
  const lookups = useLookups();
  const today = format(new Date(), "yyyy-MM-dd");
  const routes = useRouteSummaries({ date: today, depotId: depot.id });
  const zones = Array.from(lookups.zones.values()).filter((z) => z.depotId === depot.id);
  const vehicles = Array.from(lookups.vehicles.values()).filter((v) => v.depotId === depot.id);
  const drivers = Array.from(lookups.drivers.values()).filter((d) => d.depotId === depot.id);
  const manager = lookups.people.get(depot.managerId);
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Depots", to: "/depots" }, { label: depot.name }]}
        title={`${depot.name} (${depot.code})`}
        description={depot.address}
      />
      <section aria-label="Depot summary" className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Zones" value={zones.length} />
        <StatTile label="Vehicles" value={vehicles.length} />
        <StatTile label="Drivers" value={drivers.length} />
        <StatTile label="Routes today" value={routes.data?.length ?? "..."} />
      </section>
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Service area" />
          <CardBody>
            <RegionMap
              title={`Service area of ${depot.name}`}
              height={360}
              bounds={boundsOf(
                zones.flatMap((z) => z.polygon),
                3,
              )}
              zones={zones.map((z) => ({
                id: z.id,
                polygon: z.polygon,
                color: z.color,
                label: z.name,
              }))}
              markers={[{ id: depot.id, point: depot.location, kind: "depot", label: depot.name }]}
            />
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Operations" />
          <CardBody>
            <DescriptionList
              items={[
                { label: "Manager", value: <PersonChip person={manager} /> },
                { label: "Docks", value: depot.docks },
                { label: "Cut off", value: `${depot.cutoffTime} local time` },
                { label: "Timezone", value: depot.timezone },
                {
                  label: "Zones",
                  value: (
                    <ul className="flex flex-col gap-1">
                      {zones.map((z) => (
                        <li key={z.id} className="flex items-center gap-2">
                          <span
                            className="size-2.5 rounded-sm"
                            style={{ background: z.color }}
                            aria-hidden
                          />
                          {z.name} <span className="text-xs text-muted-foreground">{z.code}</span>
                        </li>
                      ))}
                    </ul>
                  ),
                },
              ]}
            />
            <Link
              to={`/routes?date=${today}`}
              className="mt-4 inline-block text-sm text-primary hover:underline"
            >
              View today's routes
            </Link>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
