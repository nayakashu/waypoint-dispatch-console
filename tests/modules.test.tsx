import { screen, waitFor, within } from "@testing-library/react";
import { format } from "date-fns";
import { describe, expect, it } from "vitest";
import { getDb } from "@/data/instance";
import { PERSONA_IDS } from "@/data/seed";
import { networkStore } from "@/data/simulate";
import { findHeading, renderApp } from "./utils";

const today = () => format(new Date(), "yyyy-MM-dd");

describe("routes", () => {
  it("lists today's routes with a day summary", async () => {
    renderApp({ route: "/routes" });
    await findHeading("Routes");
    const table = await screen.findByRole("table", { name: "Routes" });
    const count = getDb().routes.count((r) => r.date === today());
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(count + 1));
    const summary = screen.getByRole("region", { name: "Day summary" });
    expect(within(summary).getByText("Unplanned shipments")).toBeInTheDocument();
  });

  it("moves between days through the URL", async () => {
    const { user, router } = renderApp({ route: "/routes" });
    await screen.findByRole("table", { name: "Routes" });
    await user.click(screen.getByRole("button", { name: "Next day" }));
    await waitFor(() => expect(router.state.location.search).toContain("date="));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => expect(router.state.location.search).not.toContain("date="));
  });

  it("shows stops, ETAs and a map on the detail page", async () => {
    const route = getDb().routes.find((r) => r.date === today())[0];
    if (!route) throw new Error("no route today");
    renderApp({ route: `/routes/${route.id}` });
    await findHeading(new RegExp(route.code));
    const table = screen.getByRole("table", { name: "Route stops" });
    expect(within(table).getAllByRole("row")).toHaveLength(route.stops.length + 1);
    expect(screen.getByRole("img", { name: `Map of route ${route.code}` })).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Weight utilization" })).toBeInTheDocument();
  });

  it("shows a not found state for an unknown route", async () => {
    renderApp({ route: "/routes/missing" });
    expect(await screen.findByText("Route not found")).toBeInTheDocument();
  });
});

describe("exceptions", () => {
  it("lists unresolved exceptions by default", async () => {
    renderApp({ route: "/exceptions" });
    const table = await screen.findByRole("table", { name: "Exceptions" });
    const unresolved = getDb().exceptions.count((e) => e.status !== "resolved");
    await waitFor(() =>
      expect(within(table).getAllByRole("row")).toHaveLength(Math.min(unresolved, 20) + 1),
    );
    expect(within(table).queryByText("Resolved")).not.toBeInTheDocument();
  });

  it("claims and resolves an exception from the side panel", async () => {
    const open = getDb().exceptions.find((e) => e.status === "open")[0];
    if (!open) throw new Error("no open exception");
    const { user } = renderApp({ route: `/exceptions?exception=${open.id}`, role: "dispatcher" });
    const panel = await screen.findByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Claim" }));
    await waitFor(() => expect(getDb().exceptions.get(open.id)?.status).toBe("investigating"));
    await user.click(await within(panel).findByRole("button", { name: "Resolve" }));
    expect(await within(panel).findByText("Describe the resolution")).toBeInTheDocument();
    await user.type(
      within(panel).getByRole("textbox", { name: "Resolution" }),
      "Rebooked for tomorrow",
    );
    await user.click(within(panel).getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(getDb().exceptions.get(open.id)?.status).toBe("resolved"));
  });

  it("surfaces a version conflict when someone else changed the record", async () => {
    const open = getDb().exceptions.find((e) => e.status === "open")[0];
    if (!open) throw new Error("no open exception");
    const { user } = renderApp({ route: `/exceptions?exception=${open.id}`, role: "dispatcher" });
    const panel = await screen.findByRole("dialog");
    getDb().exceptions.update(open.id, { version: open.version + 1 });
    await user.click(within(panel).getByRole("button", { name: "Claim" }));
    expect(await screen.findByText(/changed by someone else/)).toBeInTheDocument();
  });

  it("hides resolve actions from planners", async () => {
    const open = getDb().exceptions.find((e) => e.status === "open")[0];
    renderApp({ route: `/exceptions?exception=${open?.id}`, role: "planner" });
    const panel = await screen.findByRole("dialog");
    expect(within(panel).queryByRole("button", { name: "Claim" })).not.toBeInTheDocument();
  });
});

