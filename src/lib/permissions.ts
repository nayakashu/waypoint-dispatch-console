import type { Role } from "@/types/domain";

export const PERMISSIONS = [
  "shipment:read",
  "shipment:write",
  "shipment:transition",
  "route:read",
  "route:plan",
  "fleet:read",
  "fleet:write",
  "driver:read",
  "depot:read",
  "exception:read",
  "exception:resolve",
  "rate:read",
  "rate:write",
  "quote:approve",
  "manifest:edit",
  "settings:org",
  "audit:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const READ_ONLY: Permission[] = [
  "shipment:read",
  "route:read",
  "fleet:read",
  "driver:read",
  "depot:read",
  "exception:read",
  "rate:read",
];

const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  viewer: new Set(READ_ONLY),
  dispatcher: new Set<Permission>([
    ...READ_ONLY,
    "shipment:write",
    "shipment:transition",
    "exception:resolve",
    "manifest:edit",
  ]),
  planner: new Set<Permission>([
    ...READ_ONLY,
    "shipment:write",
    "route:plan",
    "rate:write",
    "audit:read",
  ]),
  admin: new Set<Permission>(PERMISSIONS),
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return Array.from(ROLE_PERMISSIONS[role]);
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  dispatcher: "Dispatcher",
  planner: "Planner",
  viewer: "Viewer",
};
