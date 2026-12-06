import { format, subDays } from "date-fns";
import { beforeEach, describe, expect, it } from "vitest";
import { polygonCentroid } from "@/lib/geo";
import type { ManifestView, Shipment } from "@/types/domain";
import { getDb, setActor } from "../instance";
import { PERSONA_IDS } from "../seed";
import { NotFoundError, ValidationError } from "../simulate";
import { auditRepo, queryAudit, settingsRepo, validateOrgSettings } from "./admin";
import {
  customersRepo,
  depotsRepo,
  driversRepo,
  peopleRepo,
  queryVehicles,
  vehiclesRepo,
} from "./catalog";
import { computeMetrics, metricsRepo } from "./metrics";
import {
  VersionConflictError,
  exceptionsRepo,
  manifestViewsRepo,
  queryExceptions,
  routesRepo,
  telemetryRepo,
  type ManifestViewInput,
} from "./operations";
import { matchingRules, quotesRepo, rateCardsRepo } from "./rates";
import { paginate, sortBy } from "./shared";
import { queryShipments, shipmentsRepo, type ShipmentInput } from "./shipments";

const today = () => format(new Date(), "yyyy-MM-dd");

function validInput(overrides: Partial<ShipmentInput> = {}): ShipmentInput {
  const db = getDb();
  const zone = db.zones.get("zone_0001");
  if (!zone) throw new Error("missing zone");
  const date = today();
  return {
    customerId: "cus_0001",
    depotId: zone.depotId,
    priority: "express",
    contactName: "Receiving desk",
    address: "12 Market Street",
    zoneId: zone.id,
    location: polygonCentroid(zone.polygon),
    promisedDate: date,
    windowStart: `${date}T13:00:00.000Z`,
    windowEnd: `${date}T15:00:00.000Z`,
    parcels: [
      { description: "Box", weightKg: 12, volumeM3: 0.1, pallets: 0 },
      { description: "Pallet", weightKg: 300, volumeM3: 1.2, pallets: 1 },
    ],
    serviceMinutes: 10,
    tags: ["fragile"],
    notes: "Ring the bell",
    ...overrides,
  };
}

beforeEach(() => {
  setActor(PERSONA_IDS.dispatcher);
});

describe("shared helpers", () => {
  it("paginates with clamped pages", () => {
    const items = Array.from({ length: 45 }, (_, i) => i);
    expect(paginate(items, { page: 3, pageSize: 20 }).items).toEqual([40, 41, 42, 43, 44]);
    expect(paginate(items, { page: 99, pageSize: 20 }).page).toBe(3);
    expect(paginate([], {}).page).toBe(1);
  });

  it("sorts with nulls last", () => {
    const rows = [{ v: 2 }, { v: null }, { v: 1 }];
    expect(sortBy(rows, { id: "v", desc: false }, (r) => r.v).map((r) => r.v)).toEqual([
      1,
      2,
      null,
    ]);
  });
});

