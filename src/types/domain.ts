/**
 * Domain models for Waypoint Dispatch Console.
 * Timestamps are ISO 8601 strings in UTC. Calendar dates are yyyy-MM-dd.
 * Money is stored in integer minor units (cents). Distances are kilometres
 * on the local Harbor Valley planar grid.
 */

export type Id = string;
export type IsoDate = string;
/** Calendar date, yyyy-MM-dd. */
export type DateKey = string;
/** Integer amount in minor currency units. */
export type Minor = number;

export interface Entity {
  id: Id;
}

export interface Point {
  x: number;
  y: number;
}

/* ---------- Staff and roles ---------- */

export const ROLES = ["admin", "dispatcher", "planner", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export interface Person extends Entity {
  name: string;
  email: string;
  title: string;
  role: Role;
  depotId: Id;
  timezone: string;
  avatarColor: string;
  createdAt: IsoDate;
}

/* ---------- Network: depots and zones ---------- */

export interface Zone extends Entity {
  depotId: Id;
  code: string;
  name: string;
  polygon: Point[];
  color: string;
}

export interface Depot extends Entity {
  code: string;
  name: string;
  address: string;
  location: Point;
  timezone: string;
  docks: number;
  /** Local time after which new shipments roll to the next day, HH:mm. */
  cutoffTime: string;
  managerId: Id;
  zoneIds: Id[];
  createdAt: IsoDate;
}

/* ---------- Customers ---------- */

export const CUSTOMER_TIERS = ["standard", "priority", "enterprise"] as const;
export type CustomerTier = (typeof CUSTOMER_TIERS)[number];

export interface Customer extends Entity {
  name: string;
  tier: CustomerTier;
  accountManagerId: Id;
  defaultDepotId: Id;
  contactEmail: string;
  createdAt: IsoDate;
}

/* ---------- Fleet ---------- */

export const VEHICLE_TYPES = ["van", "box_truck", "tractor"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const VEHICLE_STATUSES = ["available", "on_route", "maintenance", "out_of_service"] as const;
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];

export interface Capacity {
  weightKg: number;
  volumeM3: number;
  pallets: number;
}

export interface MaintenanceRecord {
  id: Id;
  date: DateKey;
  kind: "inspection" | "repair" | "tyres" | "service";
  note: string;
  costMinor: Minor;
}

export interface Vehicle extends Entity {
  plate: string;
  type: VehicleType;
  depotId: Id;
  capacity: Capacity;
  status: VehicleStatus;
  odometerKm: number;
  lastPosition: Point | null;
  lastPingAt: IsoDate | null;
  maintenance: MaintenanceRecord[];
  createdAt: IsoDate;
}

/* ---------- Drivers ---------- */

export const DRIVER_STATUSES = ["on_shift", "off_shift", "on_leave"] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];

export const LICENCE_CLASSES = ["B", "C1", "C", "CE"] as const;
export type LicenceClass = (typeof LICENCE_CLASSES)[number];

export interface ShiftLimits {
  maxShiftMinutes: number;
  /** A break is required after this many minutes of continuous work. */
  breakAfterMinutes: number;
  breakMinutes: number;
}

export interface Driver extends Entity {
  name: string;
  phone: string;
  depotId: Id;
  status: DriverStatus;
  licenceClasses: LicenceClass[];
  shiftLimits: ShiftLimits;
  /** Local shift start, HH:mm. */
  shiftStart: string;
  avatarColor: string;
  hiredAt: IsoDate;
}

/* ---------- Shipments ---------- */