describe("fleet", () => {
  it("filters vehicles by type", async () => {
    const { user, router } = renderApp({ route: "/fleet" });
    const table = await screen.findByRole("table", { name: "Vehicles" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(26));
    await user.click(screen.getByRole("button", { name: "Filter by Type" }));
    await user.click(await screen.findByRole("checkbox", { name: "Tractor unit" }));
    await waitFor(() => expect(router.state.location.search).toContain("type=tractor"));
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(5));
  });

  it("shows specification, maintenance and telemetry on the detail page", async () => {
    const vehicle = getDb().vehicles.find((v) => v.status === "on_route")[0];
    if (!vehicle) throw new Error("no vehicle on route");
    renderApp({ route: `/fleet/${vehicle.id}` });
    await findHeading(new RegExp(vehicle.plate));
    expect(screen.getByRole("table", { name: "Maintenance log" })).toBeInTheDocument();
    expect(
      await screen.findByRole("img", { name: `Position of ${vehicle.plate}` }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Recent routes")).toBeInTheDocument();
  });

  it("lets an admin change vehicle status", async () => {
    const vehicle = getDb().vehicles.find((v) => v.status === "available")[0];
    if (!vehicle) throw new Error("no available vehicle");
    const { user } = renderApp({ route: `/fleet/${vehicle.id}` });
    await findHeading(new RegExp(vehicle.plate));
    await user.click(screen.getByRole("combobox", { name: "Vehicle status" }));
    await user.click(await screen.findByRole("option", { name: "Maintenance" }));
    await waitFor(() => expect(getDb().vehicles.get(vehicle.id)?.status).toBe("maintenance"));
  });
});

describe("drivers", () => {
  it("lists drivers and opens a profile", async () => {
    const driver = getDb().drivers.get("drv_0001");
    const { user } = renderApp({ route: "/drivers" });
    const table = await screen.findByRole("table", { name: "Drivers" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(26));
    await user.type(screen.getByRole("textbox", { name: "Search drivers" }), driver?.name ?? "");
    await user.click(await within(table).findByText(driver?.name ?? ""));
    await findHeading(new RegExp(driver?.name ?? ""));
    expect(screen.getByText("Break rule")).toBeInTheDocument();
  });
});

describe("depots", () => {
  it("shows the network map and opens a depot", async () => {
    const { user } = renderApp({ route: "/depots" });
    await findHeading("Depots");
    expect(screen.getByRole("img", { name: "Harbor Valley network" })).toBeInTheDocument();
    await user.click(await screen.findByRole("link", { name: /Millbrook/ }));
    await findHeading("Millbrook (MLB)");
    const summary = screen.getByRole("region", { name: "Depot summary" });
    expect(within(summary).getByText("Zones")).toBeInTheDocument();
  });
});

describe("rates", () => {
  it("lists rate cards and opens one", async () => {
    const card = getDb().rateCards.get("rc_0001");
    const { user } = renderApp({ route: "/rates" });
    const table = await screen.findByRole("table", { name: "Rate cards" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(17));
    await user.click(within(table).getByText(card?.name ?? ""));
    await findHeading(new RegExp(card?.name ?? ""));
    const rules = screen.getByRole("table", { name: "Rate rules" });
    expect(within(rules).getAllByRole("row")).toHaveLength((card?.rules.length ?? 0) + 1);
  });

  it("switches to the quotes tab", async () => {
    const { user, router } = renderApp({ route: "/rates" });
    await findHeading("Rates");
    await user.click(screen.getByRole("tab", { name: "Quotes" }));
    await waitFor(() => expect(router.state.location.search).toContain("tab=quotes"));
    const table = await screen.findByRole("table", { name: "Quotes" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(5));
  });
});

describe("audit log", () => {
  it("lists entries and filters by action", async () => {
    const { user, router } = renderApp({ route: "/audit" });
    const table = await screen.findByRole("table", { name: "Audit entries" });
    await waitFor(() => expect(within(table).getAllByRole("row").length).toBeGreaterThan(1));
    await user.click(screen.getByRole("combobox", { name: "Action" }));
    await user.click(await screen.findByRole("option", { name: "Create" }));
    await waitFor(() => expect(router.state.location.search).toContain("action=create"));
  });
});

describe("settings", () => {
  it("saves the profile", async () => {
    const { user } = renderApp({ route: "/settings" });
    await findHeading("Settings");
    const name = screen.getByRole("textbox", { name: /Full name/ });
    await user.clear(name);
    await user.type(name, "Jordan Admin");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(getDb().people.get(PERSONA_IDS.admin)?.name).toBe("Jordan Admin"));
  });

  it("validates organization settings", async () => {
    const { user } = renderApp({ route: "/settings?tab=organization" });
    await findHeading("Settings");
    const currency = await screen.findByRole("textbox", { name: /Currency/ });
    await user.clear(currency);
    await user.type(currency, "dollars");
    await user.click(screen.getByRole("button", { name: "Save organization" }));
    expect(await screen.findByText("Use a three letter code such as CAD")).toBeInTheDocument();
  });

  it("hides the organization tab from dispatchers", async () => {
    renderApp({ route: "/settings", role: "dispatcher" });
    await findHeading("Settings");
    expect(screen.queryByRole("tab", { name: "Organization" })).not.toBeInTheDocument();
  });

  it("injects failures from the developer panel", async () => {
    const { user } = renderApp({ route: "/settings?tab=developer" });
    await findHeading("Settings");
    await user.click(await screen.findByRole("button", { name: "Reset network" }));
    expect(networkStore.getState().mutationFailureRate).toBe(0);
  });
});
