import {
  AlertOctagon,
  Building2,
  IdCard,
  LayoutDashboard,
  Package,
  Receipt,
  Route,
  ScrollText,
  Settings,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  permission?: Permission;
  keywords?: string[];
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard, keywords: ["home", "overview", "kpi"] },
  {
    label: "Shipments",
    to: "/shipments",
    icon: Package,
    permission: "shipment:read",
    keywords: ["orders", "deliveries", "parcels"],
  },
  {
    label: "Routes",
    to: "/routes",
    icon: Route,
    permission: "route:read",
    keywords: ["planning", "stops", "dispatch"],
  },
  {
    label: "Exceptions",
    to: "/exceptions",
    icon: AlertOctagon,
    permission: "exception:read",
    keywords: ["failed", "damaged", "late", "issues"],
  },
  {
    label: "Fleet",
    to: "/fleet",
    icon: Truck,
    permission: "fleet:read",
    keywords: ["vehicles", "trucks", "vans"],
  },
  {
    label: "Drivers",
    to: "/drivers",
    icon: IdCard,
    permission: "driver:read",
    keywords: ["people", "shifts"],
  },
  {
    label: "Depots",
    to: "/depots",
    icon: Building2,
    permission: "depot:read",
    keywords: ["zones", "network", "map"],
  },
  {
    label: "Rates",
    to: "/rates",
    icon: Receipt,
    permission: "rate:read",
    keywords: ["pricing", "rate cards", "customers", "quotes"],
  },
  {
    label: "Audit log",
    to: "/audit",
    icon: ScrollText,
    permission: "audit:read",
    keywords: ["history"],
  },
  { label: "Settings", to: "/settings", icon: Settings, keywords: ["profile", "preferences"] },
];
