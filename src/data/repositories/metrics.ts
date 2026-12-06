import { eachDayOfInterval, format } from "date-fns";
import { isOnTime } from "@/lib/shipmentStatus";
import { dayKey, isWithin, toDate, type DateRange } from "@/lib/dates";
import type { DeliveryException, ExceptionReason, Shipment, Vehicle, Zone } from "@/types/domain";
import { EXCEPTION_REASONS } from "@/types/domain";
import { getDb } from "../instance";
import { simulate } from "../simulate";

export interface DailyPoint {
  day: string;
  label: string;
  onTime: number;
  late: number;
  failed: number;
}

export interface ZoneLoad {
  zoneId: string;
  name: string;
  depotId: string;
  shipments: number;
  failed: number;
}

export interface DashboardMetrics {
  onTimeRate: number | null;
  deliveredCount: number;
  inTransitCount: number;
  openExceptions: number;
  highExceptions: number;
  fleetUtilization: number;
  vehiclesOnRoute: number;
  activeVehicles: number;
  daily: DailyPoint[];
  exceptionsByReason: Array<{ reason: ExceptionReason; count: number }>;
  busiestZones: ZoneLoad[];
}

export interface MetricsInput {
  shipments: readonly Shipment[];
  exceptions: readonly DeliveryException[];
  vehicles: readonly Vehicle[];
  zones: readonly Zone[];
  range: DateRange;
  depotId?: string | undefined;
  graceMinutes?: number;
}

/** Pure KPI computation over a date range. Exported for unit tests. */
export function computeMetrics(input: MetricsInput): DashboardMetrics {
  const { range, depotId } = input;
  const grace = input.graceMinutes ?? 0;
  const inDepot = <T extends { depotId: string }>(row: T) => !depotId || row.depotId === depotId;
  const shipments = input.shipments.filter(inDepot);
  const inRange = shipments.filter((s) => isWithin(`${s.promisedDate}T12:00:00`, range));

  const delivered = inRange.filter((s) => s.status === "delivered");
  const onTime = delivered.filter((s) => isOnTime(s, grace) === true).length;

  const days = eachDayOfInterval({ start: range.from, end: range.to });
  const byDay = new Map<string, DailyPoint>(
    days.map((d) => {
      const key = dayKey(d);
      return [key, { day: key, label: format(d, "MMM d"), onTime: 0, late: 0, failed: 0 }];
    }),
  );
  for (const s of inRange) {
    const point = byDay.get(s.promisedDate);
    if (!point) continue;
    if (s.status === "failed") point.failed += 1;
    else if (s.status === "delivered") {
      if (isOnTime(s, grace)) point.onTime += 1;
      else point.late += 1;
    }
  }

  const exceptions = input.exceptions.filter(inDepot);
  const open = exceptions.filter((e) => e.status !== "resolved");
  const reasonCounts = new Map<ExceptionReason, number>();
  for (const e of exceptions) {
    if (!isWithin(toDate(e.createdAt), range)) continue;
    reasonCounts.set(e.reason, (reasonCounts.get(e.reason) ?? 0) + 1);
  }

  const vehicles = input.vehicles.filter(inDepot);
  const usable = vehicles.filter((v) => v.status === "available" || v.status === "on_route");
  const onRoute = vehicles.filter((v) => v.status === "on_route").length;

  const zoneLoads = new Map<string, ZoneLoad>();
  for (const zone of input.zones.filter(inDepot)) {
    zoneLoads.set(zone.id, {
      zoneId: zone.id,
      name: zone.name,
      depotId: zone.depotId,
      shipments: 0,
      failed: 0,
    });
  }
  for (const s of inRange) {
    const load = zoneLoads.get(s.destination.zoneId);
    if (!load) continue;
    load.shipments += 1;
    if (s.status === "failed") load.failed += 1;
  }

  return {
    onTimeRate: delivered.length ? onTime / delivered.length : null,
    deliveredCount: delivered.length,
    inTransitCount: shipments.filter((s) => s.status === "in_transit").length,
    openExceptions: open.length,
    highExceptions: open.filter((e) => e.severity === "high").length,
    fleetUtilization: usable.length ? onRoute / usable.length : 0,
    vehiclesOnRoute: onRoute,
    activeVehicles: usable.length,
    daily: Array.from(byDay.values()),
    exceptionsByReason: EXCEPTION_REASONS.map((reason) => ({
      reason,
      count: reasonCounts.get(reason) ?? 0,
    })),
    busiestZones: Array.from(zoneLoads.values())
      .sort((a, b) => b.shipments - a.shipments)
      .slice(0, 6),
  };
}

export const metricsRepo = {
  dashboard(range: DateRange, depotId?: string): Promise<DashboardMetrics> {
    return simulate(() => {
      const db = getDb();
      return computeMetrics({
        shipments: db.shipments.all(),
        exceptions: db.exceptions.all(),
        vehicles: db.vehicles.all(),
        zones: db.zones.all(),
        range,
        depotId,
        graceMinutes: db.orgSettings.lateGraceMinutes,
      });
    });
  },
};
