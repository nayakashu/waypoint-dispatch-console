import { describe, expect, it } from "vitest";
import type { Route, Shipment } from "@/types/domain";
import { dayKey, formatDateTime, isWithin, minutesBetween, rangeFromPreset } from "./dates";
import {
  formatKm,
  formatMinutes,
  formatPercent,
  formatVolume,
  formatWeight,
  initials,
  pluralize,
  slugify,
  titleCase,
} from "./format";
import {
  boundsOf,
  distanceKm,
  headingDegrees,
  isWithinRadius,
  lerpPoint,
  pathLengthKm,
  pointInPolygon,
  polygonCentroid,
  rectangle,
  travelMinutes,
} from "./geo";
import { computeViewBox, initialViewport } from "./mapView";
import {
  allocate,
  applyBps,
  assertMinor,
  formatBps,
  formatMoney,
  marginBps,
  sumMinor,
  toMajor,
  toMinor,
} from "./money";
import { can, permissionsFor } from "./permissions";
import {
  computeRouteEtas,
  lateStopCount,
  loadUtilization,
  resequence,
  routeDistanceKm,
  sumCapacity,
} from "./routing";
import {
  canTransition,
  checkTransition,
  isActive,
  isOnTime,
  isOverdue,
  isTerminal,
  nextStatuses,
} from "./shipmentStatus";
import { assertNever, clamp, groupBy, invariant, uniq } from "./utils";

describe("geo", () => {
  it("measures distance, paths and travel time", () => {
    expect(distanceKm({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(
      pathLengthKm([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 10 },
      ]),
    ).toBe(11);
    expect(pathLengthKm([{ x: 1, y: 1 }])).toBe(0);
    expect(travelMinutes(20, 40)).toBe(30);
    expect(travelMinutes(1, 40)).toBe(2);
    expect(() => travelMinutes(5, 0)).toThrow(RangeError);
  });

  it("computes headings clockwise from north", () => {
    expect(headingDegrees({ x: 0, y: 0 }, { x: 0, y: 5 })).toBe(0);
    expect(headingDegrees({ x: 0, y: 0 }, { x: 5, y: 0 })).toBe(90);
    expect(headingDegrees({ x: 0, y: 0 }, { x: 0, y: -5 })).toBe(180);
    expect(headingDegrees({ x: 0, y: 0 }, { x: -5, y: 0 })).toBe(270);
  });

  it("interpolates between points", () => {
    expect(lerpPoint({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.25)).toEqual({ x: 2.5, y: 5 });
  });

  it("tests points against polygons and radii", () => {
    const square = rectangle(0, 0, 10, 10);
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, square)).toBe(false);
    expect(pointInPolygon({ x: 5, y: -1 }, square)).toBe(false);
    expect(polygonCentroid(square)).toEqual({ x: 5, y: 5 });
    expect(polygonCentroid([])).toEqual({ x: 0, y: 0 });
    expect(isWithinRadius({ x: 1, y: 1 }, { x: 0, y: 0 }, 1.5)).toBe(true);
    expect(isWithinRadius({ x: 2, y: 2 }, { x: 0, y: 0 }, 1.5)).toBe(false);
  });

  it("computes padded bounds", () => {
    expect(
      boundsOf(
        [
          { x: 2, y: 3 },
          { x: 8, y: 1 },
        ],
        1,
      ),
    ).toEqual({ minX: 1, minY: 0, maxX: 9, maxY: 4 });
    expect(boundsOf([]).maxX).toBe(120);
  });
});

describe("map viewport", () => {
  it("centers the view box and flips y", () => {
    const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 50 };
    const viewport = initialViewport(bounds);
    expect(viewport).toEqual({ zoom: 1, center: { x: 50, y: 25 } });
    expect(computeViewBox(bounds, viewport)).toBe("0 -50 100 50");
    expect(computeViewBox(bounds, { zoom: 2, center: { x: 50, y: 25 } })).toBe("25 -37.5 50 25");
  });
});

describe("money", () => {
  it("converts between major and minor units", () => {
    expect(toMinor(12.345)).toBe(1235);
    expect(toMajor(1999)).toBe(19.99);
    expect(sumMinor([100, 250, 1])).toBe(351);
    expect(() => assertMinor(1.5)).toThrow(/integer minor units/);
  });

  it("applies basis points with half up rounding", () => {
    expect(applyBps(10_000, 1250)).toBe(1250);
    expect(applyBps(1, 5000)).toBe(1);
    expect(applyBps(1, 1250)).toBe(0);
    expect(applyBps(999, 1000)).toBe(100);
  });

  it("computes margins", () => {
    expect(marginBps(10_000, 7_500)).toBe(2500);
    expect(marginBps(0, 100)).toBe(0);
    expect(marginBps(10_000, 12_000)).toBe(-2000);
  });

  it("allocates without losing cents", () => {
    expect(allocate(100, 3)).toEqual([34, 33, 33]);
    expect(allocate(-100, 3)).toEqual([-34, -33, -33]);
    expect(sumMinor(allocate(1001, 7))).toBe(1001);
    expect(() => allocate(100, 0)).toThrow(RangeError);
  });

  it("formats money and basis points", () => {
    expect(formatMoney(123456, "CAD")).toContain("1,234.56");
    expect(formatBps(1250)).toBe("12.5%");
  });
});

