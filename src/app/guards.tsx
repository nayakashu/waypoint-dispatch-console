import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { EmptyState } from "@/components/ui/display";
import { can, type Permission } from "@/lib/permissions";
import { useSession } from "@/stores/session";

/** Redirect to /login when nobody is signed in. */
export function RequireAuth() {
  const user = useSession((s) => s.user);
  const location = useLocation();
  if (!user) {
    return (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }
  return <Outlet />;
}

/** Route level permission gate. */
export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children?: ReactNode;
}) {
  const role = useSession((s) => s.user?.role);
  if (!can(role, permission)) {
    return (
      <EmptyState
        icon={<ShieldAlert />}
        title="You do not have access to this page"
        description="Ask an administrator for the required permission."
      />
    );
  }
  return children ? <>{children}</> : <Outlet />;
}

/** Render children only when the current user has the permission. */
export function Can({
  permission,
  children,
  fallback = null,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const role = useSession((s) => s.user?.role);
  return <>{can(role, permission) ? children : fallback}</>;
}
