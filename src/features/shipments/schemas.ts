import { z } from "zod";
import { polygonCentroid } from "@/lib/geo";
import type { ShipmentInput } from "@/data/repositories/shipments";
import { PRIORITIES, type Shipment, type Zone } from "@/types/domain";
import { format, parseISO } from "date-fns";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const parcelSchema = z.object({
  description: z.string().trim().max(60, "Keep descriptions under 60 characters"),
  weightKg: z.number({ error: "Enter a weight" }).positive("Weight must be positive").max(25_000),
  volumeM3: z.number({ error: "Enter a volume" }).min(0, "Volume cannot be negative").max(90),
  pallets: z.number({ error: "Enter pallets" }).int().min(0).max(26),
});

export const shipmentFormSchema = z
  .object({
    customerId: z.string().min(1, "Choose a customer"),
    depotId: z.string().min(1, "Choose a depot"),
    zoneId: z.string().min(1, "Choose a delivery zone"),
    priority: z.enum(PRIORITIES),
    contactName: z.string().trim().min(2, "Enter a contact name"),
    address: z.string().trim().min(6, "Enter the delivery address"),
    promisedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a delivery date"),
    windowStart: z.string().regex(TIME, "Use HH:mm"),
    windowEnd: z.string().regex(TIME, "Use HH:mm"),
    serviceMinutes: z.number({ error: "Enter minutes" }).int().min(1).max(120),
    parcels: z.array(parcelSchema).min(1, "Add at least one parcel").max(20),
    tagsText: z.string(),
    notes: z.string().max(500, "Keep notes under 500 characters"),
  })
  .refine((v) => v.windowEnd > v.windowStart, {
    message: "The window must end after it starts",
    path: ["windowEnd"],
  });

export type ShipmentFormValues = z.infer<typeof shipmentFormSchema>;

export function parseTags(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  ).slice(0, 10);
}

/** Combine a calendar date and a local HH:mm into an ISO instant. */
export function localDateTimeToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString();
}

export function emptyShipmentForm(depotId: string | null, today: Date): ShipmentFormValues {
  return {
    customerId: "",
    depotId: depotId ?? "",
    zoneId: "",
    priority: "standard",
    contactName: "",
    address: "",
    promisedDate: format(today, "yyyy-MM-dd"),
    windowStart: "09:00",
    windowEnd: "12:00",
    serviceMinutes: 10,
    parcels: [{ description: "", weightKg: 5, volumeM3: 0.05, pallets: 0 }],
    tagsText: "",
    notes: "",
  };
}

export function shipmentToForm(shipment: Shipment): ShipmentFormValues {
  return {
    customerId: shipment.customerId,
    depotId: shipment.depotId,
    zoneId: shipment.destination.zoneId,
    priority: shipment.priority,
    contactName: shipment.destination.contactName,
    address: shipment.destination.address,
    promisedDate: shipment.promisedDate,
    windowStart: format(parseISO(shipment.timeWindow.start), "HH:mm"),
    windowEnd: format(parseISO(shipment.timeWindow.end), "HH:mm"),
    serviceMinutes: shipment.serviceMinutes,
    parcels: shipment.parcels.map((p) => ({
      description: p.description,
      weightKg: p.weightKg,
      volumeM3: p.volumeM3,
      pallets: p.pallets,
    })),
    tagsText: shipment.tags.join(", "),
    notes: shipment.notes,
  };
}

/**
 * Convert validated form values into a repository input. The delivery point
 * is the zone centroid until Feature 1 adds map based placement.
 */
export function formToShipmentInput(
  values: ShipmentFormValues,
  zone: Zone | undefined,
): ShipmentInput {
  return {
    customerId: values.customerId,
    depotId: values.depotId,
    priority: values.priority,
    contactName: values.contactName,
    address: values.address,
    zoneId: values.zoneId,
    location: zone ? polygonCentroid(zone.polygon) : { x: 0, y: 0 },
    promisedDate: values.promisedDate,
    windowStart: localDateTimeToIso(values.promisedDate, values.windowStart),
    windowEnd: localDateTimeToIso(values.promisedDate, values.windowEnd),
    parcels: values.parcels,
    serviceMinutes: values.serviceMinutes,
    tags: parseTags(values.tagsText),
    notes: values.notes,
  };
}