describe("format", () => {
  it("formats people, durations and quantities", () => {
    expect(initials("Ava Patel")).toBe("AP");
    expect(initials("Cher")).toBe("C");
    expect(formatMinutes(45)).toBe("45m");
    expect(formatMinutes(130)).toBe("2h 10m");
    expect(formatMinutes(60 * 26)).toBe("1d 2h");
    expect(formatMinutes(null)).toBe("N/A");
    expect(formatPercent(0.9512)).toBe("95.1%");
    expect(formatPercent(null)).toBe("N/A");
    expect(formatPercent(Infinity)).toBe("N/A");
    expect(formatWeight(950)).toBe("950 kg");
    expect(formatWeight(4500)).toBe("4.5 t");
    expect(formatVolume(3.25)).toBe("3.3 m³");
    expect(formatKm(12.04)).toBe("12.0 km");
    expect(pluralize(1, "stop")).toBe("1 stop");
    expect(pluralize(3, "stop")).toBe("3 stops");
    expect(slugify("  Harbor North Depot! ")).toBe("harbor-north-depot");
    expect(titleCase("out_of_service")).toBe("Out Of Service");
  });
});

describe("dates", () => {
  it("formats and compares dates", () => {
    expect(formatDateTime(null)).toBe("N/A");
    expect(formatDateTime("not a date")).toBe("Invalid date");
    expect(minutesBetween("2026-01-01T10:00:00Z", "2026-01-01T11:30:00Z")).toBe(90);
    const now = new Date(2026, 5, 15, 12);
    const range = rangeFromPreset("7d", now);
    expect(dayKey(range.from)).toBe("2026-06-09");
    expect(isWithin(new Date(2026, 5, 10), range)).toBe(true);
    expect(isWithin(new Date(2026, 5, 1), range)).toBe(false);
  });
});

describe("shipment status", () => {
  it("follows the transition table", () => {
    expect(canTransition("created", "planned")).toBe(true);
    expect(canTransition("created", "delivered")).toBe(false);
    expect(nextStatuses("in_transit")).toEqual(["delivered", "failed"]);
    expect(isTerminal("delivered")).toBe(true);
    expect(isTerminal("failed")).toBe(false);
    expect(isActive({ status: "planned" })).toBe(true);
    expect(isActive({ status: "cancelled" })).toBe(false);
  });

  it("applies business rules on top of the table", () => {
    expect(checkTransition({ status: "planned", routeId: null }, "in_transit")).toEqual({
      ok: false,
      reason: "Assign the shipment to a route before dispatch",
    });
    expect(checkTransition({ status: "planned", routeId: "rte_1" }, "in_transit").ok).toBe(true);
    expect(checkTransition({ status: "in_transit", routeId: "rte_1" }, "delivered").ok).toBe(false);
    expect(
      checkTransition({ status: "in_transit", routeId: "rte_1" }, "delivered", { signedBy: "Ava" })
        .ok,
    ).toBe(true);
    expect(checkTransition({ status: "created", routeId: null }, "created").reason).toMatch(
      /already/,
    );
    expect(checkTransition({ status: "delivered", routeId: null }, "failed").reason).toMatch(
      /Cannot move/,
    );
  });

  it("measures on time and overdue", () => {
    const window = { start: "2026-06-15T09:00:00Z", end: "2026-06-15T11:00:00Z" };
    expect(isOnTime({ deliveredAt: "2026-06-15T10:59:00Z", timeWindow: window })).toBe(true);
    expect(isOnTime({ deliveredAt: "2026-06-15T11:05:00Z", timeWindow: window })).toBe(false);
    expect(isOnTime({ deliveredAt: "2026-06-15T11:05:00Z", timeWindow: window }, 10)).toBe(true);
    expect(isOnTime({ deliveredAt: null, timeWindow: window })).toBeNull();
    const after = new Date("2026-06-15T12:00:00Z");
    expect(isOverdue({ status: "in_transit", timeWindow: window }, after)).toBe(true);
    expect(isOverdue({ status: "delivered", timeWindow: window }, after)).toBe(false);
  });
});

function shipment(id: string, x: number, y: number, start: string, end: string): Shipment {
  return {
    id,
    destination: { contactName: "", address: "", zoneId: "z", location: { x, y } },
    timeWindow: { start, end },
    totals: { weightKg: 100, volumeM3: 1, pallets: 1 },
  } as Shipment;
}

