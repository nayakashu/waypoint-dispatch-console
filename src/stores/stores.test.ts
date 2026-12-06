import { describe, expect, it } from "vitest";
import { getActorId } from "@/data/instance";
import { PERSONA_IDS } from "@/data/seed";
import { useDepotScope } from "./depot";
import { useSession } from "./session";
import { resolveTheme, useUi } from "./ui";

describe("session store", () => {
  it("logs in, sets the audit actor and checks permissions", () => {
    const person = useSession.getState().login(PERSONA_IDS.viewer);
    expect(person.role).toBe("viewer");
    expect(getActorId()).toBe(PERSONA_IDS.viewer);
    expect(useSession.getState().can("shipment:read")).toBe(true);
    expect(useSession.getState().can("shipment:write")).toBe(false);
  });

  it("throws for unknown people and clears state on logout", () => {
    expect(() => useSession.getState().login("nobody")).toThrow(/Unknown person/);
    useSession.getState().login(PERSONA_IDS.admin);
    useSession.getState().logout();
    expect(useSession.getState().user).toBeNull();
    expect(getActorId()).toBe("system");
  });

  it("refreshes the user from the database", () => {
    useSession.setState({ user: null, userId: PERSONA_IDS.planner });
    useSession.getState().refreshUser();
    expect(useSession.getState().user?.id).toBe(PERSONA_IDS.planner);
  });

  it("persists only the user id", () => {
    useSession.getState().login(PERSONA_IDS.admin);
    const stored = JSON.parse(window.localStorage.getItem("waypoint.session") ?? "{}") as {
      state?: Record<string, unknown>;
    };
    expect(stored.state).toEqual({ userId: PERSONA_IDS.admin });
  });
});

describe("ui store", () => {
  it("toggles sidebar and command palette", () => {
    useUi.getState().toggleSidebar();
    expect(useUi.getState().sidebarCollapsed).toBe(true);
    useUi.getState().setCommandOpen(true);
    expect(useUi.getState().commandOpen).toBe(true);
  });

  it("resolves system theme from the media query", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("depot scope store", () => {
  it("sets and clears the depot scope", () => {
    useDepotScope.getState().setDepot("dep_0002");
    expect(useDepotScope.getState().depotId).toBe("dep_0002");
    useDepotScope.getState().setDepot(null);
    expect(useDepotScope.getState().depotId).toBeNull();
  });
});
