import { addDays, addMinutes, format, startOfDay, subDays, subMinutes } from "date-fns";
import { InMemoryDb } from "@/data/db";
import { headingDegrees, lerpPoint } from "@/lib/geo";
import { marginBps } from "@/lib/money";
import type {
  Accessorial,
  AuditEntry,
  Customer,
  DeliveryException,
  Depot,
  Driver,
  ExceptionReason,
  Geofence,
  ManifestView,
  Quote,
  QuoteVersion,
  RateCard,
  RateRule,
  Route,
  Shipment,
  ShipmentEvent,
  TelemetryPing,
  Vehicle,
  Zone,
} from "@/types/domain";
import {
  PERSONA_IDS,
  assignDepotManagers,
  iso,
  seedCustomers,
  seedDepotsAndZones,
  seedDrivers,
  seedPeople,
  seedVehicles,
} from "./network";
import { Random, seqId } from "./random";
import { generateShipments } from "./shipments";
import { EXCEPTION_DESCRIPTIONS } from "./vocabulary";

export { PERSONA_IDS } from "./network";
export { generateShipments, type GenerateShipmentsOptions } from "./shipments";

export interface SeedOptions {
  seed?: number;
  now?: Date;
  shipmentCount?: number;
}

export const DEFAULT_SHIPMENT_COUNT = 1200;
const STOPS_PER_ROUTE = 10;

export function createSeededDb(options: SeedOptions = {}): InMemoryDb {
  const seed = options.seed ?? 42;
  const rng = new Random(seed);
  const now = options.now ?? new Date();
  const db = new InMemoryDb();

  const { depots, zones } = seedDepotsAndZones(rng, now);
  const people = seedPeople(rng, now, depots);
  assignDepotManagers(depots, people);
  const customers = seedCustomers(rng, now, depots, people);
  const vehicles = seedVehicles(rng, now, depots);
  const drivers = seedDrivers(rng, now, depots);
  const shipments = generateShipments({
    count: options.shipmentCount ?? DEFAULT_SHIPMENT_COUNT,
    seed: seed + 1,
    now,
    depots,
    zones,
    customers,
  });
  const routes = seedRoutes(rng, now, depots, shipments, vehicles, drivers);
  const events = seedShipmentEvents(shipments);
  const exceptions = seedExceptions(rng, now, shipments);
  const telemetry = seedTelemetry(rng, now, vehicles, routes, shipments, depots);
  const geofences = seedGeofences(rng, depots, zones, customers);
  const manifestViews = seedManifestViews(now);
  const accessorials = seedAccessorials();
  const rateCards = seedRateCards(rng, now, customers, zones, accessorials);
  const { quotes, versions } = seedQuotes(rng, now, customers, rateCards, zones);
  const audit = seedAudit(rng, shipments, people);

  db.people.load(people);
  db.depots.load(depots);
  db.zones.load(zones);
  db.customers.load(customers);
  db.vehicles.load(vehicles);
  db.drivers.load(drivers);
  db.shipments.load(shipments);
  db.shipmentEvents.load(events);
  db.routes.load(routes);
  db.exceptions.load(exceptions);
  db.telemetry.load(telemetry);
  db.geofences.load(geofences);
  db.manifestViews.load(manifestViews);
  db.accessorials.load(accessorials);
  db.rateCards.load(rateCards);
  db.quotes.load(quotes);
  db.quoteVersions.load(versions);
  db.audit.load(audit);
  db.shipmentSequence = 100_000 + shipments.length;
  db.quoteSequence = 500 + quotes.length;

  for (const person of people) {
    db.notificationPrefs.set(person.id, {
      personId: person.id,
      email: true,
      sms: person.role === "dispatcher",
      push: true,
      minimumExceptionSeverity: "medium",
      dailyDigest: person.role !== "dispatcher",
    });
  }
  return db;
}

/* ---------- Routes ---------- */

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const ROUTED_STATUSES = new Set(["planned", "in_transit", "delivered", "failed"]);

/**
 * Build routes for yesterday, today and tomorrow. Shipments in a routed
 * status get grouped into routes of about ten stops ordered by window start.
 * Today's created shipments stay unplanned for the planning board.
 */
