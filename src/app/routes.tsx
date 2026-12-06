import { Outlet, type RouteObject } from "react-router";
import { Spinner } from "@/components/ui/display";
import type { Permission } from "@/lib/permissions";
import { RequireAuth, RequirePermission } from "./guards";
import { AppLayout } from "./layout/AppLayout";
import { NotFoundPage, RouteError } from "./RouteError";

type LazyPage = () => Promise<{ Component: React.ComponentType }>;

/** A permission gated section with an index page and optional child pages. */
function section(
  path: string,
  permission: Permission,
  index: LazyPage,
  children: Array<{ path: string; lazy: LazyPage }> = [],
): RouteObject {
  return {
    path,
    element: <RequirePermission permission={permission} />,
    children: [{ index: true, lazy: index }, ...children],
  };
}

/**
 * Route table. Pages are lazy loaded so each feature ships in its own chunk.
 * Exported separately from the browser router so tests can mount it in a
 * memory router.
 */
export const routes: RouteObject[] = [
  {
    element: <Outlet />,
    hydrateFallbackElement: (
      <div className="flex h-full items-center justify-center">
        <Spinner label="Loading Waypoint" />
      </div>
    ),
    children: [
      {
        path: "/login",
        lazy: () => import("@/features/auth/LoginPage").then((m) => ({ Component: m.LoginPage })),
        errorElement: <RouteError />,
      },
      {
        element: <RequireAuth />,
        errorElement: <RouteError />,
        children: [
          {
            element: <AppLayout />,
            children: [
              {
                index: true,
                lazy: () =>
                  import("@/features/dashboard/DashboardPage").then((m) => ({
                    Component: m.DashboardPage,
                  })),
              },
              section(
                "shipments",
                "shipment:read",
                () =>
                  import("@/features/shipments/pages/ShipmentsListPage").then((m) => ({
                    Component: m.ShipmentsListPage,
                  })),
                [
                  {
                    path: ":shipmentId",
                    lazy: () =>
                      import("@/features/shipments/pages/ShipmentDetailPage").then((m) => ({
                        Component: m.ShipmentDetailPage,
                      })),
                  },
                ],
              ),
              section(
                "routes",
                "route:read",
                () =>
                  import("@/features/routes/RoutesListPage").then((m) => ({
                    Component: m.RoutesListPage,
                  })),
                [
                  {
                    path: ":routeId",
                    lazy: () =>
                      import("@/features/routes/RouteDetailPage").then((m) => ({
                        Component: m.RouteDetailPage,
                      })),
                  },
                ],
              ),
              section("exceptions", "exception:read", () =>
                import("@/features/exceptions/ExceptionsPage").then((m) => ({
                  Component: m.ExceptionsPage,
                })),
              ),
              section(
                "fleet",
                "fleet:read",
                () =>
                  import("@/features/fleet/VehiclesListPage").then((m) => ({
                    Component: m.VehiclesListPage,
                  })),
                [
                  {
                    path: ":vehicleId",
                    lazy: () =>
                      import("@/features/fleet/VehicleDetailPage").then((m) => ({
                        Component: m.VehicleDetailPage,
                      })),
                  },
                ],
              ),
              section(
                "drivers",
                "driver:read",
                () =>
                  import("@/features/drivers/DriversPages").then((m) => ({
                    Component: m.DriversListPage,
                  })),
                [
                  {
                    path: ":driverId",
                    lazy: () =>
                      import("@/features/drivers/DriversPages").then((m) => ({
                        Component: m.DriverDetailPage,
                      })),
                  },
                ],
              ),
              section(
                "depots",
                "depot:read",
                () =>
                  import("@/features/depots/DepotsPages").then((m) => ({
                    Component: m.DepotsListPage,
                  })),
                [
                  {
                    path: ":depotId",
                    lazy: () =>
                      import("@/features/depots/DepotsPages").then((m) => ({
                        Component: m.DepotDetailPage,
                      })),
                  },
                ],
              ),
              section(
                "rates",
                "rate:read",
                () =>
                  import("@/features/rates/RatesPage").then((m) => ({
                    Component: m.RatesPage,
                  })),
                [
                  {
                    path: "cards/:rateCardId",
                    lazy: () =>
                      import("@/features/rates/RateCardDetailPage").then((m) => ({
                        Component: m.RateCardDetailPage,
                      })),
                  },
                ],
              ),
              section("audit", "audit:read", () =>
                import("@/features/audit/AuditLogPage").then((m) => ({
                  Component: m.AuditLogPage,
                })),
              ),
              {
                path: "settings",
                lazy: () =>
                  import("@/features/settings/SettingsPage").then((m) => ({
                    Component: m.SettingsPage,
                  })),
              },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];