describe("shipments", () => {
  it("filters, searches and sorts", () => {
    const all = getDb().shipments.all();
    const critical = queryShipments(all, { priorities: ["critical"], pageSize: 1000 });
    expect(critical.items.every((s) => s.priority === "critical")).toBe(true);
    const target = all[10] as Shipment;
    expect(queryShipments(all, { search: target.reference }).items[0]?.id).toBe(target.id);
    const byWeight = queryShipments(all, { sort: { id: "weightKg", desc: true }, pageSize: 5 });
    const weights = byWeight.items.map((s) => s.totals.weightKg);
    expect([...weights].sort((a, b) => b - a)).toEqual(weights);
    const active = queryShipments(all, { activeOnly: true, pageSize: 2000 });
    expect(active.items.every((s) => ["created", "planned", "in_transit"].includes(s.status))).toBe(
      true,
    );
    const dated = queryShipments(all, {
      promisedDate: today(),
      depotId: "dep_0001",
      pageSize: 2000,
    });
    expect(dated.items.every((s) => s.promisedDate === today() && s.depotId === "dep_0001")).toBe(
      true,
    );
  });

  it("creates a shipment with totals, an event and an audit entry", async () => {
    const created = await shipmentsRepo.create(validInput());
    expect(created.reference).toMatch(/^WP-1\d{5}$/);
    expect(created.status).toBe("created");
    expect(created.totals).toEqual({ weightKg: 312, volumeM3: 1.3, pallets: 1 });
    const events = await shipmentsRepo.events(created.id);
    expect(events.map((e) => e.type)).toEqual(["created"]);
    const audit = await auditRepo.list({ entity: "shipment", search: created.id });
    expect(audit.items).toHaveLength(1);
    expect(audit.items[0]?.summary).toBe(`Created shipment ${created.reference}`);
    expect(audit.items[0]?.actorId).toBe(PERSONA_IDS.dispatcher);
  });

  it("rejects invalid input", async () => {
    await expect(shipmentsRepo.create(validInput({ customerId: "nope" }))).rejects.toThrow(
      "Choose a valid customer",
    );
    await expect(shipmentsRepo.create(validInput({ zoneId: "zone_0009" }))).rejects.toThrow(
      /zone must belong/,
    );
    await expect(
      shipmentsRepo.create(validInput({ location: { x: 999, y: 999 } })),
    ).rejects.toThrow(/outside the zone/);
    await expect(shipmentsRepo.create(validInput({ parcels: [] }))).rejects.toThrow(
      "Add at least one parcel",
    );
    const input = validInput();
    await expect(
      shipmentsRepo.create({ ...input, windowEnd: input.windowStart }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("updates only shipments that have not left the depot", async () => {
    const created = await shipmentsRepo.create(validInput());
    const updated = await shipmentsRepo.update(created.id, validInput({ priority: "critical" }));
    expect(updated.priority).toBe("critical");
    const moving = getDb().shipments.find((s) => s.status === "in_transit")[0] as Shipment;
    await expect(shipmentsRepo.update(moving.id, validInput())).rejects.toThrow(
      /have not left the depot/,
    );
  });

  it("transitions with guards and records proof of delivery", async () => {
    const moving = getDb().shipments.find((s) => s.status === "in_transit")[0] as Shipment;
    await expect(shipmentsRepo.transition(moving.id, "delivered")).rejects.toThrow(
      "Record who signed for the delivery",
    );
    const delivered = await shipmentsRepo.transition(moving.id, "delivered", { signedBy: "Ava" });
    expect(delivered.status).toBe("delivered");
    expect(delivered.proofOfDelivery?.signedBy).toBe("Ava");
    expect(delivered.deliveredAt).not.toBeNull();
    await expect(shipmentsRepo.transition("missing", "planned")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("removes a cancelled shipment from its route and resequences", async () => {
    const planned = getDb().shipments.find(
      (s) => s.status === "planned" && s.routeId !== null,
    )[0] as Shipment;
    const routeId = planned.routeId as string;
    const before = getDb().routes.get(routeId)?.stops.length ?? 0;
    const cancelled = await shipmentsRepo.transition(planned.id, "cancelled");
    expect(cancelled.routeId).toBeNull();
    const route = getDb().routes.get(routeId);
    expect(route?.stops).toHaveLength(before - 1);
    expect(route?.stops.map((s) => s.sequence)).toEqual(route?.stops.map((_s, i) => i + 1));
  });

  it("adds notes and rejects empty ones", async () => {
    const shipment = getDb().shipments.all()[0] as Shipment;
    await expect(shipmentsRepo.addNote(shipment.id, "  ")).rejects.toThrow("Note cannot be empty");
    const note = await shipmentsRepo.addNote(shipment.id, "Called ahead");
    expect(note.type).toBe("note");
  });

  it("fetches several shipments in order and skips missing ids", async () => {
    const [a, b] = getDb().shipments.all() as [Shipment, Shipment];
    const rows = await shipmentsRepo.many([b.id, "missing", a.id]);
    expect(rows.map((r) => r.id)).toEqual([b.id, a.id]);
  });
});

describe("routes", () => {
  it("lists today's routes with summaries", async () => {
    const summaries = await routesRepo.summaries({ date: today() });
    expect(summaries.length).toBeGreaterThan(0);
    for (const summary of summaries) {
      expect(summary.stopCount).toBe(summary.route.stops.length);
      expect(summary.distanceKm).toBeGreaterThan(0);
      expect(summary.load.load.weightKg).toBeGreaterThan(0);
    }
  });

  it("returns a route detail with an ETA per stop", async () => {
    const route = getDb().routes.find((r) => r.date === today())[0];
    if (!route) throw new Error("missing route");
    const detail = await routesRepo.detail(route.id);
    expect(detail.etas).toHaveLength(route.stops.length);
    expect(detail.shipments).toHaveLength(route.stops.length);
    await expect(routesRepo.detail("missing")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lists unplanned shipments ordered by window", async () => {
    const rows = await routesRepo.unplanned(today(), "dep_0001");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((s) => s.routeId === null && s.depotId === "dep_0001")).toBe(true);
    const starts = rows.map((s) => s.timeWindow.start);
    expect([...starts].sort()).toEqual(starts);
  });

  it("returns route history for a vehicle", async () => {
    const route = getDb().routes.all()[0];
    const history = await routesRepo.history({ vehicleId: route?.vehicleId ?? "" });
    expect(history.every((r) => r.vehicleId === route?.vehicleId)).toBe(true);
  });
});

describe("exceptions", () => {
  it("orders unresolved first, then by severity", () => {
    const page = queryExceptions(getDb().exceptions.all(), { pageSize: 500 });
    const firstResolved = page.items.findIndex((e) => e.status === "resolved");
    expect(page.items.slice(firstResolved).every((e) => e.status === "resolved")).toBe(true);
  });

  it("claims and resolves with optimistic concurrency", async () => {
    const open = getDb().exceptions.find((e) => e.status === "open")[0];
    if (!open) throw new Error("no open exception");
    const claimed = await exceptionsRepo.claim(open.id, open.version);
    expect(claimed.version).toBe(open.version + 1);
    expect(claimed.claimedBy).toBe(PERSONA_IDS.dispatcher);
    await expect(exceptionsRepo.resolve(open.id, open.version, "Rebooked")).rejects.toBeInstanceOf(
      VersionConflictError,
    );
    await expect(exceptionsRepo.resolve(open.id, claimed.version, "ok")).rejects.toThrow(
      "Describe the resolution",
    );
    const resolved = await exceptionsRepo.resolve(open.id, claimed.version, "Redelivery booked");
    expect(resolved.status).toBe("resolved");
    const events = await shipmentsRepo.events(open.shipmentId);
    expect(events.at(-1)?.message).toContain("Redelivery booked");
  });

  it("returns the current record on conflict", async () => {
    const open = getDb().exceptions.find((e) => e.status === "open")[0];
    if (!open) throw new Error("no open exception");
    await exceptionsRepo.claim(open.id, open.version);
    try {
      await exceptionsRepo.claim(open.id, open.version);
      throw new Error("expected a conflict");
    } catch (error) {
      expect(error).toBeInstanceOf(VersionConflictError);
      expect((error as VersionConflictError).current.version).toBe(open.version + 1);
      expect((error as VersionConflictError).status).toBe(409);
    }
  });
});

describe("telemetry", () => {
  it("returns pings oldest first and supports backfill", async () => {
    const vehicle = getDb().vehicles.find((v) => v.status === "on_route")[0];
    if (!vehicle) throw new Error("no vehicle on route");
    const pings = await telemetryRepo.history(vehicle.id);
    expect(pings.length).toBe(20);
    expect((pings[0]?.recordedAt ?? "") < (pings[19]?.recordedAt ?? "")).toBe(true);
    const since = await telemetryRepo.since(pings[10]?.recordedAt ?? "");
    expect(since.every((p) => p.recordedAt > (pings[10]?.recordedAt ?? ""))).toBe(true);
  });
});

describe("manifest views", () => {
  const input: ManifestViewInput = {
    name: "My view",
    shared: false,
    columns: [{ id: "reference", width: 120, visible: true, pinned: "left" }],
    filters: [],
    sort: null,
    groupBy: null,
  };

  it("lists shared and owned views", async () => {
    setActor(PERSONA_IDS.viewer);
    const views = await manifestViewsRepo.list();
    expect(views.map((v) => v.name)).toEqual(["Today by depot"]);
  });

  it("creates, updates and deletes owned views", async () => {
    const created = await manifestViewsRepo.create(input);
    expect(created.ownerId).toBe(PERSONA_IDS.dispatcher);
    const updated = await manifestViewsRepo.update(created.id, { ...input, name: "Renamed" });
    expect(updated.name).toBe("Renamed");
    await manifestViewsRepo.remove(created.id);
    expect(getDb().manifestViews.has(created.id)).toBe(false);
  });

  it("validates views and protects other owners", async () => {
    await expect(manifestViewsRepo.create({ ...input, name: "" })).rejects.toThrow("Name the view");
    await expect(
      manifestViewsRepo.create({
        ...input,
        columns: [{ id: "reference", width: 120, visible: false, pinned: null }],
      }),
    ).rejects.toThrow("Show at least one column");
    const adminView = getDb().manifestViews.get("view_0002") as ManifestView;
    await expect(manifestViewsRepo.remove(adminView.id)).rejects.toThrow(/Only the owner/);
  });
});

describe("rates", () => {
  it("lists rate cards by status and customer", async () => {
    const active = await rateCardsRepo.list({ statuses: ["active"] });
    expect(active).toHaveLength(12);
    const forCustomer = await rateCardsRepo.list({ customerId: "cus_0001" });
    expect(forCustomer.every((c) => c.customerId === "cus_0001")).toBe(true);
    await expect(rateCardsRepo.get("missing")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("matches rules by mode, weight and lane with priority first", async () => {
    const card = await rateCardsRepo.get("rc_0001");
    const lane = card.rules.find((r) => r.originZoneId !== null);
    const generic = matchingRules(card.rules, { mode: "ltl", weightKg: 500 });
    expect(generic.every((r) => r.originZoneId === null)).toBe(true);
    const specific = matchingRules(card.rules, {
      mode: "ltl",
      weightKg: 500,
      originZoneId: lane?.originZoneId ?? "",
      destinationZoneId: lane?.destinationZoneId ?? "",
    });
    expect(specific[0]?.id).toBe(lane?.id);
    expect(matchingRules(card.rules, { mode: "parcel", weightKg: 30 })[0]?.minWeightKg).toBe(30);
  });

  it("lists quotes with their versions", async () => {
    const quotes = await quotesRepo.list();
    expect(quotes).toHaveLength(4);
    const versions = await quotesRepo.versions(quotes[0]?.id ?? "");
    expect(versions.map((v) => v.version)).toEqual(
      Array.from({ length: versions.length }, (_, i) => i + 1),
    );
  });
});

describe("catalog", () => {
  it("lists depots, customers, drivers and people", async () => {
    expect((await depotsRepo.all()).map((d) => d.code).sort()).toEqual([
      "HVN",
      "HVS",
      "MLB",
      "RDG",
    ]);
    const enterprise = await customersRepo.list({ tiers: ["enterprise"] });
    expect(enterprise.items.every((c) => c.tier === "enterprise")).toBe(true);
    const drivers = await driversRepo.list({ depotId: "dep_0002" });
    expect(drivers.total).toBe(10);
    await expect(peopleRepo.get("missing")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("filters and sorts vehicles", () => {
    const vans = queryVehicles(getDb().vehicles.all(), { types: ["van"], pageSize: 100 });
    expect(vans.total).toBe(20);
    const byOdometer = queryVehicles(getDb().vehicles.all(), {
      sort: { id: "odometerKm", desc: true },
      pageSize: 100,
    });
    expect(byOdometer.items[0]?.odometerKm).toBeGreaterThanOrEqual(
      byOdometer.items[1]?.odometerKm ?? 0,
    );
  });

  it("blocks taking a vehicle off a dispatched route", async () => {
    const route = getDb().routes.find((r) => r.status === "dispatched" && r.vehicleId !== null)[0];
    await expect(vehiclesRepo.setStatus(route?.vehicleId ?? "", "maintenance")).rejects.toThrow(
      /dispatched route/,
    );
    const idle = getDb().vehicles.find((v) => v.status === "available")[0];
    const next = await vehiclesRepo.setStatus(idle?.id ?? "", "maintenance");
    expect(next.status).toBe("maintenance");
  });

  it("updates a profile with validation", async () => {
    const person = await peopleRepo.updateProfile(PERSONA_IDS.viewer, {
      name: "  Sam Lee ",
      title: "Analyst",
      timezone: "UTC",
      depotId: "dep_0003",
    });
    expect(person.name).toBe("Sam Lee");
    await expect(
      peopleRepo.updateProfile(PERSONA_IDS.viewer, {
        name: "Sam",
        title: "Analyst",
        timezone: "UTC",
        depotId: "nope",
      }),
    ).rejects.toThrow("Choose a valid depot");
  });
});

describe("metrics", () => {
  it("computes on time rate, daily points and zone loads", async () => {
    const range = { from: subDays(new Date(), 13), to: new Date() };
    const metrics = await metricsRepo.dashboard(range);
    expect(metrics.daily).toHaveLength(14);
    expect(metrics.onTimeRate).toBeGreaterThan(0.3);
    expect(metrics.onTimeRate).toBeLessThanOrEqual(1);
    expect(metrics.busiestZones.length).toBeGreaterThan(0);
    expect(metrics.fleetUtilization).toBeGreaterThan(0);
    const scoped = await metricsRepo.dashboard(range, "dep_0001");
    expect(scoped.deliveredCount).toBeLessThan(metrics.deliveredCount);
  });

  it("handles an empty range", () => {
    const db = getDb();
    const far = new Date(2000, 0, 1);
    const metrics = computeMetrics({
      shipments: db.shipments.all(),
      exceptions: [],
      vehicles: [],
      zones: [],
      range: { from: far, to: far },
    });
    expect(metrics.onTimeRate).toBeNull();
    expect(metrics.fleetUtilization).toBe(0);
    expect(metrics.exceptionsByReason.every((r) => r.count === 0)).toBe(true);
  });
});

describe("admin", () => {
  it("filters the audit log", () => {
    const page = queryAudit(getDb().audit.all(), { entity: "shipment", action: "create" });
    expect(page.items.every((e) => e.entity === "shipment" && e.action === "create")).toBe(true);
  });

  it("validates and saves organization settings", async () => {
    const settings = await settingsRepo.org();
    expect(validateOrgSettings({ ...settings, currency: "cad" })).toMatch(/three letter/);
    expect(validateOrgSettings({ ...settings, onTimeTarget: 1.2 })).toMatch(/between 0 and 100/);
    expect(validateOrgSettings({ ...settings, lateGraceMinutes: -1 })).toMatch(/zero or more/);
    expect(validateOrgSettings({ ...settings, averageSpeedKph: 5 })).toMatch(/between 10/);
    const saved = await settingsRepo.updateOrg({ ...settings, lateGraceMinutes: 20 });
    expect(saved.lateGraceMinutes).toBe(20);
    expect(getDb().orgSettings.lateGraceMinutes).toBe(20);
  });

  it("reads and writes notification preferences", async () => {
    const prefs = await settingsRepo.notifications(PERSONA_IDS.dispatcher);
    const next = await settingsRepo.updateNotifications({ ...prefs, sms: false });
    expect(next.sms).toBe(false);
    await expect(settingsRepo.notifications("nobody")).rejects.toBeInstanceOf(NotFoundError);
  });
});