function seedRoutes(
  rng: Random,
  now: Date,
  depots: Depot[],
  shipments: Shipment[],
  vehicles: Vehicle[],
  drivers: Driver[],
): Route[] {
  const routes: Route[] = [];
  const today = startOfDay(now);
  let seq = 1;
  for (const offset of [-1, 0, 1]) {
    const day = addDays(today, offset);
    const dateKey = format(day, "yyyy-MM-dd");
    for (const depot of depots) {
      const candidates = shipments
        .filter(
          (s) =>
            s.depotId === depot.id && s.promisedDate === dateKey && ROUTED_STATUSES.has(s.status),
        )
        .sort((a, b) => a.timeWindow.start.localeCompare(b.timeWindow.start));
      const depotVehicles = rng.shuffle(
        vehicles.filter(
          (v) =>
            v.depotId === depot.id && v.status !== "out_of_service" && v.status !== "maintenance",
        ),
      );
      const depotDrivers = rng.shuffle(
        drivers.filter((d) => d.depotId === depot.id && d.status !== "on_leave"),
      );
      chunk(candidates, STOPS_PER_ROUTE).forEach((group, index) => {
        const id = seqId("rte", seq);
        const vehicle = depotVehicles[index % Math.max(1, depotVehicles.length)] ?? null;
        const driver = depotDrivers[index % Math.max(1, depotDrivers.length)] ?? null;
        const status = offset < 0 ? "completed" : offset === 0 ? "dispatched" : "planned";
        routes.push({
          id,
          code: `${depot.code}-${format(day, "MMdd")}-${String(index + 1).padStart(2, "0")}`,
          depotId: depot.id,
          date: dateKey,
          driverId: driver?.id ?? null,
          vehicleId: vehicle?.id ?? null,
          status,
          plannedStart: iso(addMinutes(day, 7 * 60 + 30)),
          stops: group.map((shipment, k) => ({
            id: `${id}_s${k + 1}`,
            shipmentId: shipment.id,
            sequence: k + 1,
            serviceMinutes: shipment.serviceMinutes,
            arrivedAt: shipment.deliveredAt,
            departedAt: shipment.deliveredAt
              ? iso(addMinutes(new Date(shipment.deliveredAt), shipment.serviceMinutes))
              : null,
          })),
          createdAt: iso(subDays(day, 1)),
          updatedAt: iso(subDays(day, offset > 0 ? 0 : 1)),
        });
        for (const shipment of group) shipment.routeId = id;
        if (offset === 0) {
          if (vehicle) vehicle.status = "on_route";
          if (driver) driver.status = "on_shift";
        }
        seq += 1;
      });
    }
  }
  return routes;
}

/* ---------- Shipment events ---------- */

function seedShipmentEvents(shipments: Shipment[]): ShipmentEvent[] {
  const out: ShipmentEvent[] = [];
  let seq = 1;
  const push = (shipment: Shipment, type: ShipmentEvent["type"], at: string, message: string) => {
    out.push({
      id: seqId("sev", seq++),
      shipmentId: shipment.id,
      type,
      actorId: "system",
      message,
      createdAt: at,
    });
  };
  // Keep the event log light: only recent and active shipments get history.
  for (const shipment of shipments.slice(-600)) {
    push(shipment, "created", shipment.createdAt, "Shipment created from customer order.");
    if (shipment.routeId) push(shipment, "assigned", shipment.updatedAt, "Assigned to a route.");
    if (shipment.status === "delivered" && shipment.deliveredAt) {
      push(shipment, "status_changed", shipment.deliveredAt, "Status changed to delivered.");
    } else if (shipment.status !== "created") {
      push(shipment, "status_changed", shipment.updatedAt, `Status changed to ${shipment.status}.`);
    }
  }
  return out;
}

/* ---------- Exceptions ---------- */

