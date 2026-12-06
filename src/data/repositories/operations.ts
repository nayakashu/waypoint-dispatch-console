import { createId } from "@/lib/utils";
import {
  computeRouteEtas,
  lateStopCount,
  loadUtilization,
  routeDistanceKm,
  type LoadUtilization,
} from "@/lib/routing";
import type {
  Shipment,
  StopEta,
  DeliveryException,
  ExceptionReason,
  ExceptionSeverity,
  ExceptionStatus,
  Geofence,
  ManifestView,
  Page,
  Route,
  RouteStatus,
  TelemetryPing,
} from "@/types/domain";
import { getActorId, getDb } from "../instance";
import { ApiError, NotFoundError, ValidationError, simulate } from "../simulate";
import { matchesSearch, nowIso, paginate, recordAudit, type PageParams } from "./shared";

/* ---------- Routes ---------- */

export interface RouteListParams {
  date?: string;
  depotId?: string;
  statuses?: RouteStatus[];
}

export function queryRoutes(all: readonly Route[], params: RouteListParams = {}): Route[] {
  return all
    .filter(
      (r) =>
        (!params.date || r.date === params.date) &&
        (!params.depotId || r.depotId === params.depotId) &&
        (!params.statuses?.length || params.statuses.includes(r.status)),
    )
    .sort((a, b) => a.code.localeCompare(b.code));
}

export interface RouteSummary {
  route: Route;
  stopCount: number;
  distanceKm: number;
  load: LoadUtilization;
  lateStops: number;
}

export interface RouteDetail extends RouteSummary {
  shipments: Shipment[];
  etas: StopEta[];
}

/** Derived numbers for a route: distance, load against the vehicle, late stops. */
export function summarizeRoute(route: Route): RouteDetail {
  const db = getDb();
  const depot = db.depots.get(route.depotId);
  const shipments = route.stops
    .map((stop) => db.shipments.get(stop.shipmentId))
    .filter((s): s is Shipment => Boolean(s));
  const byId = new Map(shipments.map((s) => [s.id, s]));
  const vehicle = route.vehicleId ? db.vehicles.get(route.vehicleId) : undefined;
  const origin = depot?.location ?? { x: 0, y: 0 };
  const etas = computeRouteEtas(route, origin, byId, {
    speedKph: db.orgSettings.averageSpeedKph,
    graceMinutes: db.orgSettings.lateGraceMinutes,
  });
  return {
    route,
    shipments,
    etas,
    stopCount: route.stops.length,
    distanceKm: routeDistanceKm(route.stops, origin, byId),
    load: loadUtilization(shipments, vehicle),
    lateStops: lateStopCount(etas),
  };
}

export const routesRepo = {
  list(params: RouteListParams = {}): Promise<Route[]> {
    return simulate(() => queryRoutes(getDb().routes.all(), params));
  },

  summaries(params: RouteListParams = {}): Promise<RouteSummary[]> {
    return simulate(() =>
      queryRoutes(getDb().routes.all(), params).map((route) => {
        const { shipments: _shipments, etas: _etas, ...summary } = summarizeRoute(route);
        return summary;
      }),
    );
  },

  detail(id: string): Promise<RouteDetail> {
    return simulate(() => {
      const route = getDb().routes.get(id);
      if (!route) throw new NotFoundError("Route", id);
      return summarizeRoute(route);
    });
  },

  /** Shipments for a day and depot that are not on any route yet. */
  unplanned(date: string, depotId?: string): Promise<Shipment[]> {
    return simulate(() =>
      getDb()
        .shipments.find(
          (s) =>
            s.promisedDate === date &&
            s.status === "created" &&
            s.routeId === null &&
            (!depotId || s.depotId === depotId),
        )
        .sort((a, b) => a.timeWindow.start.localeCompare(b.timeWindow.start)),
    );
  },

  get(id: string): Promise<Route> {
    return simulate(() => {
      const route = getDb().routes.get(id);
      if (!route) throw new NotFoundError("Route", id);
      return route;
    });
  },

  /** Routes that used a vehicle or driver, newest first. */
  history(filter: { vehicleId?: string; driverId?: string }, limit = 10): Promise<Route[]> {
    return simulate(() =>
      getDb()
        .routes.find(
          (r) =>
            (!filter.vehicleId || r.vehicleId === filter.vehicleId) &&
            (!filter.driverId || r.driverId === filter.driverId),
        )
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, limit),
    );
  },
};

