import { addMinutes, differenceInMinutes } from "date-fns";
import type { Capacity, Point, Route, RouteStop, Shipment, StopEta, Vehicle } from "@/types/domain";
import { distanceKm, roundKm, travelMinutes } from "./geo";
import { toDate } from "./dates";

export const DEFAULT_SPEED_KPH = 40;

export interface EtaOptions {
  speedKph?: number;
  /** Minutes after a window end before a stop counts as late. */
  graceMinutes?: number;
}

/**
 * Estimate arrival and departure for each stop of a route using straight
 * line distance at a fixed speed. A vehicle that arrives early waits for the
 * window to open. Stops are processed in sequence order.
 */
export function computeRouteEtas(
  route: Pick<Route, "plannedStart" | "stops">,
  origin: Point,
  shipments: ReadonlyMap<string, Pick<Shipment, "id" | "destination" | "timeWindow">>,
  options: EtaOptions = {},
): StopEta[] {
  const speed = options.speedKph ?? DEFAULT_SPEED_KPH;
  const grace = options.graceMinutes ?? 0;
  const ordered = [...route.stops].sort((a, b) => a.sequence - b.sequence);
  let clock = toDate(route.plannedStart);
  let position = origin;
  const out: StopEta[] = [];

  for (const stop of ordered) {
    const shipment = shipments.get(stop.shipmentId);
    if (!shipment) continue;
    const legKm = distanceKm(position, shipment.destination.location);
    let arrival = addMinutes(clock, travelMinutes(legKm, speed));
    const windowStart = toDate(shipment.timeWindow.start);
    const windowEnd = toDate(shipment.timeWindow.end);
    const earlyMinutes = Math.max(0, differenceInMinutes(windowStart, arrival));
    if (earlyMinutes > 0) arrival = windowStart;
    const lateMinutes = Math.max(0, differenceInMinutes(arrival, windowEnd) - grace);
    const departure = addMinutes(arrival, stop.serviceMinutes);
    out.push({
      stopId: stop.id,
      shipmentId: stop.shipmentId,
      sequence: stop.sequence,
      legKm: roundKm(legKm, 2),
      arrival: arrival.toISOString(),
      departure: departure.toISOString(),
      lateMinutes,
      earlyMinutes,
    });
    clock = departure;
    position = shipment.destination.location;
  }
  return out;
}

/** Straight line distance of the route, depot to last stop and back. */
export function routeDistanceKm(
  stops: readonly Pick<RouteStop, "shipmentId" | "sequence">[],
  origin: Point,
  shipments: ReadonlyMap<string, Pick<Shipment, "destination">>,
  returnToDepot = true,
): number {
  const ordered = [...stops].sort((a, b) => a.sequence - b.sequence);
  let total = 0;
  let position = origin;
  for (const stop of ordered) {
    const shipment = shipments.get(stop.shipmentId);
    if (!shipment) continue;
    total += distanceKm(position, shipment.destination.location);
    position = shipment.destination.location;
  }
  if (returnToDepot && ordered.length > 0) total += distanceKm(position, origin);
  return roundKm(total, 1);
}

export function sumCapacity(items: readonly Capacity[]): Capacity {
  return items.reduce<Capacity>(
    (acc, c) => ({
      weightKg: acc.weightKg + c.weightKg,
      volumeM3: Math.round((acc.volumeM3 + c.volumeM3) * 1000) / 1000,
      pallets: acc.pallets + c.pallets,
    }),
    { weightKg: 0, volumeM3: 0, pallets: 0 },
  );
}

export interface LoadUtilization {
  load: Capacity;
  /** Ratios in [0, n] for each dimension. Above 1 means overloaded. */
  weight: number;
  volume: number;
  pallets: number;
  /** The highest of the three ratios. */
  peak: number;
  overloaded: boolean;
}

export function loadUtilization(
  shipments: readonly Pick<Shipment, "totals">[],
  vehicle: Pick<Vehicle, "capacity"> | null | undefined,
): LoadUtilization {
  const load = sumCapacity(shipments.map((s) => s.totals));
  if (!vehicle) {
    return { load, weight: 0, volume: 0, pallets: 0, peak: 0, overloaded: false };
  }
  const ratio = (used: number, cap: number) => (cap > 0 ? used / cap : used > 0 ? Infinity : 0);
  const weight = ratio(load.weightKg, vehicle.capacity.weightKg);
  const volume = ratio(load.volumeM3, vehicle.capacity.volumeM3);
  const pallets = ratio(load.pallets, vehicle.capacity.pallets);
  const peak = Math.max(weight, volume, pallets);
  return { load, weight, volume, pallets, peak, overloaded: peak > 1 };
}

/** Renumber stops 1..n in their current order. */
export function resequence<T extends Pick<RouteStop, "sequence">>(stops: readonly T[]): T[] {
  return [...stops]
    .sort((a, b) => a.sequence - b.sequence)
    .map((stop, index) => ({ ...stop, sequence: index + 1 }));
}

export function lateStopCount(etas: readonly StopEta[]): number {
  return etas.filter((e) => e.lateMinutes > 0).length;
}
