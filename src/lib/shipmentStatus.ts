import type { Shipment, ShipmentStatus } from "@/types/domain";
import { toDate } from "./dates";

/** Allowed status moves. Terminal states have no outgoing moves. */
export const SHIPMENT_TRANSITIONS: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  created: ["planned", "cancelled"],
  planned: ["created", "in_transit", "cancelled"],
  in_transit: ["delivered", "failed"],
  failed: ["planned", "cancelled"],
  delivered: [],
  cancelled: [],
};

export function canTransition(from: ShipmentStatus, to: ShipmentStatus): boolean {
  return SHIPMENT_TRANSITIONS[from].includes(to);
}

export function nextStatuses(status: ShipmentStatus): readonly ShipmentStatus[] {
  return SHIPMENT_TRANSITIONS[status];
}

export function isTerminal(status: ShipmentStatus): boolean {
  return SHIPMENT_TRANSITIONS[status].length === 0;
}

export function isActive(shipment: Pick<Shipment, "status">): boolean {
  return ["created", "planned", "in_transit"].includes(shipment.status);
}

export interface TransitionCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Business rules on top of the transition table:
 * - moving to in_transit needs a route
 * - delivered needs a proof of delivery name
 */
export function checkTransition(
  shipment: Pick<Shipment, "status" | "routeId">,
  to: ShipmentStatus,
  context: { signedBy?: string } = {},
): TransitionCheck {
  if (shipment.status === to) return { ok: false, reason: `Shipment is already ${to}` };
  if (!canTransition(shipment.status, to)) {
    return { ok: false, reason: `Cannot move from ${shipment.status} to ${to}` };
  }
  if (to === "in_transit" && !shipment.routeId) {
    return { ok: false, reason: "Assign the shipment to a route before dispatch" };
  }
  if (to === "delivered" && !context.signedBy?.trim()) {
    return { ok: false, reason: "Record who signed for the delivery" };
  }
  return { ok: true };
}

/** A delivered shipment is on time when delivered before its window closed. */
export function isOnTime(
  shipment: Pick<Shipment, "deliveredAt" | "timeWindow">,
  graceMinutes = 0,
): boolean | null {
  if (!shipment.deliveredAt) return null;
  const limit = toDate(shipment.timeWindow.end).getTime() + graceMinutes * 60_000;
  return toDate(shipment.deliveredAt).getTime() <= limit;
}

/** An active shipment whose window already closed. */
export function isOverdue(
  shipment: Pick<Shipment, "status" | "timeWindow">,
  now: Date = new Date(),
): boolean {
  return isActive(shipment) && toDate(shipment.timeWindow.end).getTime() < now.getTime();
}
