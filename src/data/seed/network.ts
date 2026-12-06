import { formatISO, subDays } from "date-fns";
import { rectangle } from "@/lib/geo";
import { slugify } from "@/lib/format";
import {
  ROLES,
  type Customer,
  type Depot,
  type Driver,
  type LicenceClass,
  type MaintenanceRecord,
  type Person,
  type Role,
  type Vehicle,
  type VehicleType,
  type Zone,
} from "@/types/domain";
import { seqId, type Random } from "./random";
import {
  AVATAR_COLORS,
  CUSTOMER_NAMES,
  DEPOT_DEFS,
  FIRST_NAMES,
  LAST_NAMES,
  STAFF_TITLES,
  ZONE_COLORS,
  ZONE_SUFFIXES,
} from "./vocabulary";

export const iso = (d: Date) => formatISO(d);

/** Fixed demo personas, one per role, used by the login screen. */
export const PERSONA_IDS: Record<Role, string> = {
  admin: "per_0001",
  dispatcher: "per_0002",
  planner: "per_0003",
  viewer: "per_0004",
};

export function uniqueNames(rng: Random, count: number): string[] {
  const used = new Set<string>();
  const out: string[] = [];
  while (out.length < count) {
    const name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    if (used.has(name)) continue;
    used.add(name);
    out.push(name);
  }
  return out;
}

export function seedDepotsAndZones(rng: Random, now: Date): { depots: Depot[]; zones: Zone[] } {
  const depots: Depot[] = [];
  const zones: Zone[] = [];
  DEPOT_DEFS.forEach((def, d) => {
    const depotId = seqId("dep", d + 1);
    const zoneIds: string[] = [];
    ZONE_SUFFIXES.forEach((suffix, z) => {
      const col = z % 2;
      const row = Math.floor(z / 2);
      const id = seqId("zone", d * ZONE_SUFFIXES.length + z + 1);
      zoneIds.push(id);
      zones.push({
        id,
        depotId,
        code: `${def.code}-${z + 1}`,
        name: `${def.name} ${suffix}`,
        polygon: rectangle(
          def.origin.x + col * def.zoneSize.w,
          def.origin.y + row * def.zoneSize.h,
          def.zoneSize.w,
          def.zoneSize.h,
        ),
        color: ZONE_COLORS[(d * 2 + z) % ZONE_COLORS.length] ?? "#3b82f6",
      });
    });
    depots.push({
      id: depotId,
      code: def.code,
      name: def.name,
      address: def.address,
      location: {
        x: def.origin.x + def.zoneSize.w,
        y: def.origin.y + def.zoneSize.h,
      },
      timezone: "America/Toronto",
      docks: def.docks,
      cutoffTime: def.cutoffTime,
      managerId: "",
      zoneIds,
      createdAt: iso(subDays(now, rng.int(900, 2000))),
    });
  });
  return { depots, zones };
}

export function seedPeople(rng: Random, now: Date, depots: Depot[]): Person[] {
  const names = uniqueNames(rng, 24);
  return names.map((name, index) => {
    const i = index + 1;
    const role: Role = i <= 4 ? (ROLES[i - 1] as Role) : rng.weighted(ROLES, [1, 8, 4, 2]);
    const depot = depots[index % depots.length] ?? rng.pick(depots);
    return {
      id: seqId("per", i),
      name,
      email: `${slugify(name).replace("-", ".")}@waypoint.example`,
      title:
        role === "admin"
          ? "Operations Director"
          : role === "planner"
            ? "Route Planner"
            : role === "viewer"
              ? "Customer Operations Lead"
              : rng.pick(STAFF_TITLES.slice(0, 2)),
      role,
      depotId: depot.id,
      timezone: "America/Toronto",
      avatarColor: rng.pick(AVATAR_COLORS),
      createdAt: iso(subDays(now, rng.int(60, 1200))),
    };
  });
}

export function assignDepotManagers(depots: Depot[], people: Person[]): void {
  for (const depot of depots) {
    const manager =
      people.find((p) => p.depotId === depot.id && p.role === "dispatcher") ??
      people.find((p) => p.depotId === depot.id);
    depot.managerId = manager?.id ?? "";
  }
}