describe("routing", () => {
  const origin = { x: 0, y: 0 };
  const shipments = new Map([
    ["a", shipment("a", 0, 20, "2026-06-15T08:00:00.000Z", "2026-06-15T09:00:00.000Z")],
    ["b", shipment("b", 0, 40, "2026-06-15T10:00:00.000Z", "2026-06-15T10:20:00.000Z")],
  ]);
  const route: Pick<Route, "plannedStart" | "stops"> = {
    plannedStart: "2026-06-15T07:30:00.000Z",
    stops: [
      {
        id: "s2",
        shipmentId: "b",
        sequence: 2,
        serviceMinutes: 10,
        arrivedAt: null,
        departedAt: null,
      },
      {
        id: "s1",
        shipmentId: "a",
        sequence: 1,
        serviceMinutes: 10,
        arrivedAt: null,
        departedAt: null,
      },
    ],
  };

  it("estimates arrivals in sequence order and waits for windows", () => {
    const etas = computeRouteEtas(route, origin, shipments, { speedKph: 40 });
    expect(etas.map((e) => e.stopId)).toEqual(["s1", "s2"]);
    // 20 km at 40 km/h is 30 minutes: arrives 08:00 exactly.
    expect(etas[0]?.arrival).toBe("2026-06-15T08:00:00.000Z");
    expect(etas[0]?.departure).toBe("2026-06-15T08:10:00.000Z");
    // Leaves 08:10, arrives 08:40, waits for the 10:00 window.
    expect(etas[1]?.earlyMinutes).toBe(80);
    expect(etas[1]?.arrival).toBe("2026-06-15T10:00:00.000Z");
    expect(lateStopCount(etas)).toBe(0);
  });

  it("flags late stops after the grace period", () => {
    const slow = computeRouteEtas(route, origin, shipments, { speedKph: 10 });
    expect(slow[0]?.lateMinutes).toBe(30);
    expect(slow[1]?.lateMinutes).toBe(80);
    expect(lateStopCount(slow)).toBe(2);
    const graced = computeRouteEtas(route, origin, shipments, { speedKph: 10, graceMinutes: 60 });
    expect(graced[0]?.lateMinutes).toBe(0);
  });

  it("skips stops whose shipment is missing", () => {
    const etas = computeRouteEtas(
      {
        ...route,
        stops: [
          ...route.stops,
          {
            id: "s3",
            shipmentId: "zz",
            sequence: 3,
            serviceMinutes: 5,
            arrivedAt: null,
            departedAt: null,
          },
        ],
      },
      origin,
      shipments,
    );
    expect(etas).toHaveLength(2);
  });

  it("measures route distance with and without the return leg", () => {
    expect(routeDistanceKm(route.stops, origin, shipments)).toBe(80);
    expect(routeDistanceKm(route.stops, origin, shipments, false)).toBe(40);
    expect(routeDistanceKm([], origin, shipments)).toBe(0);
  });

  it("computes load utilization against vehicle capacity", () => {
    const loads = Array.from(shipments.values());
    expect(sumCapacity(loads.map((s) => s.totals))).toEqual({
      weightKg: 200,
      volumeM3: 2,
      pallets: 2,
    });
    const van = { capacity: { weightKg: 1000, volumeM3: 10, pallets: 1 } };
    const result = loadUtilization(loads, van);
    expect(result.weight).toBeCloseTo(0.2);
    expect(result.pallets).toBe(2);
    expect(result.peak).toBe(2);
    expect(result.overloaded).toBe(true);
    expect(loadUtilization(loads, null).peak).toBe(0);
  });

  it("resequences stops from one", () => {
    const out = resequence([
      { id: "x", sequence: 5 },
      { id: "y", sequence: 2 },
    ]);
    expect(out).toEqual([
      { id: "y", sequence: 1 },
      { id: "x", sequence: 2 },
    ]);
  });
});

describe("permissions", () => {
  it("grants role based permissions", () => {
    expect(can("viewer", "shipment:read")).toBe(true);
    expect(can("viewer", "shipment:write")).toBe(false);
    expect(can("dispatcher", "exception:resolve")).toBe(true);
    expect(can("dispatcher", "route:plan")).toBe(false);
    expect(can("planner", "route:plan")).toBe(true);
    expect(can("planner", "exception:resolve")).toBe(false);
    expect(can("admin", "settings:org")).toBe(true);
    expect(can(null, "shipment:read")).toBe(false);
    expect(permissionsFor("admin").length).toBeGreaterThan(permissionsFor("viewer").length);
  });
});

describe("utils", () => {
  it("groups, dedupes, clamps and guards", () => {
    expect(groupBy(["a1", "b1", "a2"], (s) => s.slice(0, 1) as "a" | "b")).toEqual({
      a: ["a1", "a2"],
      b: ["b1"],
    });
    expect(uniq([1, 1, 2])).toEqual([1, 2]);
    expect(clamp(12, 0, 10)).toBe(10);
    expect(() => invariant(false, "boom")).toThrow("boom");
    expect(() => assertNever("x" as never)).toThrow(/Unexpected value/);
  });
});