function seedExceptions(rng: Random, now: Date, shipments: Shipment[]): DeliveryException[] {
  const out: DeliveryException[] = [];
  let seq = 1;
  const add = (shipment: Shipment, reason: ExceptionReason, recent: boolean) => {
    const createdAt = recent ? subMinutes(now, rng.int(5, 600)) : subDays(now, rng.int(1, 25));
    const status = recent
      ? rng.weighted(["open", "investigating", "resolved"] as const, [5, 3, 2])
      : rng.weighted(["resolved", "investigating"] as const, [9, 1]);
    const resolved = status === "resolved";
    out.push({
      id: seqId("exc", seq++),
      shipmentId: shipment.id,
      routeId: shipment.routeId,
      depotId: shipment.depotId,
      reason,
      severity:
        shipment.priority === "critical"
          ? "high"
          : rng.weighted(["low", "medium", "high"] as const, [4, 4, 2]),
      status,
      description: EXCEPTION_DESCRIPTIONS[reason],
      claimedBy: status === "open" ? null : PERSONA_IDS.dispatcher,
      version: resolved ? 3 : status === "investigating" ? 2 : 1,
      resolution: resolved ? "Redelivery booked with the customer." : null,
      createdAt: iso(createdAt),
      updatedAt: iso(addMinutes(createdAt, resolved ? 90 : 20)),
      resolvedAt: resolved ? iso(addMinutes(createdAt, 90)) : null,
    });
  };
  const todayKey = format(now, "yyyy-MM-dd");
  for (const shipment of shipments) {
    const recent = shipment.promisedDate >= todayKey;
    if (shipment.status === "failed") {
      add(shipment, rng.pick(["failed_delivery", "refused", "address_issue"] as const), recent);
    } else if (shipment.status === "delivered" && rng.bool(0.03)) {
      add(shipment, rng.pick(["late", "damaged"] as const), recent);
    } else if (shipment.status === "in_transit" && rng.bool(0.08)) {
      add(shipment, rng.pick(["late", "address_issue"] as const), true);
    }
  }
  return out;
}

/* ---------- Telemetry ---------- */

/** Twenty pings over the last twenty minutes for every vehicle on a route today. */
function seedTelemetry(
  rng: Random,
  now: Date,
  vehicles: Vehicle[],
  routes: Route[],
  shipments: Shipment[],
  depots: Depot[],
): TelemetryPing[] {
  const out: TelemetryPing[] = [];
  const byId = new Map(shipments.map((s) => [s.id, s]));
  const todayKey = format(now, "yyyy-MM-dd");
  let seq = 1;
  for (const route of routes.filter((r) => r.date === todayKey && r.vehicleId)) {
    const vehicle = vehicles.find((v) => v.id === route.vehicleId);
    const depot = depots.find((d) => d.id === route.depotId);
    const firstStop = route.stops[0];
    const target = firstStop ? byId.get(firstStop.shipmentId)?.destination.location : undefined;
    if (!vehicle || !depot || !target) continue;
    const progress = rng.next() * 0.6;
    let previous = depot.location;
    for (let k = 0; k < 20; k += 1) {
      const t = progress + (k / 19) * 0.35;
      const position = lerpPoint(depot.location, target, Math.min(1, t));
      const recordedAt = subMinutes(now, 20 - k);
      out.push({
        id: seqId("png", seq++),
        vehicleId: vehicle.id,
        position: { x: Math.round(position.x * 100) / 100, y: Math.round(position.y * 100) / 100 },
        speedKph: rng.int(25, 60),
        heading: Math.round(headingDegrees(previous, target)),
        recordedAt: iso(recordedAt),
      });
      previous = position;
    }
    const last = out[out.length - 1];
    if (last) {
      vehicle.lastPosition = { ...last.position };
      vehicle.lastPingAt = last.recordedAt;
    }
  }
  return out;
}

/* ---------- Geofences ---------- */

