import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getDb } from "@/data/instance";
import { networkStore } from "@/data/simulate";
import type { Shipment } from "@/types/domain";
import { findHeading, renderApp } from "./utils";

function plannedShipment(): Shipment {
  const shipment = getDb()
    .shipments.all()
    .find((s) => s.status === "planned" && s.routeId);
  if (!shipment) throw new Error("no planned shipment");
  return shipment;
}

describe("shipments list", () => {
  it("lists shipments with pagination", async () => {
    renderApp({ route: "/shipments" });
    await findHeading("Shipments");
    const table = await screen.findByRole("table", { name: "Shipments" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(21));
    expect(screen.getByText(/Page 1 of 60/)).toBeInTheDocument();
  });

  it("reads filters from the URL", async () => {
    renderApp({ route: "/shipments?priority=critical" });
    const table = await screen.findByRole("table", { name: "Shipments" });
    await waitFor(() => expect(within(table).getAllByRole("row").length).toBeGreaterThan(1));
    const count = getDb().shipments.count((s) => s.priority === "critical");
    expect(within(table).getAllByText("Critical")).toHaveLength(Math.min(count, 20));
  });

  it("searches by reference with debounce", async () => {
    const target = getDb().shipments.get("shp_100150") as Shipment;
    const { user, router } = renderApp({ route: "/shipments" });
    await screen.findByRole("table", { name: "Shipments" });
    await user.type(screen.getByRole("textbox", { name: "Search shipments" }), target.reference);
    await waitFor(() => expect(router.state.location.search).toContain(`q=${target.reference}`));
    expect(await screen.findByText(target.destination.address)).toBeInTheDocument();
  });

  it("sorts by a column header", async () => {
    const { user, router } = renderApp({ route: "/shipments" });
    await screen.findByRole("table", { name: "Shipments" });
    await user.click(
      within(screen.getByRole("columnheader", { name: /Priority/ })).getByRole("button"),
    );
    await waitFor(() => expect(router.state.location.search).toContain("sort=priority"));
  });

  it("respects the depot scope", async () => {
    const { useDepotScope } = await import("@/stores/depot");
    useDepotScope.setState({ depotId: "dep_0002" });
    renderApp({ route: "/shipments" });
    expect(await screen.findByText("Shipments for Harbor South.")).toBeInTheDocument();
    const count = getDb().shipments.count((s) => s.depotId === "dep_0002");
    expect(await screen.findByText(new RegExp(`of ${count}$`))).toBeInTheDocument();
  });

  it("validates and creates a new shipment", async () => {
    const { user, router } = renderApp({ route: "/shipments", role: "dispatcher" });
    await findHeading("Shipments");
    await user.click(screen.getByRole("button", { name: "New shipment" }));
    const dialog = await screen.findByRole("dialog", { name: "New shipment" });
    await user.click(within(dialog).getByRole("button", { name: "Create shipment" }));
    expect(await within(dialog).findByText("Choose a customer")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose a depot")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("combobox", { name: /Customer/ }));
    await user.click(await screen.findByRole("option", { name: "Atlas Hardware" }));
    await user.click(within(dialog).getByRole("combobox", { name: /Depot/ }));
    await user.click(await screen.findByRole("option", { name: "Millbrook" }));
    await user.click(within(dialog).getByRole("combobox", { name: /Delivery zone/ }));
    await user.click(await screen.findByRole("option", { name: /Millbrook Upper/ }));
    await user.type(within(dialog).getByRole("textbox", { name: /Contact name/ }), "Dock 4");
    await user.type(within(dialog).getByRole("textbox", { name: /Address/ }), "88 Canal Street");
    await user.click(within(dialog).getByRole("button", { name: "Add parcel" }));
    expect(
      within(dialog).getByRole("textbox", { name: "Parcel 2 description" }),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Create shipment" }));

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/shipments\/shp_/));
    expect(await findHeading(/WP-101201/)).toBeInTheDocument();
    expect(getDb().shipments.get("shp_101201")?.parcels).toHaveLength(2);
  });

  it("hides the create button for viewers", async () => {
    renderApp({ route: "/shipments", role: "viewer" });
    await findHeading("Shipments");
    expect(screen.queryByRole("button", { name: "New shipment" })).not.toBeInTheDocument();
  });
});

describe("shipment detail", () => {
  it("moves a planned shipment to in transit and records it", async () => {
    const shipment = plannedShipment();
    const { user } = renderApp({ route: `/shipments/${shipment.id}`, role: "dispatcher" });
    await findHeading(new RegExp(shipment.reference));
    await user.click(screen.getByRole("button", { name: "In transit" }));
    expect(await screen.findByText("Status changed to in transit.")).toBeInTheDocument();
    expect(getDb().shipments.get(shipment.id)?.status).toBe("in_transit");
  });

  it("requires a signature to mark a shipment delivered", async () => {
    const shipment = getDb().shipments.find((s) => s.status === "in_transit")[0] as Shipment;
    const { user } = renderApp({ route: `/shipments/${shipment.id}`, role: "dispatcher" });
    await findHeading(new RegExp(shipment.reference));
    await user.click(screen.getByRole("button", { name: "Delivered" }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm delivery" });
    const input = within(dialog).getByRole("textbox", { name: /Signed by/ });
    await user.clear(input);
    await user.click(within(dialog).getByRole("button", { name: "Mark delivered" }));
    expect(
      await within(dialog).findByText("Enter the name of the person who signed"),
    ).toBeInTheDocument();
    await user.type(input, "Maya Chen");
    await user.click(within(dialog).getByRole("button", { name: "Mark delivered" }));
    await waitFor(() =>
      expect(getDb().shipments.get(shipment.id)?.proofOfDelivery?.signedBy).toBe("Maya Chen"),
    );
  });

  it("rolls back an optimistic transition when the save fails", async () => {
    const shipment = plannedShipment();
    const { user } = renderApp({ route: `/shipments/${shipment.id}`, role: "dispatcher" });
    await findHeading(new RegExp(shipment.reference));
    networkStore.setState({ mutationFailureRate: 1 });
    await user.click(screen.getByRole("button", { name: "In transit" }));
    expect(await screen.findByText(/temporarily unavailable/)).toBeInTheDocument();
    expect(getDb().shipments.get(shipment.id)?.status).toBe("planned");
    expect(screen.getAllByText("Planned").length).toBeGreaterThan(0);
  });

  it("adds a note", async () => {
    const shipment = plannedShipment();
    const { user } = renderApp({ route: `/shipments/${shipment.id}`, role: "dispatcher" });
    await findHeading(new RegExp(shipment.reference));
    await user.click(screen.getByRole("button", { name: "Post note" }));
    expect(await screen.findByText("Write a note first")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Add a note" }), "Gate code 4411");
    await user.click(screen.getByRole("button", { name: "Post note" }));
    expect(await screen.findByText("Gate code 4411")).toBeInTheDocument();
  });

  it("edits a planned shipment", async () => {
    const shipment = plannedShipment();
    const { user } = renderApp({ route: `/shipments/${shipment.id}`, role: "dispatcher" });
    await findHeading(new RegExp(shipment.reference));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: `Edit ${shipment.reference}` });
    const notes = within(dialog).getByRole("textbox", { name: /Delivery notes/ });
    await user.clear(notes);
    await user.type(notes, "Leave with security");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(getDb().shipments.get(shipment.id)?.notes).toBe("Leave with security"),
    );
  });

  it("shows a not found state", async () => {
    renderApp({ route: "/shipments/missing" });
    expect(await screen.findByText("Shipment not found")).toBeInTheDocument();
  });

  it("hides status actions from viewers", async () => {
    const shipment = plannedShipment();
    renderApp({ route: `/shipments/${shipment.id}`, role: "viewer" });
    await findHeading(new RegExp(shipment.reference));
    expect(screen.queryByText("Move to")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });
});
