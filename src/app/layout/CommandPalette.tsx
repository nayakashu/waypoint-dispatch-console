import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { Building2, Package, Plus, Truck } from "lucide-react";
import { useNavigate } from "react-router";
import { useDepots, useVehicleOptions } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { shipmentsRepo } from "@/data/repositories/shipments";
import { can } from "@/lib/permissions";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { NAV_ITEMS } from "../navigation";

const itemClass =
  "flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm data-[selected=true]:bg-surface-muted [&_svg]:size-4";
const groupClass =
  "text-xs text-muted-foreground [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5";

const ACTIVE_PARAMS = {
  activeOnly: true,
  pageSize: 8,
  sort: { id: "priority", desc: false },
} as const;

export function CommandPalette() {
  const open = useUi((s) => s.commandOpen);
  const setOpen = useUi((s) => s.setCommandOpen);
  const role = useSession((s) => s.user?.role);
  const navigate = useNavigate();
  const depots = useDepots();
  const vehicles = useVehicleOptions();
  const active = useQuery({
    queryKey: queryKeys.shipments.list(ACTIVE_PARAMS),
    queryFn: () => shipmentsRepo.list(ACTIVE_PARAMS),
    enabled: open && can(role, "shipment:read"),
  });

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[15vh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border bg-surface shadow-2xl"
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <Command label="Command palette">
            <Command.Input
              autoFocus
              placeholder="Type a command or search"
              className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none"
            />
            <Command.List className="max-h-96 overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">
                No results found.
              </Command.Empty>
              <Command.Group heading="Navigate" className={groupClass}>
                {NAV_ITEMS.filter((item) => !item.permission || can(role, item.permission)).map(
                  (item) => (
                    <Command.Item
                      key={item.to}
                      value={`${item.label} ${item.keywords?.join(" ") ?? ""}`}
                      onSelect={() => go(item.to)}
                      className={itemClass}
                    >
                      <item.icon />
                      {item.label}
                    </Command.Item>
                  ),
                )}
              </Command.Group>
              {can(role, "shipment:write") ? (
                <Command.Group heading="Actions" className={groupClass}>
                  <Command.Item
                    value="create new shipment"
                    onSelect={() => go("/shipments?new=1")}
                    className={itemClass}
                  >
                    <Plus />
                    New shipment
                  </Command.Item>
                </Command.Group>
              ) : null}
              {active.data?.items.length ? (
                <Command.Group heading="Active shipments" className={groupClass}>
                  {active.data.items.map((shipment) => (
                    <Command.Item
                      key={shipment.id}
                      value={`shipment ${shipment.reference} ${shipment.destination.address}`}
                      onSelect={() => go(`/shipments/${shipment.id}`)}
                      className={itemClass}
                    >
                      <Package />
                      <span className="font-mono text-xs">{shipment.reference}</span>
                      <span className="truncate text-muted-foreground">
                        {shipment.destination.address}
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
              {depots.data?.length ? (
                <Command.Group heading="Depots" className={groupClass}>
                  {depots.data.map((depot) => (
                    <Command.Item
                      key={depot.id}
                      value={`depot ${depot.name} ${depot.code}`}
                      onSelect={() => go(`/depots/${depot.id}`)}
                      className={itemClass}
                    >
                      <Building2 />
                      {depot.name}
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
              {vehicles.data?.length ? (
                <Command.Group heading="Vehicles" className={groupClass}>
                  {vehicles.data.map((vehicle) => (
                    <Command.Item
                      key={vehicle.id}
                      value={`vehicle ${vehicle.plate}`}
                      onSelect={() => go(`/fleet/${vehicle.id}`)}
                      className={itemClass}
                    >
                      <Truck />
                      {vehicle.plate}
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
