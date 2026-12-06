import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";
import type { Customer, Depot, Driver, Person, Vehicle, Zone } from "@/types/domain";
import { queryKeys } from "./queryKeys";
import {
  customersRepo,
  depotsRepo,
  driversRepo,
  peopleRepo,
  vehiclesRepo,
  zonesRepo,
} from "./repositories/catalog";
import { errorMessage } from "./simulate";

/* Shared lookup queries used across features. Lookups are cached longer. */

const LOOKUP_STALE = 5 * 60_000;

export function usePeople() {
  return useQuery({
    queryKey: queryKeys.people.all,
    queryFn: () => peopleRepo.all(),
    staleTime: LOOKUP_STALE,
  });
}

export function useDepots() {
  return useQuery({
    queryKey: queryKeys.depots.all,
    queryFn: () => depotsRepo.all(),
    staleTime: LOOKUP_STALE,
  });
}

export function useZones() {
  return useQuery({
    queryKey: queryKeys.zones.all,
    queryFn: () => zonesRepo.all(),
    staleTime: LOOKUP_STALE,
  });
}

export function useCustomerOptions() {
  return useQuery({
    queryKey: queryKeys.customers.options,
    queryFn: () => customersRepo.all(),
    staleTime: LOOKUP_STALE,
  });
}

export function useVehicleOptions() {
  return useQuery({
    queryKey: queryKeys.vehicles.options,
    queryFn: () => vehiclesRepo.all(),
    staleTime: LOOKUP_STALE,
  });
}

export function useDriverOptions() {
  return useQuery({
    queryKey: queryKeys.drivers.options,
    queryFn: () => driversRepo.all(),
    staleTime: LOOKUP_STALE,
  });
}

function indexById<T extends { id: string }>(items: readonly T[] | undefined): Map<string, T> {
  return new Map((items ?? []).map((item) => [item.id, item]));
}

export interface Lookups {
  people: Map<string, Person>;
  depots: Map<string, Depot>;
  zones: Map<string, Zone>;
  customers: Map<string, Customer>;
  vehicles: Map<string, Vehicle>;
  drivers: Map<string, Driver>;
  ready: boolean;
}

/** Id to entity maps for rendering names in tables and detail pages. */
export function useLookups(): Lookups {
  const people = usePeople();
  const depots = useDepots();
  const zones = useZones();
  const customers = useCustomerOptions();
  const vehicles = useVehicleOptions();
  const drivers = useDriverOptions();
  return useMemo(
    () => ({
      people: indexById(people.data),
      depots: indexById(depots.data),
      zones: indexById(zones.data),
      customers: indexById(customers.data),
      vehicles: indexById(vehicles.data),
      drivers: indexById(drivers.data),
      ready: Boolean(
        people.data && depots.data && zones.data && customers.data && vehicles.data && drivers.data,
      ),
    }),
    [people.data, depots.data, zones.data, customers.data, vehicles.data, drivers.data],
  );
}

export interface ToastMutationOptions<TVars, TData> {
  mutationFn: (vars: TVars) => Promise<TData>;
  invalidate?: QueryKey[];
  success?: string | ((data: TData) => string);
  onSuccess?: (data: TData, vars: TVars) => void;
  onError?: (error: unknown, vars: TVars) => void;
}

/** Mutation with standard invalidation and success or error toasts. */
export function useToastMutation<TVars, TData>({
  mutationFn,
  invalidate = [],
  success,
  onSuccess,
  onError,
}: ToastMutationOptions<TVars, TData>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async (data, vars) => {
      await Promise.all(invalidate.map((queryKey) => client.invalidateQueries({ queryKey })));
      if (success) toast.success(typeof success === "function" ? success(data) : success);
      onSuccess?.(data, vars);
    },
    onError: (error, vars) => {
      toast.error(errorMessage(error));
      onError?.(error, vars);
    },
  });
}
