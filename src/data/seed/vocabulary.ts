/** Word lists used by the deterministic seed. Every name is fictional. */

export const FIRST_NAMES = [
  "Ava",
  "Liam",
  "Maya",
  "Noah",
  "Priya",
  "Ethan",
  "Sofia",
  "Lucas",
  "Amara",
  "Mateo",
  "Hana",
  "Owen",
  "Zara",
  "Leo",
  "Nina",
  "Kai",
  "Elena",
  "Ravi",
  "Chloe",
  "Omar",
  "Isla",
  "Diego",
  "Mei",
  "Jonah",
  "Lena",
  "Arjun",
  "Grace",
  "Felix",
  "Aisha",
  "Theo",
] as const;

export const LAST_NAMES = [
  "Patel",
  "Nguyen",
  "Okafor",
  "Larsen",
  "Moreau",
  "Silva",
  "Kowalski",
  "Tanaka",
  "Haddad",
  "Brennan",
  "Fischer",
  "Rossi",
  "Mehta",
  "Lindqvist",
  "Osei",
  "Ramirez",
  "Chen",
  "Novak",
  "Dubois",
  "Sato",
  "Abbott",
  "Iyer",
  "Walsh",
  "Kim",
] as const;

export const STAFF_TITLES = [
  "Dispatcher",
  "Senior Dispatcher",
  "Route Planner",
  "Operations Analyst",
  "Customer Operations Lead",
  "Fleet Coordinator",
] as const;

export const AVATAR_COLORS = [
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#ea580c",
  "#16a34a",
  "#0891b2",
  "#ca8a04",
  "#4f46e5",
] as const;

export const ZONE_COLORS = [
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#f97316",
  "#10b981",
  "#06b6d4",
  "#eab308",
  "#6366f1",
] as const;

export interface DepotDef {
  code: string;
  name: string;
  address: string;
  /** Lower left corner of the depot's 2 by 2 zone grid and zone size. */
  origin: { x: number; y: number };
  zoneSize: { w: number; h: number };
  docks: number;
  cutoffTime: string;
}

export const DEPOT_DEFS: DepotDef[] = [
  {
    code: "HVN",
    name: "Harbor North",
    address: "12 Quay Road, Harbor North",
    origin: { x: 8, y: 44 },
    zoneSize: { w: 24, h: 16 },
    docks: 14,
    cutoffTime: "16:00",
  },
  {
    code: "HVS",
    name: "Harbor South",
    address: "480 Ferry Lane, Harbor South",
    origin: { x: 8, y: 6 },
    zoneSize: { w: 24, h: 16 },
    docks: 10,
    cutoffTime: "15:30",
  },
  {
    code: "RDG",
    name: "Ridgeway",
    address: "9 Summit Park, Ridgeway",
    origin: { x: 64, y: 44 },
    zoneSize: { w: 24, h: 16 },
    docks: 8,
    cutoffTime: "16:30",
  },
  {
    code: "MLB",
    name: "Millbrook",
    address: "220 Canal Street, Millbrook",
    origin: { x: 64, y: 6 },
    zoneSize: { w: 24, h: 16 },
    docks: 12,
    cutoffTime: "17:00",
  },
];

export const ZONE_SUFFIXES = ["West", "East", "Lower", "Upper"] as const;

export const CUSTOMER_NAMES = [
  "Northwind Grocers",
  "Lumen Pharmacy",
  "Copperleaf Furniture",
  "Bluefin Seafood",
  "Atlas Hardware",
  "Juniper Books",
  "Orchard Fresh",
  "Pinecrest Medical",
  "Tidewater Electronics",
  "Granite Office Supply",
  "Saffron Kitchens",
  "Harbor Light Brewing",
  "Meridian Apparel",
  "Silverline Auto Parts",
  "Cobalt Labs",
  "Willow Home Goods",
  "Summit Outdoor",
  "Beacon Pet Supply",
  "Fernwood Garden Centre",
  "Keystone Printing",
  "Driftwood Cafe Group",
  "Ironclad Tools",
  "Larkspur Florists",
  "Quarry Stone Works",
  "Redwood Toys",
  "Starling Cosmetics",
  "Tamarack Wine Cellars",
  "Upland Dairy",
  "Vantage Sports",
  "Wavecrest Marine",
] as const;

export const STREET_NAMES = [
  "Harbour",
  "Maple",
  "Lakeshore",
  "Station",
  "Mill",
  "Church",
  "Victoria",
  "Bay",
  "Orchard",
  "King",
  "Queen",
  "Elm",
  "Wharf",
  "Market",
  "Bridge",
  "Hill",
] as const;

export const STREET_TYPES = ["Street", "Road", "Avenue", "Lane", "Drive", "Way"] as const;

export const PARCEL_DESCRIPTIONS = [
  "Chilled produce",
  "Dry goods carton",
  "Pharmacy tote",
  "Flat pack furniture",
  "Electronics box",
  "Mixed pallet",
  "Spare parts crate",
  "Beverage cases",
  "Office supplies",
  "Garden equipment",
] as const;

export const EXCEPTION_DESCRIPTIONS = {
  failed_delivery: "Nobody available to receive the delivery.",
  damaged: "Outer packaging crushed on arrival.",
  late: "Arrived after the delivery window closed.",
  address_issue: "Unit number missing from the address.",
  refused: "Consignee refused the delivery.",
} as const;

export const SHIPMENT_NOTES = [
  "Call the consignee 15 minutes before arrival.",
  "Use the rear loading bay.",
  "Fragile, keep upright.",
  "Requires a signature from a manager.",
  "",
  "",
  "",
] as const;
