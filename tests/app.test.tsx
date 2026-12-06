import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useDepotScope } from "@/stores/depot";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { findHeading, renderApp } from "./utils";

describe("routing and auth", () => {
  it("redirects anonymous users to the login page", async () => {
    const { router } = renderApp({ route: "/shipments", role: null });
    await findHeading("Sign in to Waypoint");
    expect(router.state.location.pathname).toBe("/login");
  });

  it("signs in with a persona and returns to the requested page", async () => {
    const { user, router } = renderApp({ route: "/fleet", role: null });
    await findHeading("Sign in to Waypoint");
    const buttons = screen.getAllByRole("button", { name: /Continue as/ });
    await user.click(buttons[2] as HTMLElement);
    await findHeading("Fleet");
    expect(router.state.location.pathname).toBe("/fleet");
    expect(useSession.getState().user?.role).toBe("planner");
  });

  it("hides navigation the role cannot use", async () => {
    renderApp({ route: "/", role: "viewer" });
    await findHeading(/Welcome back/);
    const nav = screen.getByRole("navigation", { name: "" });
    expect(within(nav).getByRole("link", { name: "Shipments" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Audit log" })).not.toBeInTheDocument();
  });

  it("blocks direct access to pages without permission", async () => {
    renderApp({ route: "/audit", role: "dispatcher" });
    expect(await screen.findByText("You do not have access to this page")).toBeInTheDocument();
  });

  it("shows a not found page for unknown routes", async () => {
    renderApp({ route: "/does-not-exist" });
    expect(await screen.findByText("Page not found")).toBeInTheDocument();
  });

  it("signs out from the account menu", async () => {
    const { user, router } = renderApp({ route: "/" });
    await findHeading(/Welcome back/);
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: /Sign out/ }));
    await findHeading("Sign in to Waypoint");
    expect(router.state.location.pathname).toBe("/login");
  });

  it("collapses the sidebar", async () => {
    const { user } = renderApp({ route: "/" });
    await findHeading(/Welcome back/);
    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(useUi.getState().sidebarCollapsed).toBe(true);
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
  });

  it("scopes the console to a depot from the top bar", async () => {
    const { user } = renderApp({ route: "/" });
    await findHeading(/Welcome back/);
    await user.click(screen.getByRole("combobox", { name: "Depot scope" }));
    await user.click(await screen.findByRole("option", { name: /Ridgeway/ }));
    expect(useDepotScope.getState().depotId).toBe("dep_0003");
    expect(await screen.findByText("Delivery performance for Ridgeway.")).toBeInTheDocument();
  });
});

describe("command palette", () => {
  it("opens with the keyboard shortcut and navigates", async () => {
    const { user, router } = renderApp({ route: "/" });
    await findHeading(/Welcome back/);
    await user.keyboard("{Control>}k{/Control}");
    const input = await screen.findByPlaceholderText("Type a command or search");
    await user.type(input, "Exceptions");
    await user.keyboard("{Enter}");
    await findHeading("Exceptions");
    expect(router.state.location.pathname).toBe("/exceptions");
    await waitFor(() => expect(useUi.getState().commandOpen).toBe(false));
  });
});

describe("dashboard", () => {
  it("renders KPI tiles from seeded data", async () => {
    renderApp({ route: "/" });
    await findHeading(/Welcome back/);
    const metrics = await screen.findByRole("region", { name: "Key metrics" });
    expect(within(metrics).getByText("On time delivery")).toBeInTheDocument();
    expect(within(metrics).getByText("Fleet utilization")).toBeInTheDocument();
    expect(screen.getByText("Busiest zones")).toBeInTheDocument();
  });

  it("changes the date range through the URL", async () => {
    const { user, router } = renderApp({ route: "/" });
    await findHeading(/Welcome back/);
    await screen.findByRole("region", { name: "Key metrics" });
    await user.click(screen.getByRole("combobox", { name: "Date range" }));
    await user.click(await screen.findByRole("option", { name: "Last 30 days" }));
    await waitFor(() => expect(router.state.location.search).toContain("range=30d"));
  });
});
