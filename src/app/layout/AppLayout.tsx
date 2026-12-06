import { ChevronsLeft, ChevronsRight, LogOut, Monitor, Moon, Search, Sun } from "lucide-react";
import { Suspense } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { Button, IconButton } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useDepots } from "@/data/hooks";
import { useDepotScope } from "@/stores/depot";
import { Avatar, Badge, Spinner } from "@/components/ui/display";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/overlays";
import { useHotkey } from "@/hooks";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { useSession } from "@/stores/session";
import { useUi, type ThemePreference } from "@/stores/ui";
import { NAV_ITEMS } from "../navigation";
import { CommandPalette } from "./CommandPalette";

export function AppLayout() {
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const setCommandOpen = useUi((s) => s.setCommandOpen);
  useHotkey("k", () => setCommandOpen(true), { meta: true });

  return (
    <div className="flex h-full">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" className="flex-1 overflow-y-auto px-6 py-6" tabIndex={-1}>
          <div className="mx-auto max-w-7xl">
            <Suspense fallback={<Spinner label="Loading page" />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}

function Sidebar({ collapsed }: { collapsed: boolean }) {
  const role = useSession((s) => s.user?.role);
  const toggle = useUi((s) => s.toggleSidebar);
  const items = NAV_ITEMS.filter((item) => !item.permission || can(role, item.permission));
  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col border-r bg-surface transition-[width]",
        collapsed ? "w-16" : "w-60",
      )}
      aria-label="Primary"
    >
      <div className="flex h-14 items-center gap-2 border-b px-4">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
          W
        </span>
        {!collapsed ? <span className="font-semibold">Waypoint</span> : null}
      </div>
      <nav className="flex-1 overflow-y-auto p-2">
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => {
            const link = (
              <NavLink
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                    isActive &&
                      "bg-primary/10 font-medium text-primary hover:bg-primary/10 hover:text-primary",
                    collapsed && "justify-center px-0",
                  )
                }
              >
                <item.icon className="size-4 shrink-0" aria-hidden />
                {collapsed ? <span className="sr-only">{item.label}</span> : item.label}
              </NavLink>
            );
            return (
              <li key={item.to}>
                {collapsed ? <Tooltip content={item.label}>{link}</Tooltip> : link}
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t p-2">
        <IconButton
          label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          icon={collapsed ? <ChevronsRight /> : <ChevronsLeft />}
          onClick={toggle}
          className="w-full"
        />
      </div>
    </aside>
  );
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function Topbar() {
  const user = useSession((s) => s.user);
  const logout = useSession((s) => s.logout);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const setCommandOpen = useUi((s) => s.setCommandOpen);
  const navigate = useNavigate();
  const ThemeIcon = THEME_OPTIONS.find((t) => t.value === theme)?.icon ?? Monitor;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b bg-surface px-6">
      <Button
        variant="secondary"
        size="sm"
        className="w-72 justify-start text-muted-foreground"
        onClick={() => setCommandOpen(true)}
      >
        <Search />
        Search or jump to
        <kbd className="ml-auto rounded border px-1.5 text-[10px]">Ctrl K</kbd>
      </Button>
      <div className="flex items-center gap-2">
        <DepotSwitcher />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label="Theme" icon={<ThemeIcon />} />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Theme</DropdownMenuLabel>
            {THEME_OPTIONS.map((option) => (
              <DropdownMenuItem key={option.value} onSelect={() => setTheme(option.value)}>
                <option.icon />
                {option.label}
                {theme === option.value ? (
                  <span className="ml-auto text-xs text-primary">Active</span>
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-surface-muted"
                aria-label="Account menu"
              >
                <Avatar name={user.name} color={user.avatarColor} size="sm" />
                <span className="hidden text-sm sm:inline">{user.name}</span>
                <Badge>{ROLE_LABEL[user.role]}</Badge>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => navigate("/settings")}>
                Profile and settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  logout();
                  navigate("/login");
                }}
              >
                <LogOut />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </header>
  );
}

const ALL_DEPOTS = "all";

/** Scopes list pages and the dashboard to one depot or the whole network. */
function DepotSwitcher() {
  const depots = useDepots();
  const depotId = useDepotScope((s) => s.depotId);
  const setDepot = useDepotScope((s) => s.setDepot);
  return (
    <div className="w-48">
      <Select
        aria-label="Depot scope"
        value={depotId ?? ALL_DEPOTS}
        onValueChange={(v) => setDepot(v === ALL_DEPOTS ? null : v)}
        options={[
          { value: ALL_DEPOTS, label: "All depots" },
          ...(depots.data ?? []).map((d) => ({ value: d.id, label: `${d.name} (${d.code})` })),
        ]}
      />
    </div>
  );
}