/* ---------- Exceptions ---------- */

export interface ExceptionListParams extends PageParams {
  search?: string;
  statuses?: ExceptionStatus[];
  reasons?: ExceptionReason[];
  severities?: ExceptionSeverity[];
  depotId?: string;
}

const SEVERITY_RANK: Record<ExceptionSeverity, number> = { high: 1, medium: 2, low: 3 };

export function queryExceptions(
  all: readonly DeliveryException[],
  params: ExceptionListParams = {},
  shipmentRefs: ReadonlyMap<string, string> = new Map(),
): Page<DeliveryException> {
  const filtered = all
    .filter(
      (e) =>
        matchesSearch(params.search, e.description, shipmentRefs.get(e.shipmentId)) &&
        (!params.statuses?.length || params.statuses.includes(e.status)) &&
        (!params.reasons?.length || params.reasons.includes(e.reason)) &&
        (!params.severities?.length || params.severities.includes(e.severity)) &&
        (!params.depotId || e.depotId === params.depotId),
    )
    .sort(
      (a, b) =>
        Number(a.status === "resolved") - Number(b.status === "resolved") ||
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        b.createdAt.localeCompare(a.createdAt),
    );
  return paginate(filtered, { pageSize: 20, ...params });
}

export class VersionConflictError extends ApiError {
  readonly current: DeliveryException;

  constructor(current: DeliveryException) {
    super(
      "This exception was changed by someone else. Review the latest version.",
      409,
      "conflict",
    );
    this.current = current;
  }
}

function requireException(id: string): DeliveryException {
  const exception = getDb().exceptions.get(id);
  if (!exception) throw new NotFoundError("Exception", id);
  return exception;
}

function assertVersion(exception: DeliveryException, expected: number): void {
  if (exception.version !== expected) throw new VersionConflictError(exception);
}

export const exceptionsRepo = {
  list(params: ExceptionListParams = {}): Promise<Page<DeliveryException>> {
    return simulate(() => {
      const db = getDb();
      const refs = new Map(db.shipments.all().map((s) => [s.id, s.reference]));
      return queryExceptions(db.exceptions.all(), params, refs);
    });
  },

  get(id: string): Promise<DeliveryException> {
    return simulate(() => requireException(id));
  },

  forShipment(shipmentId: string): Promise<DeliveryException[]> {
    return simulate(() => getDb().exceptions.find((e) => e.shipmentId === shipmentId));
  },

  /** Take ownership. Fails with 409 when `expectedVersion` is stale. */
  claim(id: string, expectedVersion: number): Promise<DeliveryException> {
    return simulate(
      () => {
        const exception = requireException(id);
        assertVersion(exception, expectedVersion);
        if (exception.status === "resolved") throw new ValidationError("Exception is resolved");
        const next = getDb().exceptions.update(id, {
          claimedBy: getActorId(),
          status: "investigating",
          version: exception.version + 1,
          updatedAt: nowIso(),
        });
        recordAudit("update", "exception", id, "Claimed exception");
        return next;
      },
      { kind: "mutation" },
    );
  },

  resolve(id: string, expectedVersion: number, resolution: string): Promise<DeliveryException> {
    return simulate(
      () => {
        const exception = requireException(id);
        assertVersion(exception, expectedVersion);
        const text = resolution.trim();
        if (text.length < 5) throw new ValidationError("Describe the resolution");
        const now = nowIso();
        const next = getDb().exceptions.update(id, {
          status: "resolved",
          resolution: text,
          claimedBy: exception.claimedBy ?? getActorId(),
          version: exception.version + 1,
          updatedAt: now,
          resolvedAt: now,
        });
        getDb().shipmentEvents.insert({
          id: createId("sev"),
          shipmentId: exception.shipmentId,
          type: "exception",
          actorId: getActorId(),
          message: `Exception resolved: ${text}`,
          createdAt: now,
        });
        recordAudit("update", "exception", id, "Resolved exception");
        return next;
      },
      { kind: "mutation" },
    );
  },
};

