import { addDays, addMinutes, format, startOfDay } from "date-fns";
import { sumCapacity } from "@/lib/routing";
import type {
  Customer,
  Depot,
  Parcel,
  Point,
  Priority,
  Shipment,
  ShipmentStatus,
  Zone,
} from "@/types/domain";
import { iso } from "./network";
import { Random } from "./random";
import { PARCEL_DESCRIPTIONS, SHIPMENT_NOTES, STREET_NAMES, STREET_TYPES } from "./vocabulary";

export interface GenerateShipmentsOptions {
  count: number;
  seed: number;
  now: Date;
  depots: readonly Depot[];
  zones: readonly Zone[];
  customers: readonly Customer[];
  /** First reference number. Defaults to 100001. */
  startSequence?: number;
  /** Days before today covered by history. */
  historyDays?: number;
}

/**
 * Relative weight of each promised day offset: the past is spread evenly
 * and today plus the next two days carry most of the active work.
 */
function dayOffset(rng: Random, historyDays: number): number {
  const bucket = rng.weighted(["past", "today", "tomorrow", "later"] as const, [50, 20, 20, 10]);
  switch (bucket) {
    case "past":
      return -rng.int(1, historyDays);
    case "today":
      return 0;
    case "tomorrow":
      return 1;
    case "later":
      return 2;
  }
}

const STATUS_BY_OFFSET: Array<{
  when: (offset: number) => boolean;
  statuses: readonly ShipmentStatus[];
  weights: readonly number[];
}> = [
  {
    when: (o) => o < 0,
    statuses: ["delivered", "failed", "cancelled"],
    weights: [91, 5, 4],
  },
  {
    when: (o) => o === 0,
    statuses: ["created", "planned", "in_transit", "delivered", "failed"],
    weights: [15, 25, 30, 25, 5],
  },
  { when: () => true, statuses: ["created", "planned"], weights: [55, 45] },
];

function statusFor(rng: Random, offset: number): ShipmentStatus {
  const rule = STATUS_BY_OFFSET.find((r) => r.when(offset)) ?? STATUS_BY_OFFSET[2];
  if (!rule) return "created";
  return rng.weighted(rule.statuses, rule.weights);
}

function notAfter(date: Date, limit: Date): Date {
  return date.getTime() > limit.getTime() ? limit : date;
}

function randomPointIn(rng: Random, polygon: readonly Point[]): Point {
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: Math.round((minX + rng.next() * (maxX - minX)) * 100) / 100,
    y: Math.round((minY + rng.next() * (maxY - minY)) * 100) / 100,
  };
}

function parcelsFor(rng: Random, priority: Priority, index: number): Parcel[] {
  const count = rng.weighted([1, 2, 3, 4] as const, [5, 3, 2, 1]);
  const heavy = priority !== "critical" && rng.bool(0.12);
  return Array.from({ length: count }, (_, k) => {
    const pallets = heavy ? 1 : 0;
    return {
      id: `prc_${index}_${k + 1}`,
      description: heavy ? "Mixed pallet" : rng.pick(PARCEL_DESCRIPTIONS),
      weightKg: heavy ? rng.int(150, 450) : rng.int(2, 40),
      volumeM3: heavy ? rng.int(8, 14) / 10 : rng.int(1, 30) / 100,
      pallets,
    };
  });
}

/**
 * Deterministic shipment generator. Pure: the same options always yield the
 * same rows, and it scales to tens of thousands of rows for the manifest grid.
 */
export function generateShipments(options: GenerateShipmentsOptions): Shipment[] {
  const { count, now, depots, zones, customers } = options;
  if (depots.length === 0 || zones.length === 0 || customers.length === 0) return [];
  const rng = new Random(options.seed);
  const historyDays = options.historyDays ?? 30;
  const start = options.startSequence ?? 100_001;
  const today = startOfDay(now);
  const zonesByDepot = new Map<string, Zone[]>();
  for (const zone of zones) {
    const list = zonesByDepot.get(zone.depotId) ?? [];
    list.push(zone);
    zonesByDepot.set(zone.depotId, list);
  }

  const out: Shipment[] = [];
  for (let i = 0; i < count; i += 1) {
    const customer = rng.pick(customers);
    const depot = rng.bool(0.7)
      ? (depots.find((d) => d.id === customer.defaultDepotId) ?? rng.pick(depots))
      : rng.pick(depots);
    const zone = rng.pick(zonesByDepot.get(depot.id) ?? zones);
    const offset = dayOffset(rng, historyDays);
    const day = addDays(today, offset);
    const rolledStatus = statusFor(rng, offset);
    const priority = rng.weighted(["standard", "express", "critical"] as const, [70, 25, 5]);
    const windowStart = addMinutes(day, rng.int(16, 30) * 30);
    const windowLength = priority === "critical" ? 60 : rng.pick([120, 180, 240]);
    const windowEnd = addMinutes(windowStart, windowLength);
    const parcels = parcelsFor(rng, priority, start + i);
    const createdAt = notAfter(addMinutes(day, -rng.int(12, 72) * 60), now);
    const rolledDelivery =
      rolledStatus === "delivered"
        ? addMinutes(windowStart, rng.int(-20, windowLength + 45))
        : null;
    // Nothing can be delivered or failed before its window opens, and no
    // timestamp may lie in the future, whatever the time of day the seed runs.
    const attempted = rolledStatus === "delivered" || rolledStatus === "failed";
    const status: ShipmentStatus = attempted && windowStart > now ? "planned" : rolledStatus;
    const deliveredAt =
      status === "delivered" && rolledDelivery ? notAfter(rolledDelivery, now) : null;
    const updatedAt = notAfter(
      deliveredAt ?? (status === "created" ? createdAt : addMinutes(createdAt, 90)),
      now,
    );

    out.push({
      id: `shp_${start + i}`,
      reference: `WP-${start + i}`,
      customerId: customer.id,
      depotId: depot.id,
      status,
      priority,
      destination: {
        contactName: `${customer.name} receiving`,
        address: `${rng.int(1, 999)} ${rng.pick(STREET_NAMES)} ${rng.pick(STREET_TYPES)}, ${zone.name}`,
        zoneId: zone.id,
        location: randomPointIn(rng, zone.polygon),
      },
      promisedDate: format(day, "yyyy-MM-dd"),
      timeWindow: { start: iso(windowStart), end: iso(windowEnd) },
      parcels,
      totals: sumCapacity(parcels),
      serviceMinutes: rng.pick([5, 10, 10, 15, 20]),
      routeId: null,
      tags: rng.bool(0.2) ? [rng.pick(["fragile", "cold-chain", "signature", "tail-lift"])] : [],
      notes: rng.pick(SHIPMENT_NOTES),
      proofOfDelivery:
        status === "delivered" && deliveredAt
          ? { signedBy: `${customer.name} receiving`, at: iso(deliveredAt) }
          : null,
      createdAt: iso(createdAt),
      updatedAt: iso(updatedAt),
      deliveredAt: deliveredAt ? iso(deliveredAt) : null,
    });
  }
  return out;
}
