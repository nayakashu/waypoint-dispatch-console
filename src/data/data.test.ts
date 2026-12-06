import { format } from "date-fns";
import { describe, expect, it, vi } from "vitest";
import { pointInPolygon } from "@/lib/geo";
import { InMemoryDb } from "./db";
import { getDb, resetDb } from "./instance";
import { createSeededDb, generateShipments, PERSONA_IDS } from "./seed";
import { Random, seqId } from "./seed/random";
import { ApiError, networkStore, simulate } from "./simulate";

describe("Random", () => {
  it("is deterministic for a seed", () => {
    const a = new Random(7);
    const b = new Random(7);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(
      Array.from({ length: 5 }, () => b.next()),
    );
  });

  it("picks, samples and weights within bounds", () => {
    const rng = new Random(1);
    for (let i = 0; i < 50; i += 1) {
      const n = rng.int(3, 5);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(5);
    }
    expect(rng.sample([1, 2, 3], 5)).toHaveLength(3);
    expect(rng.weighted(["a", "b"], [0, 1])).toBe("b");
    expect(() => rng.pick([])).toThrow();
    expect(seqId("shp", 7)).toBe("shp_0007");
  });
});

describe("seed", () => {
  it("produces the same data for the same seed", () => {
    const now = new Date(2026, 5, 15, 10);
    const a = createSeededDb({ seed: 9, now });
    const b = createSeededDb({ seed: 9, now });
    expect(a.shipments.all()).toEqual(b.shipments.all());
    expect(a.routes.all()).toEqual(b.routes.all());
  });

  it("creates one persona per role and a full network", () => {
    const db = getDb();
    expect(db.people.get(PERSONA_IDS.admin)?.role).toBe("admin");
    expect(db.people.get(PERSONA_IDS.dispatcher)?.role).toBe("dispatcher");
    expect(db.people.get(PERSONA_IDS.planner)?.role).toBe("planner");
    expect(db.people.get(PERSONA_IDS.viewer)?.role).toBe("viewer");
    expect(db.depots.size).toBe(4);
    expect(db.zones.size).toBe(16);
    for (const depot of db.depots.all()) {
      expect(depot.zoneIds).toHaveLength(4);
      expect(db.people.has(depot.managerId)).toBe(true);
    }
  });

  it("places every destination inside its zone", () => {
    const db = getDb();
    for (const shipment of db.shipments.all()) {
      const zone = db.zones.get(shipment.destination.zoneId);
      expect(zone?.depotId).toBe(shipment.depotId);
      expect(pointInPolygon(shipment.destination.location, zone?.polygon ?? [])).toBe(true);
    }
  });

  it("builds routes whose stops point back at routed shipments", () => {
    const db = getDb();
    const today = format(new Date(), "yyyy-MM-dd");
    const todays = db.routes.find((r) => r.date === today);
    expect(todays.length).toBeGreaterThan(8);
    for (const route of db.routes.all()) {
      expect(route.stops.map((s) => s.sequence)).toEqual(route.stops.map((_s, i) => i + 1));
      for (const stop of route.stops) {
        expect(db.shipments.get(stop.shipmentId)?.routeId).toBe(route.id);
      }
      const vehicle = route.vehicleId ? db.vehicles.get(route.vehicleId) : undefined;
      expect(vehicle?.depotId).toBe(route.depotId);
    }
  });

  it("leaves some of today's shipments unplanned for the planning board", () => {
    const db = getDb();
    const today = format(new Date(), "yyyy-MM-dd");
    const unplanned = db.shipments.count(
      (s) => s.promisedDate === today && s.status === "created" && s.routeId === null,
    );
    expect(unplanned).toBeGreaterThan(10);
  });

  it("seeds telemetry for vehicles on route and versioned exceptions", () => {
    const db = getDb();
    const onRoute = db.vehicles.find((v) => v.status === "on_route");
    expect(onRoute.length).toBeGreaterThan(0);
    const pinged = new Set(db.telemetry.all().map((p) => p.vehicleId));
    for (const vehicle of onRoute) expect(pinged.has(vehicle.id)).toBe(true);
    for (const exception of db.exceptions.all()) {
      expect(exception.version).toBeGreaterThanOrEqual(1);
      expect(db.shipments.has(exception.shipmentId)).toBe(true);
    }
  });

  it("seeds rate cards, quotes with versions and manifest views", () => {
    const db = getDb();
    expect(db.rateCards.find((c) => c.status === "active").length).toBe(12);
    for (const quote of db.quotes.all()) {
      const versions = db.quoteVersions.find((v) => v.quoteId === quote.id);
      expect(versions).toHaveLength(quote.currentVersion);
    }
    expect(db.manifestViews.size).toBe(2);
  });
});

