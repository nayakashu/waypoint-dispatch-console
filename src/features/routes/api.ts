import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/data/queryKeys";
import { routesRepo, type RouteListParams } from "@/data/repositories/operations";

export function useRouteSummaries(params: RouteListParams) {
  return useQuery({
    queryKey: queryKeys.routes.summaries(params),
    queryFn: () => routesRepo.summaries(params),
  });
}

export function useRouteDetail(id: string) {
  return useQuery({
    queryKey: queryKeys.routes.detail(id),
    queryFn: () => routesRepo.detail(id),
  });
}

export function useUnplannedShipments(date: string, depotId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.routes.unplanned(date, depotId),
    queryFn: () => routesRepo.unplanned(date, depotId),
  });
}

export function useRouteHistory(filter: { vehicleId?: string; driverId?: string }) {
  return useQuery({
    queryKey: queryKeys.routes.history(filter),
    queryFn: () => routesRepo.history(filter),
  });
}