function seedGeofences(
  rng: Random,
  depots: Depot[],
  zones: Zone[],
  customers: Customer[],
): Geofence[] {
  const out: Geofence[] = depots.map((depot, index) => ({
    id: seqId("geo", index + 1),
    name: `${depot.name} yard`,
    kind: "depot",
    center: { ...depot.location },
    radiusKm: 1.5,
    refId: depot.id,
  }));
  out.push(
    {
      id: seqId("geo", out.length + 1),
      name: "Old Town low emission zone",
      kind: "restricted",
      center: { x: 48, y: 40 },
      radiusKm: 6,
      refId: null,
    },
    {
      id: seqId("geo", out.length + 2),
      name: "Riverside school zone",
      kind: "restricted",
      center: { x: 40, y: 22 },
      radiusKm: 2.5,
      refId: null,
    },
  );
  for (const customer of customers.filter((c) => c.tier === "enterprise")) {
    const zone = rng.pick(zones.filter((z) => z.depotId === customer.defaultDepotId));
    const corner = zone.polygon[0] ?? { x: 0, y: 0 };
    out.push({
      id: seqId("geo", out.length + 1),
      name: `${customer.name} distribution centre`,
      kind: "customer",
      center: { x: corner.x + 6, y: corner.y + 6 },
      radiusKm: 0.8,
      refId: customer.id,
    });
  }
  return out;
}

/* ---------- Manifest views ---------- */

function seedManifestViews(now: Date): ManifestView[] {
  const column = (id: ManifestView["columns"][number]["id"], width: number) => ({
    id,
    width,
    visible: true,
    pinned: id === "reference" ? ("left" as const) : null,
  });
  return [
    {
      id: "view_0001",
      name: "Today by depot",
      ownerId: PERSONA_IDS.dispatcher,
      shared: true,
      columns: [
        column("reference", 140),
        column("customer", 200),
        column("depot", 140),
        column("status", 120),
        column("priority", 110),
        column("weightKg", 110),
      ],
      filters: [{ kind: "date", column: "promisedDate", from: null, to: null }],
      sort: { id: "promisedDate", desc: false },
      groupBy: "depot",
      updatedAt: iso(subDays(now, 2)),
    },
    {
      id: "view_0002",
      name: "Critical and failed",
      ownerId: PERSONA_IDS.admin,
      shared: false,
      columns: [
        column("reference", 140),
        column("customer", 200),
        column("status", 120),
        column("priority", 110),
        column("route", 140),
      ],
      filters: [
        { kind: "enum", column: "priority", values: ["critical"] },
        { kind: "enum", column: "status", values: ["failed", "in_transit"] },
      ],
      sort: { id: "createdAt", desc: true },
      groupBy: null,
      updatedAt: iso(subDays(now, 6)),
    },
  ];
}

/* ---------- Rates and quotes ---------- */

function seedAccessorials(): Accessorial[] {
  return [
    { id: "acc_0001", code: "TLG", name: "Tail lift", chargeType: "per_stop", amount: 3500 },
    { id: "acc_0002", code: "INS", name: "Inside delivery", chargeType: "per_stop", amount: 5000 },
    { id: "acc_0003", code: "APT", name: "Appointment booking", chargeType: "flat", amount: 1500 },
    {
      id: "acc_0004",
      code: "RES",
      name: "Residential surcharge",
      chargeType: "per_stop",
      amount: 1200,
    },
    {
      id: "acc_0005",
      code: "HAZ",
      name: "Dangerous goods handling",
      chargeType: "percent",
      amount: 800,
    },
    { id: "acc_0006", code: "WKD", name: "Weekend delivery", chargeType: "percent", amount: 1500 },
  ];
}

function rulesFor(rng: Random, cardIndex: number, zones: Zone[]): RateRule[] {
  const lane = rng.sample(zones, 2);
  const rules: RateRule[] = [
    { mode: "parcel", min: 0, max: 30, perKg: 45, flat: 900 },
    { mode: "parcel", min: 30, max: 150, perKg: 32, flat: 1400 },
    { mode: "ltl", min: 150, max: 2000, perKg: 18, flat: 6500 },
    { mode: "ftl", min: 2000, max: null, perKg: 9, flat: 45000 },
  ].map((r, k) => ({
    id: `rr_${cardIndex}_${k + 1}`,
    originZoneId: null,
    destinationZoneId: null,
    mode: r.mode as RateRule["mode"],
    minWeightKg: r.min,
    maxWeightKg: r.max,
    ratePerKgMinor: r.perKg + rng.int(-4, 6),
    flatMinor: r.flat,
    priority: 1,
  }));
  const [origin, destination] = lane;
  if (origin && destination) {
    rules.push({
      id: `rr_${cardIndex}_lane`,
      originZoneId: origin.id,
      destinationZoneId: destination.id,
      mode: "ltl",
      minWeightKg: 150,
      maxWeightKg: 2000,
      ratePerKgMinor: 14,
      flatMinor: 5000,
      priority: 10,
    });
  }
  return rules;
}