export function seedCustomers(
  rng: Random,
  now: Date,
  depots: Depot[],
  people: Person[],
): Customer[] {
  const managers = people.filter((p) => p.role !== "viewer");
  return CUSTOMER_NAMES.map((name, index) => ({
    id: seqId("cus", index + 1),
    name,
    tier: rng.weighted(["standard", "priority", "enterprise"] as const, [6, 3, 1]),
    accountManagerId: rng.pick(managers).id,
    defaultDepotId: rng.pick(depots).id,
    contactEmail: `orders@${slugify(name)}.example`,
    createdAt: iso(subDays(now, rng.int(30, 1500))),
  }));
}

const CAPACITY: Record<VehicleType, Vehicle["capacity"]> = {
  van: { weightKg: 1200, volumeM3: 10, pallets: 2 },
  box_truck: { weightKg: 4500, volumeM3: 32, pallets: 10 },
  tractor: { weightKg: 18000, volumeM3: 80, pallets: 26 },
};

const VEHICLE_MIX: VehicleType[] = [
  "van",
  "van",
  "van",
  "van",
  "van",
  "box_truck",
  "box_truck",
  "box_truck",
  "tractor",
];

export function seedVehicles(rng: Random, now: Date, depots: Depot[]): Vehicle[] {
  const out: Vehicle[] = [];
  let seq = 1;
  for (const depot of depots) {
    for (const type of VEHICLE_MIX) {
      const maintenance: MaintenanceRecord[] = Array.from({ length: rng.int(1, 4) }, (_, k) => ({
        id: `mnt_${seq}_${k}`,
        date: iso(subDays(now, rng.int(5, 300))).slice(0, 10),
        kind: rng.pick(["inspection", "repair", "tyres", "service"] as const),
        note: rng.pick([
          "Annual safety inspection passed",
          "Replaced brake pads",
          "Rotated and replaced front tyres",
          "Scheduled oil and filter service",
          "Fixed tail lift hydraulics",
        ]),
        costMinor: rng.int(80, 1800) * 100,
      })).sort((a, b) => b.date.localeCompare(a.date));
      out.push({
        id: seqId("veh", seq),
        plate: `${depot.code}-${String(100 + seq).padStart(3, "0")}`,
        type,
        depotId: depot.id,
        capacity: { ...CAPACITY[type] },
        status: rng.weighted(["available", "maintenance", "out_of_service"] as const, [12, 2, 1]),
        odometerKm: rng.int(8_000, 240_000),
        lastPosition: { ...depot.location },
        lastPingAt: iso(subDays(now, 1)),
        maintenance,
        createdAt: iso(subDays(now, rng.int(200, 2000))),
      });
      seq += 1;
    }
  }
  return out;
}

const LICENCE_FOR: Record<VehicleType, LicenceClass[]> = {
  van: ["B"],
  box_truck: ["B", "C1"],
  tractor: ["B", "C1", "C", "CE"],
};

export function seedDrivers(rng: Random, now: Date, depots: Depot[]): Driver[] {
  const names = uniqueNames(rng, depots.length * 10);
  return names.map((name, index) => {
    const depot = depots[index % depots.length] ?? rng.pick(depots);
    const heavy = index % 5 === 0;
    return {
      id: seqId("drv", index + 1),
      name,
      phone: `+1 555 01${String(index).padStart(2, "0")}`,
      depotId: depot.id,
      status: rng.weighted(["off_shift", "on_leave"] as const, [9, 1]),
      licenceClasses: heavy
        ? LICENCE_FOR.tractor
        : rng.pick([LICENCE_FOR.van, LICENCE_FOR.box_truck]),
      shiftLimits: {
        maxShiftMinutes: rng.pick([480, 540, 600]),
        breakAfterMinutes: 270,
        breakMinutes: 30,
      },
      shiftStart: rng.pick(["06:30", "07:00", "07:30", "08:00"]),
      avatarColor: rng.pick(AVATAR_COLORS),
      hiredAt: iso(subDays(now, rng.int(90, 3000))),
    };
  });
}
