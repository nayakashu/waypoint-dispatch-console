import { describe, expect, it } from "vitest";
import { pointInPolygon, rectangle } from "@/lib/geo";
import type { Shipment, Zone } from "@/types/domain";
import {
  emptyShipmentForm,
  formToShipmentInput,
  localDateTimeToIso,
  parseTags,
  shipmentFormSchema,
  shipmentToForm,
  type ShipmentFormValues,
} from "./shipments/schemas";

function valid(overrides: Partial<ShipmentFormValues> = {}): ShipmentFormValues {
  return {
    ...emptyShipmentForm("dep_0001", new Date(2026, 5, 15)),
    customerId: "cus_0001",
    zoneId: "zone_0001",
    contactName: "Receiving desk",
    address: "12 Market Street",
    ...overrides,
  };
}

describe("shipment form schema", () => {
  it("accepts a complete form", () => {
    expect(shipmentFormSchema.safeParse(valid()).success).toBe(true);
  });

  it("reports missing required fields", () => {
    const result = shipmentFormSchema.safeParse(emptyShipmentForm(null, new Date()));
    expect(result.success).toBe(false);
    const messages = result.error?.issues.map((i) => i.message) ?? [];
    expect(messages).toContain("Choose a customer");
    expect(messages).toContain("Choose a depot");
    expect(messages).toContain("Choose a delivery zone");
  });

  it("requires the window to end after it starts", () => {
    const result = shipmentFormSchema.safeParse(
      valid({ windowStart: "14:00", windowEnd: "13:00" }),
    );
    expect(result.error?.issues[0]?.path).toEqual(["windowEnd"]);
  });

  it("validates parcels", () => {
    expect(shipmentFormSchema.safeParse(valid({ parcels: [] })).success).toBe(false);
    const negative = shipmentFormSchema.safeParse(
      valid({ parcels: [{ description: "", weightKg: -1, volumeM3: 0, pallets: 0 }] }),
    );
    expect(negative.error?.issues[0]?.message).toBe("Weight must be positive");
  });
});

describe("shipment form mapping", () => {
  const zone: Zone = {
    id: "zone_0001",
    depotId: "dep_0001",
    code: "HVN-1",
    name: "Harbor North West",
    polygon: rectangle(8, 44, 24, 16),
    color: "#000",
  };

  it("normalizes tags", () => {
    expect(parseTags(" Fragile, fragile ,, Signature ")).toEqual(["fragile", "signature"]);
  });

  it("builds repository input with the zone centroid and ISO window", () => {
    const input = formToShipmentInput(valid({ tagsText: "Cold-Chain" }), zone);
    expect(pointInPolygon(input.location, zone.polygon)).toBe(true);
    expect(input.windowStart).toBe(localDateTimeToIso(input.promisedDate, "09:00"));
    expect(input.tags).toEqual(["cold-chain"]);
  });

  it("round trips an existing shipment", () => {
    const input = formToShipmentInput(valid(), zone);
    const shipment = {
      ...input,
      id: "shp_1",
      reference: "WP-1",
      status: "created",
      destination: {
        contactName: input.contactName,
        address: input.address,
        zoneId: input.zoneId,
        location: input.location,
      },
      timeWindow: { start: input.windowStart, end: input.windowEnd },
      parcels: input.parcels.map((p, i) => ({ ...p, id: `p${i}` })),
    } as unknown as Shipment;
    const form = shipmentToForm(shipment);
    expect(form.windowStart).toBe("09:00");
    expect(form.windowEnd).toBe("12:00");
    expect(form.parcels).toHaveLength(1);
  });
});