/* ---------- Telemetry and geofences ---------- */

export const telemetryRepo = {
  /** Pings for one vehicle, oldest first. */
  history(vehicleId: string, limit = 50): Promise<TelemetryPing[]> {
    return simulate(() =>
      getDb()
        .telemetry.find((p) => p.vehicleId === vehicleId)
        .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))
        .slice(-limit),
    );
  },

  /** Pings recorded after the given instant, for backfilling a live view. */
  since(isoInstant: string): Promise<TelemetryPing[]> {
    return simulate(() =>
      getDb()
        .telemetry.find((p) => p.recordedAt > isoInstant)
        .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)),
    );
  },
};

export const geofencesRepo = {
  all(): Promise<Geofence[]> {
    return simulate(() => getDb().geofences.all());
  },
};

/* ---------- Manifest views ---------- */

export type ManifestViewInput = Omit<ManifestView, "id" | "ownerId" | "updatedAt">;

export function validateManifestView(input: ManifestViewInput): string | null {
  if (input.name.trim().length < 2) return "Name the view";
  if (!input.columns.some((c) => c.visible)) return "Show at least one column";
  const ids = input.columns.map((c) => c.id);
  if (new Set(ids).size !== ids.length) return "Columns must be unique";
  if (input.columns.some((c) => c.width < 60)) return "Columns must be at least 60 pixels wide";
  return null;
}

export const manifestViewsRepo = {
  /** Views the current user owns plus every shared view. */
  list(): Promise<ManifestView[]> {
    return simulate(() => {
      const me = getActorId();
      return getDb()
        .manifestViews.find((v) => v.shared || v.ownerId === me)
        .sort((a, b) => a.name.localeCompare(b.name));
    });
  },

  create(input: ManifestViewInput): Promise<ManifestView> {
    return simulate(
      () => {
        const error = validateManifestView(input);
        if (error) throw new ValidationError(error);
        const view: ManifestView = {
          ...structuredClone(input),
          name: input.name.trim(),
          id: createId("view"),
          ownerId: getActorId(),
          updatedAt: nowIso(),
        };
        getDb().manifestViews.insert(view);
        recordAudit("create", "manifest_view", view.id, `Saved manifest view ${view.name}`);
        return view;
      },
      { kind: "mutation" },
    );
  },

  update(id: string, input: ManifestViewInput): Promise<ManifestView> {
    return simulate(
      () => {
        const db = getDb();
        const existing = db.manifestViews.get(id);
        if (!existing) throw new NotFoundError("Manifest view", id);
        if (existing.ownerId !== getActorId()) {
          throw new ValidationError("Only the owner can change this view");
        }
        const error = validateManifestView(input);
        if (error) throw new ValidationError(error);
        const next = db.manifestViews.update(id, {
          ...structuredClone(input),
          name: input.name.trim(),
          updatedAt: nowIso(),
        });
        recordAudit("update", "manifest_view", id, `Updated manifest view ${next.name}`);
        return next;
      },
      { kind: "mutation" },
    );
  },

  remove(id: string): Promise<void> {
    return simulate(
      () => {
        const db = getDb();
        const existing = db.manifestViews.get(id);
        if (!existing) throw new NotFoundError("Manifest view", id);
        if (existing.ownerId !== getActorId()) {
          throw new ValidationError("Only the owner can delete this view");
        }
        db.manifestViews.remove(id);
        recordAudit("delete", "manifest_view", id, `Deleted manifest view ${existing.name}`);
      },
      { kind: "mutation" },
    );
  },
};
