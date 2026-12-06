import { format } from "date-fns";
import type {
  Customer,
  CustomerTier,
  Depot,
  Driver,
  DriverStatus,
  Page,
  Person,
  SortState,
  Vehicle,
  VehicleStatus,
  VehicleType,
  Zone,
} from "@/types/domain";
import { getDb } from "../instance";
import { NotFoundError, ValidationError, simulate } from "../simulate";
import { matchesSearch, paginate, recordAudit, sortBy, type PageParams } from "./shared";

function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name);
}

/* ---------- Depots and zones ---------- */

export const depotsRepo = {
  all(): Promise<Depot[]> {
    return simulate(() => getDb().depots.all().sort(byName));
  },

  get(id: string): Promise<Depot> {
    return simulate(() => {
      const depot = getDb().depots.get(id);
      if (!depot) throw new NotFoundError("Depot", id);
      return depot;
    });
  },
};

export const zonesRepo = {
  all(): Promise<Zone[]> {
    return simulate(() =>
      getDb()
        .zones.all()
        .sort((a, b) => a.code.localeCompare(b.code)),
    );
  },
};

/* ---------- People (staff) ---------- */

export const peopleRepo = {
  all(): Promise<Person[]> {
    return simulate(() => getDb().people.all().sort(byName));
  },

  get(id: string): Promise<Person> {
    return simulate(() => {
      const person = getDb().people.get(id);
      if (!person) throw new NotFoundError("Person", id);
      return person;
    });
  },

  updateProfile(
    id: string,
    input: Pick<Person, "name" | "title" | "timezone" | "depotId">,
  ): Promise<Person> {
    return simulate(
      () => {
        const db = getDb();
        if (!db.people.has(id)) throw new NotFoundError("Person", id);
        if (input.name.trim().length < 2) throw new ValidationError("Name is required");
        if (!db.depots.has(input.depotId)) throw new ValidationError("Choose a valid depot");
        return db.people.update(id, { ...input, name: input.name.trim() });
      },
      { kind: "mutation" },
    );
  },
};

/* ---------- Customers ---------- */

export interface CustomerListParams extends PageParams {
  search?: string;
  tiers?: CustomerTier[];
}

export function queryCustomers(
  all: readonly Customer[],
  params: CustomerListParams = {},
): Page<Customer> {
  const filtered = all
    .filter(
      (c) =>
        matchesSearch(params.search, c.name, c.contactEmail) &&
        (!params.tiers?.length || params.tiers.includes(c.tier)),
    )
    .sort(byName);
  return paginate(filtered, { pageSize: 50, ...params });
}

export const customersRepo = {
  all(): Promise<Customer[]> {
    return simulate(() => getDb().customers.all().sort(byName));
  },

  list(params: CustomerListParams = {}): Promise<Page<Customer>> {
    return simulate(() => queryCustomers(getDb().customers.all(), params));
  },

  get(id: string): Promise<Customer> {
    return simulate(() => {
      const customer = getDb().customers.get(id);
      if (!customer) throw new NotFoundError("Customer", id);
      return customer;
    });
  },
};

/* ---------- Vehicles ---------- */

export type VehicleSortKey = "plate" | "type" | "status" | "odometerKm";

export interface VehicleListParams extends PageParams {
  search?: string;
  depotId?: string;
  types?: VehicleType[];
  statuses?: VehicleStatus[];
  sort?: SortState<VehicleSortKey>;
}

export function queryVehicles(
  all: readonly Vehicle[],
  params: VehicleListParams = {},
): Page<Vehicle> {
  const filtered = all.filter(
    (v) =>
      matchesSearch(params.search, v.plate) &&
      (!params.depotId || v.depotId === params.depotId) &&
      (!params.types?.length || params.types.includes(v.type)) &&
      (!params.statuses?.length || params.statuses.includes(v.status)),
  );
  const sorted = sortBy(filtered, params.sort ?? { id: "plate", desc: false }, (v, key) => {
    switch (key as VehicleSortKey) {
      case "type":
        return v.type;
      case "status":
        return v.status;
      case "odometerKm":
        return v.odometerKm;
      case "plate":
      default:
        return v.plate;
    }
  });
  return paginate(sorted, { pageSize: 25, ...params });
}

export const vehiclesRepo = {
  all(): Promise<Vehicle[]> {
    return simulate(() =>
      getDb()
        .vehicles.all()
        .sort((a, b) => a.plate.localeCompare(b.plate)),
    );
  },

  list(params: VehicleListParams = {}): Promise<Page<Vehicle>> {
    return simulate(() => queryVehicles(getDb().vehicles.all(), params));
  },

  get(id: string): Promise<Vehicle> {
    return simulate(() => {
      const vehicle = getDb().vehicles.get(id);
      if (!vehicle) throw new NotFoundError("Vehicle", id);
      return vehicle;
    });
  },

  setStatus(id: string, status: VehicleStatus): Promise<Vehicle> {
    return simulate(
      () => {
        const db = getDb();
        const vehicle = db.vehicles.get(id);
        if (!vehicle) throw new NotFoundError("Vehicle", id);
        if (vehicle.status === "on_route" && status !== "on_route") {
          const today = format(new Date(), "yyyy-MM-dd");
          const active = db.routes.count(
            (r) => r.vehicleId === id && r.status === "dispatched" && r.date >= today,
          );
          if (active > 0) throw new ValidationError("Vehicle is on a dispatched route");
        }
        const next = db.vehicles.update(id, { status });
        recordAudit("update", "vehicle", id, `Set ${vehicle.plate} status to ${status}`);
        return next;
      },
      { kind: "mutation" },
    );
  },
};

/* ---------- Drivers ---------- */

export interface DriverListParams extends PageParams {
  search?: string;
  depotId?: string;
  statuses?: DriverStatus[];
}

export function queryDrivers(all: readonly Driver[], params: DriverListParams = {}): Page<Driver> {
  const filtered = all
    .filter(
      (d) =>
        matchesSearch(params.search, d.name, d.phone) &&
        (!params.depotId || d.depotId === params.depotId) &&
        (!params.statuses?.length || params.statuses.includes(d.status)),
    )
    .sort(byName);
  return paginate(filtered, { pageSize: 25, ...params });
}

export const driversRepo = {
  all(): Promise<Driver[]> {
    return simulate(() => getDb().drivers.all().sort(byName));
  },

  list(params: DriverListParams = {}): Promise<Page<Driver>> {
    return simulate(() => queryDrivers(getDb().drivers.all(), params));
  },

  get(id: string): Promise<Driver> {
    return simulate(() => {
      const driver = getDb().drivers.get(id);
      if (!driver) throw new NotFoundError("Driver", id);
      return driver;
    });
  },
};
