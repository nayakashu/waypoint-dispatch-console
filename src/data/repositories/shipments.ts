import { createId } from "@/lib/utils";
import { checkTransition } from "@/lib/shipmentStatus";
import { sumCapacity } from "@/lib/routing";
import { pointInPolygon } from "@/lib/geo";
import type {
  Page,
  Parcel,
  Point,
  Priority,
  Shipment,
  ShipmentEvent,
  ShipmentStatus,
  SortState,
} from "@/types/domain";
import { getActorId, getDb } from "../instance";
import { NotFoundError, ValidationError, simulate } from "../simulate";
import { matchesSearch, nowIso, paginate, recordAudit, sortBy, type PageParams } from "./shared";

export type ShipmentSortKey =
  "reference" | "status" | "priority" | "promisedDate" | "createdAt" | "weightKg";

export interface ShipmentListParams extends PageParams {
  search?: string;
  statuses?: ShipmentStatus[];
  priorities?: Priority[];
  depotId?: string;
  customerId?: string;
  routeId?: string;
  promisedDate?: string;
  activeOnly?: boolean;
  sort?: SortState<ShipmentSortKey>;
}

export interface ParcelInput {
  description: string;
  weightKg: number;
  volumeM3: number;
  pallets: number;
}

export interface ShipmentInput {
  customerId: string;
  depotId: string;
  priority: Priority;
  contactName: string;
  address: string;
  zoneId: string;
  location: Point;
  promisedDate: string;
  windowStart: string;
  windowEnd: string;
  parcels: ParcelInput[];
  serviceMinutes: number;
  tags: string[];
  notes: string;
}

const PRIORITY_RANK: Record<Priority, number> = { critical: 1, express: 2, standard: 3 };
const STATUS_RANK: Record<ShipmentStatus, number> = {
  created: 1,
  planned: 2,
  in_transit: 3,
  failed: 4,
  delivered: 5,
  cancelled: 6,
};

/** Pure filter, sort and paginate. Exported for unit tests. */
export function queryShipments(
  all: readonly Shipment[],
  params: ShipmentListParams = {},
): Page<Shipment> {
  const filtered = all.filter(
    (s) =>
      matchesSearch(params.search, s.reference, s.destination.address, s.destination.contactName) &&
      (!params.statuses?.length || params.statuses.includes(s.status)) &&
      (!params.priorities?.length || params.priorities.includes(s.priority)) &&
      (!params.depotId || s.depotId === params.depotId) &&
      (!params.customerId || s.customerId === params.customerId) &&
      (!params.routeId || s.routeId === params.routeId) &&
      (!params.promisedDate || s.promisedDate === params.promisedDate) &&
      (!params.activeOnly || ["created", "planned", "in_transit"].includes(s.status)),
  );
  const sorted = sortBy(filtered, params.sort ?? { id: "createdAt", desc: true }, (s, key) => {
    switch (key as ShipmentSortKey) {
      case "reference":
        return s.reference;
      case "status":
        return STATUS_RANK[s.status];
      case "priority":
        return PRIORITY_RANK[s.priority];
      case "promisedDate":
        return `${s.promisedDate}${s.timeWindow.start}`;
      case "weightKg":
        return s.totals.weightKg;
      case "createdAt":
      default:
        return s.createdAt;
    }
  });
  return paginate(sorted, params);
}

export function validateShipmentInput(input: ShipmentInput): string | null {
  const db = getDb();
  if (!db.customers.has(input.customerId)) return "Choose a valid customer";
  const depot = db.depots.get(input.depotId);
  if (!depot) return "Choose a valid depot";
  const zone = db.zones.get(input.zoneId);
  if (!zone || zone.depotId !== depot.id) return "The zone must belong to the selected depot";
  if (!pointInPolygon(input.location, zone.polygon)) return "The location is outside the zone";
  if (input.parcels.length === 0) return "Add at least one parcel";
  if (input.parcels.some((p) => p.weightKg <= 0)) return "Parcel weight must be positive";
  if (new Date(input.windowEnd).getTime() <= new Date(input.windowStart).getTime()) {
    return "The delivery window must end after it starts";
  }
  return null;
}

function requireShipment(id: string): Shipment {
  const shipment = getDb().shipments.get(id);
  if (!shipment) throw new NotFoundError("Shipment", id);
  return shipment;
}

function addEvent(shipmentId: string, type: ShipmentEvent["type"], message: string): ShipmentEvent {
  return getDb().shipmentEvents.insert({
    id: createId("sev"),
    shipmentId,
    type,
    actorId: getActorId(),
    message,
    createdAt: nowIso(),
  });
}

function toParcels(shipmentId: string, inputs: ParcelInput[]): Parcel[] {
  return inputs.map((p, index) => ({
    id: `${shipmentId}_p${index + 1}`,
    description: p.description.trim() || "Parcel",
    weightKg: p.weightKg,
    volumeM3: p.volumeM3,
    pallets: p.pallets,
  }));
}

