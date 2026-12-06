import type {
  CustomerTier,
  DriverStatus,
  ExceptionReason,
  ExceptionSeverity,
  ExceptionStatus,
  Priority,
  RateCardStatus,
  RouteStatus,
  ShipmentStatus,
  ShippingMode,
  VehicleStatus,
  VehicleType,
} from "@/types/domain";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function formatPercent(value: number | null, digits = 1): string {
  if (value === null || Number.isNaN(value) || !Number.isFinite(value)) return "N/A";
  return `${(value * 100).toFixed(digits)}%`;
}

/** Format a minute count as "45m", "3h 10m" or "2d 4h". */
export function formatMinutes(minutes: number | null): string {
  if (minutes === null || Number.isNaN(minutes)) return "N/A";
  const m = Math.round(minutes);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem ? `${h}h ${rem}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const hr = h % 24;
  return hr ? `${d}d ${hr}h` : `${d}d`;
}

export function formatNumber(value: number, digits = 0): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatWeight(kg: number): string {
  return kg >= 1000 ? `${formatNumber(kg / 1000, 1)} t` : `${formatNumber(kg)} kg`;
}

export function formatVolume(m3: number): string {
  return `${formatNumber(m3, 1)} m³`;
}

export function formatKm(km: number): string {
  return `${formatNumber(km, 1)} km`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function titleCase(value: string): string {
  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = {
  created: "Created",
  planned: "Planned",
  in_transit: "In transit",
  delivered: "Delivered",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  standard: "Standard",
  express: "Express",
  critical: "Critical",
};

export const ROUTE_STATUS_LABEL: Record<RouteStatus, string> = {
  draft: "Draft",
  planned: "Planned",
  dispatched: "Dispatched",
  completed: "Completed",
};

export const VEHICLE_TYPE_LABEL: Record<VehicleType, string> = {
  van: "Van",
  box_truck: "Box truck",
  tractor: "Tractor unit",
};

export const VEHICLE_STATUS_LABEL: Record<VehicleStatus, string> = {
  available: "Available",
  on_route: "On route",
  maintenance: "Maintenance",
  out_of_service: "Out of service",
};

export const DRIVER_STATUS_LABEL: Record<DriverStatus, string> = {
  on_shift: "On shift",
  off_shift: "Off shift",
  on_leave: "On leave",
};

export const EXCEPTION_REASON_LABEL: Record<ExceptionReason, string> = {
  failed_delivery: "Failed delivery",
  damaged: "Damaged",
  late: "Late",
  address_issue: "Address issue",
  refused: "Refused",
};

export const EXCEPTION_SEVERITY_LABEL: Record<ExceptionSeverity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

export const EXCEPTION_STATUS_LABEL: Record<ExceptionStatus, string> = {
  open: "Open",
  investigating: "Investigating",
  resolved: "Resolved",
};

export const CUSTOMER_TIER_LABEL: Record<CustomerTier, string> = {
  standard: "Standard",
  priority: "Priority",
  enterprise: "Enterprise",
};

export const MODE_LABEL: Record<ShippingMode, string> = {
  parcel: "Parcel",
  ltl: "LTL",
  ftl: "FTL",
};

export const RATE_CARD_STATUS_LABEL: Record<RateCardStatus, string> = {
  draft: "Draft",
  active: "Active",
  expired: "Expired",
};
