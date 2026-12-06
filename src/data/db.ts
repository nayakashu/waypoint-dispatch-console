import type {
  Accessorial,
  AuditEntry,
  Customer,
  DeliveryException,
  Depot,
  Driver,
  Entity,
  Geofence,
  ManifestView,
  NotificationPrefs,
  OrgSettings,
  Person,
  Quote,
  QuoteVersion,
  RateCard,
  Route,
  Shipment,
  ShipmentEvent,
  TelemetryPing,
  Vehicle,
  Zone,
} from "@/types/domain";

export type ChangeType = "insert" | "update" | "remove";

export interface ChangeEvent {
  collection: CollectionName;
  type: ChangeType;
  id: string;
  at: number;
}

export type ChangeListener = (event: ChangeEvent) => void;

/**
 * A typed in-memory table. Records are stored as clones so callers can never
 * mutate stored state by accident.
 */
export class Collection<T extends Entity> {
  private readonly rows = new Map<string, T>();
  readonly name: CollectionName;
  private readonly emit: (event: ChangeEvent) => void;

  constructor(name: CollectionName, emit: (event: ChangeEvent) => void) {
    this.name = name;
    this.emit = emit;
  }

  get size(): number {
    return this.rows.size;
  }

  all(): T[] {
    return Array.from(this.rows.values()).map(clone);
  }

  find(predicate: (row: T) => boolean): T[] {
    const out: T[] = [];
    for (const row of this.rows.values()) if (predicate(row)) out.push(clone(row));
    return out;
  }

  count(predicate: (row: T) => boolean): number {
    let n = 0;
    for (const row of this.rows.values()) if (predicate(row)) n += 1;
    return n;
  }

  get(id: string): T | undefined {
    const row = this.rows.get(id);
    return row ? clone(row) : undefined;
  }

  has(id: string): boolean {
    return this.rows.has(id);
  }

  insert(row: T): T {
    if (this.rows.has(row.id)) throw new Error(`${this.name}: duplicate id ${row.id}`);
    this.rows.set(row.id, clone(row));
    this.emit({ collection: this.name, type: "insert", id: row.id, at: Date.now() });
    return clone(row);
  }

  /** Bulk load without emitting events. Used by the seed. */
  load(rows: readonly T[]): void {
    for (const row of rows) this.rows.set(row.id, clone(row));
  }

  update(id: string, patch: Partial<T>): T {
    const existing = this.rows.get(id);
    if (!existing) throw new Error(`${this.name}: missing id ${id}`);
    const next = { ...existing, ...patch, id } as T;
    this.rows.set(id, clone(next));
    this.emit({ collection: this.name, type: "update", id, at: Date.now() });
    return clone(next);
  }

  remove(id: string): boolean {
    const removed = this.rows.delete(id);
    if (removed) this.emit({ collection: this.name, type: "remove", id, at: Date.now() });
    return removed;
  }

  clear(): void {
    this.rows.clear();
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const COLLECTION_NAMES = [
  "people",
  "depots",
  "zones",
  "customers",
  "vehicles",
  "drivers",
  "shipments",
  "shipmentEvents",
  "routes",
  "exceptions",
  "telemetry",
  "geofences",
  "manifestViews",
  "rateCards",
  "accessorials",
  "quotes",
  "quoteVersions",
  "audit",
] as const;
export type CollectionName = (typeof COLLECTION_NAMES)[number];

export class InMemoryDb {
  private readonly listeners = new Set<ChangeListener>();
  private readonly emitter = (event: ChangeEvent) => {
    for (const listener of this.listeners) listener(event);
  };

  readonly people = new Collection<Person>("people", this.emitter);
  readonly depots = new Collection<Depot>("depots", this.emitter);
  readonly zones = new Collection<Zone>("zones", this.emitter);
  readonly customers = new Collection<Customer>("customers", this.emitter);
  readonly vehicles = new Collection<Vehicle>("vehicles", this.emitter);
  readonly drivers = new Collection<Driver>("drivers", this.emitter);
  readonly shipments = new Collection<Shipment>("shipments", this.emitter);
  readonly shipmentEvents = new Collection<ShipmentEvent>("shipmentEvents", this.emitter);
  readonly routes = new Collection<Route>("routes", this.emitter);
  readonly exceptions = new Collection<DeliveryException>("exceptions", this.emitter);
  readonly telemetry = new Collection<TelemetryPing>("telemetry", this.emitter);
  readonly geofences = new Collection<Geofence>("geofences", this.emitter);
  readonly manifestViews = new Collection<ManifestView>("manifestViews", this.emitter);
  readonly rateCards = new Collection<RateCard>("rateCards", this.emitter);
  readonly accessorials = new Collection<Accessorial>("accessorials", this.emitter);
  readonly quotes = new Collection<Quote>("quotes", this.emitter);
  readonly quoteVersions = new Collection<QuoteVersion>("quoteVersions", this.emitter);
  readonly audit = new Collection<AuditEntry>("audit", this.emitter);

  orgSettings: OrgSettings = {
    name: "Harbor Valley Logistics",
    defaultTimezone: "America/Toronto",
    currency: "CAD",
    onTimeTarget: 0.95,
    lateGraceMinutes: 10,
    averageSpeedKph: 40,
  };

  notificationPrefs = new Map<string, NotificationPrefs>();

  /** Next human readable shipment number, used in references like WP-100245. */
  shipmentSequence = 100_000;
  quoteSequence = 500;

  /**
   * Subscribe to every change in every collection. This is the event bus that
   * live views (for example the tracking view in Feature 2) build on.
   */
  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get listenerCount(): number {
    return this.listeners.size;
  }
}