function seedRateCards(
  rng: Random,
  now: Date,
  customers: Customer[],
  zones: Zone[],
  accessorials: Accessorial[],
): RateCard[] {
  return customers.slice(0, 16).map((customer, index) => {
    const status = index < 12 ? "active" : index < 14 ? "draft" : "expired";
    const validFrom = subDays(now, status === "expired" ? 500 : rng.int(10, 200));
    return {
      id: seqId("rc", index + 1),
      customerId: customer.id,
      name: `${customer.name} ${status === "expired" ? "2024" : "contract"} rates`,
      currency: "CAD",
      status,
      validFrom: format(validFrom, "yyyy-MM-dd"),
      validTo: format(addDays(validFrom, 365), "yyyy-MM-dd"),
      fuelSurchargeBps: rng.pick([950, 1100, 1250, 1400]),
      minimumChargeMinor: rng.pick([1500, 2000, 2500]),
      rules: rulesFor(rng, index + 1, zones),
      accessorialIds: rng.sample(accessorials, rng.int(2, 4)).map((a) => a.id),
      updatedAt: iso(subDays(now, rng.int(1, 60))),
    };
  });
}

function seedQuotes(
  rng: Random,
  now: Date,
  customers: Customer[],
  rateCards: RateCard[],
  zones: Zone[],
): { quotes: Quote[]; versions: QuoteVersion[] } {
  const statuses = ["draft", "pending_approval", "approved", "sent"] as const;
  const quotes: Quote[] = [];
  const versions: QuoteVersion[] = [];
  statuses.forEach((status, index) => {
    const customer = customers[index + 16] ?? rng.pick(customers);
    const id = seqId("quo", index + 1);
    const versionCount = status === "draft" ? 1 : 2;
    quotes.push({
      id,
      number: `Q-${501 + index}`,
      customerId: customer.id,
      rateCardId: rateCards[index]?.id ?? null,
      status,
      currentVersion: versionCount,
      createdById: PERSONA_IDS.planner,
      createdAt: iso(subDays(now, 10 - index)),
      updatedAt: iso(subDays(now, 3 - Math.min(index, 2))),
    });
    for (let v = 1; v <= versionCount; v += 1) {
      const [origin, destination] = rng.sample(zones, 2);
      const total = rng.int(4_000, 40_000) * 100;
      const cost = Math.round(total * (status === "pending_approval" ? 0.93 : 0.78));
      versions.push({
        id: `${id}_v${v}`,
        quoteId: id,
        version: v,
        lanes: [
          {
            id: `${id}_v${v}_l1`,
            originZoneId: origin?.id ?? "",
            destinationZoneId: destination?.id ?? "",
            mode: "ltl",
            weightKg: rng.int(300, 1800),
            monthlyVolume: rng.int(8, 60),
            pallets: rng.int(1, 6),
          },
        ],
        accessorialIds: ["acc_0001"],
        totalMinor: total,
        costMinor: cost,
        marginBps: marginBps(total, cost),
        note: v === 1 ? "Initial proposal" : "Adjusted volume after customer call",
        createdById: PERSONA_IDS.planner,
        createdAt: iso(subDays(now, 10 - index - v)),
      });
    }
  });
  return { quotes, versions };
}

/* ---------- Audit ---------- */

function seedAudit(
  rng: Random,
  shipments: Shipment[],
  people: { id: string; role: string }[],
): AuditEntry[] {
  const actors = people.filter((p) => p.role !== "viewer");
  return shipments.slice(-80).map((shipment, index) => ({
    id: seqId("aud", index + 1),
    actorId: rng.pick(actors).id,
    action: shipment.status === "created" ? "create" : "update",
    entity: "shipment",
    entityId: shipment.id,
    summary:
      shipment.status === "created"
        ? `Created shipment ${shipment.reference}`
        : `Moved ${shipment.reference} to ${shipment.status}`,
    createdAt: shipment.updatedAt,
  }));
}