export const SHIPMENT_STATUSES = [
  "created",
  "planned",
  "in_transit",
  "delivered",
  "failed",
  "cancelled",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const PRIORITIES = ["standard", "express", "critical"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface Parcel {
  id: Id;
  description: string;
  weightKg: number;
  volumeM3: number;
  pallets: number;
}

export interface TimeWindow {
  start: IsoDate;
  end: IsoDate;
}

export interface Destination {
  contactName: string;
  address: string;
  zoneId: Id;
  location: Point;
}

export interface ProofOfDelivery {
  signedBy: string;
  at: IsoDate;
}

export interface Shipment extends Entity {
  reference: string;
  customerId: Id;
  depotId: Id;
  status: ShipmentStatus;
  priority: Priority;
  destination: Destination;
  promisedDate: DateKey;
  timeWindow: TimeWindow;
  parcels: Parcel[];
  totals: Capacity;
  serviceMinutes: number;
  routeId: Id | null;
  tags: string[];
  notes: string;
  proofOfDelivery: ProofOfDelivery | null;
  createdAt: IsoDate;
  updatedAt: IsoDate;
  deliveredAt: IsoDate | null;
}

export const SHIPMENT_EVENT_TYPES = [
  "created",
  "status_changed",
  "assigned",
  "note",
  "exception",
] as const;
export type ShipmentEventType = (typeof SHIPMENT_EVENT_TYPES)[number];

export interface ShipmentEvent extends Entity {
  shipmentId: Id;
  type: ShipmentEventType;
  actorId: Id;
  message: string;
  createdAt: IsoDate;
}

/* ---------- Routes (extension point for Feature 1) ---------- */

export const ROUTE_STATUSES = ["draft", "planned", "dispatched", "completed"] as const;
export type RouteStatus = (typeof ROUTE_STATUSES)[number];

export interface RouteStop {
  id: Id;
  shipmentId: Id;
  sequence: number;
  serviceMinutes: number;
  arrivedAt: IsoDate | null;
  departedAt: IsoDate | null;
}

export interface Route extends Entity {
  code: string;
  depotId: Id;
  date: DateKey;
  driverId: Id | null;
  vehicleId: Id | null;
  status: RouteStatus;
  /** Planned departure from the depot. */
  plannedStart: IsoDate;
  stops: RouteStop[];
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

/** A stop with its computed arrival estimate, produced by `computeRouteEtas`. */
export interface StopEta {
  stopId: Id;
  shipmentId: Id;
  sequence: number;
  legKm: number;
  arrival: IsoDate;
  departure: IsoDate;
  lateMinutes: number;
  earlyMinutes: number;
}

/* ---------- Exceptions and telemetry (extension point for Feature 2) ---------- */

export const EXCEPTION_REASONS = [
  "failed_delivery",
  "damaged",
  "late",
  "address_issue",
  "refused",
] as const;
export type ExceptionReason = (typeof EXCEPTION_REASONS)[number];

export const EXCEPTION_SEVERITIES = ["low", "medium", "high"] as const;
export type ExceptionSeverity = (typeof EXCEPTION_SEVERITIES)[number];

export const EXCEPTION_STATUSES = ["open", "investigating", "resolved"] as const;
export type ExceptionStatus = (typeof EXCEPTION_STATUSES)[number];

export interface DeliveryException extends Entity {
  shipmentId: Id;
  routeId: Id | null;
  depotId: Id;
  reason: ExceptionReason;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  description: string;
  claimedBy: Id | null;
  /** Incremented on every write. Used for optimistic concurrency. */
  version: number;
  resolution: string | null;
  createdAt: IsoDate;
  updatedAt: IsoDate;
  resolvedAt: IsoDate | null;
}

export interface TelemetryPing extends Entity {
  vehicleId: Id;
  position: Point;
  speedKph: number;
  /** Degrees clockwise from north. */
  heading: number;
  recordedAt: IsoDate;
}

export const GEOFENCE_KINDS = ["depot", "customer", "restricted"] as const;
export type GeofenceKind = (typeof GEOFENCE_KINDS)[number];

export interface Geofence extends Entity {
  name: string;
  kind: GeofenceKind;
  center: Point;
  radiusKm: number;
  refId: Id | null;
}

/* ---------- Manifest views (extension point for Feature 3) ---------- */

export const MANIFEST_COLUMN_IDS = [
  "reference",
  "customer",
  "depot",
  "status",
  "priority",
  "promisedDate",
  "zone",
  "weightKg",
  "volumeM3",
  "pallets",
  "route",
  "createdAt",
] as const;
export type ManifestColumnId = (typeof MANIFEST_COLUMN_IDS)[number];

export interface ManifestColumn {
  id: ManifestColumnId;
  width: number;
  visible: boolean;
  pinned: "left" | "right" | null;
}

export type ManifestFilter =
  | { kind: "text"; column: ManifestColumnId; contains: string }
  | { kind: "enum"; column: ManifestColumnId; values: string[] }
  | { kind: "range"; column: ManifestColumnId; min: number | null; max: number | null }
  | { kind: "date"; column: ManifestColumnId; from: DateKey | null; to: DateKey | null };

export interface ManifestView extends Entity {
  name: string;
  ownerId: Id;
  shared: boolean;
  columns: ManifestColumn[];
  filters: ManifestFilter[];
  sort: SortState<ManifestColumnId> | null;
  groupBy: ManifestColumnId | null;
  updatedAt: IsoDate;
}

/* ---------- Rates and quotes (extension point for Feature 4) ---------- */

export const SHIPPING_MODES = ["parcel", "ltl", "ftl"] as const;
export type ShippingMode = (typeof SHIPPING_MODES)[number];

export const RATE_CARD_STATUSES = ["draft", "active", "expired"] as const;
export type RateCardStatus = (typeof RATE_CARD_STATUSES)[number];

export interface RateRule {
  id: Id;
  /** Null matches any zone. */
  originZoneId: Id | null;
  destinationZoneId: Id | null;
  mode: ShippingMode;
  minWeightKg: number;
  maxWeightKg: number | null;
  ratePerKgMinor: Minor;
  flatMinor: Minor;
  /** Higher priority wins when several rules match. */
  priority: number;
}

export interface RateCard extends Entity {
  customerId: Id;
  name: string;
  currency: string;
  status: RateCardStatus;
  validFrom: DateKey;
  validTo: DateKey;
  /** Basis points, 1250 = 12.5%. */
  fuelSurchargeBps: number;
  minimumChargeMinor: Minor;
  rules: RateRule[];
  accessorialIds: Id[];
  updatedAt: IsoDate;
}

export const ACCESSORIAL_CHARGE_TYPES = ["flat", "per_stop", "percent"] as const;
export type AccessorialChargeType = (typeof ACCESSORIAL_CHARGE_TYPES)[number];

export interface Accessorial extends Entity {
  code: string;
  name: string;
  chargeType: AccessorialChargeType;
  /** Minor units for flat and per_stop, basis points for percent. */
  amount: number;
}

export const QUOTE_STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "rejected",
  "sent",
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export interface QuoteLane {
  id: Id;
  originZoneId: Id;
  destinationZoneId: Id;
  mode: ShippingMode;
  weightKg: number;
  monthlyVolume: number;
  pallets: number | null;
}

export interface Quote extends Entity {
  number: string;
  customerId: Id;
  rateCardId: Id | null;
  status: QuoteStatus;
  currentVersion: number;
  createdById: Id;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface QuoteVersion extends Entity {
  quoteId: Id;
  version: number;
  lanes: QuoteLane[];
  accessorialIds: Id[];
  totalMinor: Minor;
  costMinor: Minor;
  marginBps: number;
  note: string;
  createdById: Id;
  createdAt: IsoDate;
}

/* ---------- Audit and settings ---------- */

export const ENTITY_NAMES = [
  "shipment",
  "route",
  "vehicle",
  "driver",
  "depot",
  "customer",
  "exception",
  "rate_card",
  "quote",
  "manifest_view",
  "settings",
] as const;
export type EntityName = (typeof ENTITY_NAMES)[number];

export const AUDIT_ACTIONS = ["create", "update", "delete"] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditEntry extends Entity {
  actorId: Id;
  action: AuditAction;
  entity: EntityName;
  entityId: Id;
  summary: string;
  createdAt: IsoDate;
}

export interface OrgSettings {
  name: string;
  defaultTimezone: string;
  currency: string;
  /** Target on time delivery rate in [0, 1]. */
  onTimeTarget: number;
  /** Minutes after a window ends before a stop counts as late. */
  lateGraceMinutes: number;
  /** Average road speed used for ETA estimates. */
  averageSpeedKph: number;
}

export interface NotificationPrefs {
  personId: Id;
  email: boolean;
  sms: boolean;
  push: boolean;
  minimumExceptionSeverity: ExceptionSeverity;
  dailyDigest: boolean;
}

/* ---------- Shared shapes ---------- */

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SortState<K extends string = string> {
  id: K;
  desc: boolean;
}