export const shipmentsRepo = {
  list(params: ShipmentListParams = {}): Promise<Page<Shipment>> {
    return simulate(() => queryShipments(getDb().shipments.all(), params));
  },

  get(id: string): Promise<Shipment> {
    return simulate(() => requireShipment(id));
  },

  /** Several shipments by id, in the order given. Missing ids are skipped. */
  many(ids: readonly string[]): Promise<Shipment[]> {
    return simulate(() => {
      const db = getDb();
      return ids.map((id) => db.shipments.get(id)).filter((s): s is Shipment => Boolean(s));
    });
  },

  events(shipmentId: string): Promise<ShipmentEvent[]> {
    return simulate(() =>
      getDb()
        .shipmentEvents.find((e) => e.shipmentId === shipmentId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    );
  },

  create(input: ShipmentInput): Promise<Shipment> {
    return simulate(
      () => {
        const error = validateShipmentInput(input);
        if (error) throw new ValidationError(error);
        const db = getDb();
        db.shipmentSequence += 1;
        const id = `shp_${db.shipmentSequence}`;
        const parcels = toParcels(id, input.parcels);
        const now = nowIso();
        const shipment: Shipment = {
          id,
          reference: `WP-${db.shipmentSequence}`,
          customerId: input.customerId,
          depotId: input.depotId,
          status: "created",
          priority: input.priority,
          destination: {
            contactName: input.contactName.trim(),
            address: input.address.trim(),
            zoneId: input.zoneId,
            location: input.location,
          },
          promisedDate: input.promisedDate,
          timeWindow: { start: input.windowStart, end: input.windowEnd },
          parcels,
          totals: sumCapacity(parcels),
          serviceMinutes: input.serviceMinutes,
          routeId: null,
          tags: input.tags,
          notes: input.notes.trim(),
          proofOfDelivery: null,
          createdAt: now,
          updatedAt: now,
          deliveredAt: null,
        };
        db.shipments.insert(shipment);
        addEvent(id, "created", "Shipment created manually.");
        recordAudit("create", "shipment", id, `Created shipment ${shipment.reference}`);
        return shipment;
      },
      { kind: "mutation" },
    );
  },

  update(id: string, input: ShipmentInput): Promise<Shipment> {
    return simulate(
      () => {
        const existing = requireShipment(id);
        if (!["created", "planned"].includes(existing.status)) {
          throw new ValidationError("Only shipments that have not left the depot can be edited");
        }
        const error = validateShipmentInput(input);
        if (error) throw new ValidationError(error);
        const parcels = toParcels(id, input.parcels);
        const next = getDb().shipments.update(id, {
          customerId: input.customerId,
          depotId: input.depotId,
          priority: input.priority,
          destination: {
            contactName: input.contactName.trim(),
            address: input.address.trim(),
            zoneId: input.zoneId,
            location: input.location,
          },
          promisedDate: input.promisedDate,
          timeWindow: { start: input.windowStart, end: input.windowEnd },
          parcels,
          totals: sumCapacity(parcels),
          serviceMinutes: input.serviceMinutes,
          tags: input.tags,
          notes: input.notes.trim(),
          updatedAt: nowIso(),
        });
        recordAudit("update", "shipment", id, `Updated shipment ${existing.reference}`);
        return next;
      },
      { kind: "mutation" },
    );
  },

  transition(
    id: string,
    to: ShipmentStatus,
    context: { signedBy?: string } = {},
  ): Promise<Shipment> {
    return simulate(
      () => {
        const db = getDb();
        const shipment = requireShipment(id);
        const check = checkTransition(shipment, to, context);
        if (!check.ok) throw new ValidationError(check.reason ?? "Invalid transition");
        const now = nowIso();
        const leavingRoute = to === "created" || to === "cancelled";
        if (leavingRoute && shipment.routeId) {
          const route = db.routes.get(shipment.routeId);
          if (route) {
            db.routes.update(route.id, {
              stops: route.stops
                .filter((s) => s.shipmentId !== id)
                .map((s, index) => ({ ...s, sequence: index + 1 })),
              updatedAt: now,
            });
          }
        }
        const next = db.shipments.update(id, {
          status: to,
          updatedAt: now,
          routeId: leavingRoute ? null : shipment.routeId,
          deliveredAt: to === "delivered" ? now : shipment.deliveredAt,
          proofOfDelivery:
            to === "delivered" ? { signedBy: context.signedBy?.trim() ?? "", at: now } : null,
        });
        addEvent(id, "status_changed", `Status changed to ${to.replace("_", " ")}.`);
        recordAudit("update", "shipment", id, `Moved ${shipment.reference} to ${to}`);
        return next;
      },
      { kind: "mutation" },
    );
  },

  addNote(id: string, message: string): Promise<ShipmentEvent> {
    return simulate(
      () => {
        requireShipment(id);
        const text = message.trim();
        if (!text) throw new ValidationError("Note cannot be empty");
        getDb().shipments.update(id, { updatedAt: nowIso() });
        return addEvent(id, "note", text);
      },
      { kind: "mutation" },
    );
  },
};
