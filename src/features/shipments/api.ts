import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useToastMutation } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { exceptionsRepo } from "@/data/repositories/operations";
import {
  shipmentsRepo,
  type ShipmentInput,
  type ShipmentListParams,
} from "@/data/repositories/shipments";
import { errorMessage } from "@/data/simulate";
import type { Shipment, ShipmentStatus } from "@/types/domain";

export function useShipments(params: ShipmentListParams) {
  return useQuery({
    queryKey: queryKeys.shipments.list(params),
    queryFn: () => shipmentsRepo.list(params),
    placeholderData: keepPreviousData,
  });
}

export function useShipment(id: string) {
  return useQuery({
    queryKey: queryKeys.shipments.detail(id),
    queryFn: () => shipmentsRepo.get(id),
  });
}

export function useShipmentEvents(id: string) {
  return useQuery({
    queryKey: queryKeys.shipments.events(id),
    queryFn: () => shipmentsRepo.events(id),
  });
}

export function useShipmentExceptions(id: string) {
  return useQuery({
    queryKey: queryKeys.exceptions.forShipment(id),
    queryFn: () => exceptionsRepo.forShipment(id),
  });
}

export function useCreateShipment(onCreated?: (shipment: Shipment) => void) {
  return useToastMutation({
    mutationFn: (input: ShipmentInput) => shipmentsRepo.create(input),
    invalidate: [queryKeys.shipments.all, ["metrics"]],
    success: (shipment) => `Shipment ${shipment.reference} created`,
    ...(onCreated ? { onSuccess: onCreated } : {}),
  });
}

export function useUpdateShipment(id: string, onSaved?: () => void) {
  return useToastMutation({
    mutationFn: (input: ShipmentInput) => shipmentsRepo.update(id, input),
    invalidate: [queryKeys.shipments.all],
    success: "Shipment updated",
    ...(onSaved ? { onSuccess: onSaved } : {}),
  });
}

export interface TransitionVars {
  to: ShipmentStatus;
  signedBy?: string;
}

/**
 * Status change with an optimistic update so the badge flips immediately,
 * rolling back if the simulated request fails.
 */
export function useTransitionShipment(id: string) {
  const client = useQueryClient();
  const key = queryKeys.shipments.detail(id);
  return useMutation({
    mutationFn: ({ to, signedBy }: TransitionVars) =>
      shipmentsRepo.transition(id, to, signedBy ? { signedBy } : {}),
    onMutate: async ({ to }) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<Shipment>(key);
      if (previous) client.setQueryData<Shipment>(key, { ...previous, status: to });
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
      toast.error(errorMessage(error));
    },
    onSuccess: (shipment) => {
      toast.success(`${shipment.reference} is now ${shipment.status.replace("_", " ")}`);
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.shipments.all }),
        client.invalidateQueries({ queryKey: queryKeys.routes.all }),
        client.invalidateQueries({ queryKey: ["metrics"] }),
      ]);
    },
  });
}

export function useAddShipmentNote(id: string) {
  return useToastMutation({
    mutationFn: (message: string) => shipmentsRepo.addNote(id, message),
    invalidate: [queryKeys.shipments.events(id)],
    success: "Note added",
  });
}
