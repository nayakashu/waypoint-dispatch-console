import type { AuditListParams } from "./repositories/admin";
import type {
  CustomerListParams,
  DriverListParams,
  VehicleListParams,
} from "./repositories/catalog";
import type { ExceptionListParams, RouteListParams } from "./repositories/operations";
import type { RateCardListParams } from "./repositories/rates";
import type { ShipmentListParams } from "./repositories/shipments";

/**
 * Query key factory. Every key starts with its domain so invalidating
 * `queryKeys.shipments.all` refreshes every shipment query.
 */
export const queryKeys = {
  shipments: {
    all: ["shipments"] as const,
    list: (params: ShipmentListParams) => ["shipments", "list", params] as const,
    detail: (id: string) => ["shipments", "detail", id] as const,
    events: (id: string) => ["shipments", "events", id] as const,
    many: (ids: readonly string[]) => ["shipments", "many", [...ids].sort().join(",")] as const,
  },
  routes: {
    all: ["routes"] as const,
    list: (params: RouteListParams) => ["routes", "list", params] as const,
    summaries: (params: RouteListParams) => ["routes", "summaries", params] as const,
    detail: (id: string) => ["routes", "detail", id] as const,
    unplanned: (date: string, depotId: string | undefined) =>
      ["routes", "unplanned", date, depotId ?? "all"] as const,
    history: (filter: { vehicleId?: string; driverId?: string }) =>
      ["routes", "history", filter] as const,
  },
  depots: {
    all: ["depots"] as const,
    detail: (id: string) => ["depots", "detail", id] as const,
  },
  zones: { all: ["zones"] as const },
  people: {
    all: ["people"] as const,
    detail: (id: string) => ["people", "detail", id] as const,
  },
  customers: {
    all: ["customers"] as const,
    options: ["customers", "options"] as const,
    list: (params: CustomerListParams) => ["customers", "list", params] as const,
    detail: (id: string) => ["customers", "detail", id] as const,
  },
  vehicles: {
    all: ["vehicles"] as const,
    options: ["vehicles", "options"] as const,
    list: (params: VehicleListParams) => ["vehicles", "list", params] as const,
    detail: (id: string) => ["vehicles", "detail", id] as const,
    telemetry: (id: string) => ["vehicles", "telemetry", id] as const,
  },
  drivers: {
    all: ["drivers"] as const,
    options: ["drivers", "options"] as const,
    list: (params: DriverListParams) => ["drivers", "list", params] as const,
    detail: (id: string) => ["drivers", "detail", id] as const,
  },
  exceptions: {
    all: ["exceptions"] as const,
    list: (params: ExceptionListParams) => ["exceptions", "list", params] as const,
    detail: (id: string) => ["exceptions", "detail", id] as const,
    forShipment: (id: string) => ["exceptions", "shipment", id] as const,
  },
  rates: {
    all: ["rates"] as const,
    cards: (params: RateCardListParams) => ["rates", "cards", params] as const,
    card: (id: string) => ["rates", "card", id] as const,
    accessorials: ["rates", "accessorials"] as const,
    quotes: ["rates", "quotes"] as const,
  },
  metrics: {
    dashboard: (from: string, to: string, depotId: string | undefined) =>
      ["metrics", "dashboard", from, to, depotId ?? "all"] as const,
  },
  audit: {
    all: ["audit"] as const,
    list: (params: AuditListParams) => ["audit", "list", params] as const,
  },
  settings: {
    org: ["settings", "org"] as const,
    notifications: (personId: string) => ["settings", "notifications", personId] as const,
  },
};