describe("generateShipments", () => {
  const db = createSeededDb({ seed: 3 });
  const context = {
    now: new Date(2026, 5, 15, 10),
    depots: db.depots.all(),
    zones: db.zones.all(),
    customers: db.customers.all(),
  };

  it("scales to 50,000 rows with unique references", () => {
    const rows = generateShipments({ ...context, count: 50_000, seed: 11 });
    expect(rows).toHaveLength(50_000);
    expect(new Set(rows.map((r) => r.reference)).size).toBe(50_000);
    const statuses = new Set(rows.map((r) => r.status));
    expect(statuses).toContain("delivered");
    expect(statuses).toContain("created");
  });

  it("is deterministic and respects the start sequence", () => {
    const a = generateShipments({ ...context, count: 20, seed: 5, startSequence: 900_001 });
    const b = generateShipments({ ...context, count: 20, seed: 5, startSequence: 900_001 });
    expect(a).toEqual(b);
    expect(a[0]?.reference).toBe("WP-900001");
  });

  it("returns nothing without a network", () => {
    expect(generateShipments({ ...context, depots: [], count: 5, seed: 1 })).toEqual([]);
  });

  it("never dates anything in the future", () => {
    const now = new Date(2026, 5, 15, 0, 30);
    for (const row of generateShipments({ ...context, now, count: 2000, seed: 4 })) {
      expect(new Date(row.createdAt).getTime()).toBeLessThanOrEqual(now.getTime());
      expect(new Date(row.updatedAt).getTime()).toBeLessThanOrEqual(now.getTime());
      if (row.deliveredAt) {
        expect(new Date(row.deliveredAt).getTime()).toBeLessThanOrEqual(now.getTime());
      }
      if (row.status === "delivered" || row.status === "failed") {
        expect(new Date(row.timeWindow.start).getTime()).toBeLessThanOrEqual(now.getTime());
      }
    }
  });

  it("keeps totals equal to the parcel sums", () => {
    for (const row of generateShipments({ ...context, count: 200, seed: 2 })) {
      const weight = row.parcels.reduce((n, p) => n + p.weightKg, 0);
      expect(row.totals.weightKg).toBe(weight);
      expect(new Date(row.timeWindow.end).getTime()).toBeGreaterThan(
        new Date(row.timeWindow.start).getTime(),
      );
    }
  });
});

describe("InMemoryDb", () => {
  it("returns clones so stored rows cannot be mutated", () => {
    const db = getDb();
    const depot = db.depots.get("dep_0001");
    if (!depot) throw new Error("missing depot");
    depot.name = "Changed";
    expect(db.depots.get("dep_0001")?.name).not.toBe("Changed");
  });

  it("emits change events to subscribers and unsubscribes", () => {
    const db = new InMemoryDb();
    const listener = vi.fn();
    const off = db.subscribe(listener);
    expect(db.listenerCount).toBe(1);
    db.accessorials.insert({ id: "a1", code: "X", name: "X", chargeType: "flat", amount: 1 });
    db.accessorials.update("a1", { name: "Y" });
    db.accessorials.remove("a1");
    expect(listener.mock.calls.map(([e]) => (e as { type: string }).type)).toEqual([
      "insert",
      "update",
      "remove",
    ]);
    off();
    expect(db.listenerCount).toBe(0);
    expect(() => db.accessorials.update("missing", {})).toThrow(/missing id/);
  });

  it("rejects duplicate ids and counts with a predicate", () => {
    const db = getDb();
    const depot = db.depots.get("dep_0001");
    if (!depot) throw new Error("missing depot");
    expect(() => db.depots.insert(depot)).toThrow(/duplicate/);
    expect(db.zones.count((z) => z.depotId === "dep_0001")).toBe(4);
  });

  it("resets to a fresh seed", () => {
    const first = getDb();
    first.depots.remove("dep_0001");
    const next = resetDb({ seed: 42 });
    expect(next).not.toBe(first);
    expect(next.depots.has("dep_0001")).toBe(true);
  });
});

describe("simulate", () => {
  it("resolves operations and fails at the configured rate", async () => {
    await expect(simulate(() => 5)).resolves.toBe(5);
    networkStore.setState({ queryFailureRate: 1 });
    await expect(simulate(() => 5)).rejects.toBeInstanceOf(ApiError);
    await expect(simulate(() => 5, { kind: "mutation" })).resolves.toBe(5);
    networkStore.setState({ mutationFailureRate: 1, queryFailureRate: 0 });
    await expect(simulate(() => 5, { kind: "mutation" })).rejects.toMatchObject({ status: 503 });
  });
});
