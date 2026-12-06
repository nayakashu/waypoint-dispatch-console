import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetDb, setActor } from "@/data/instance";
import { networkStore } from "@/data/simulate";
import { useDepotScope } from "@/stores/depot";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

/* jsdom gaps used by Radix, cmdk and Recharts. */

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

if (!window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

Element.prototype.scrollIntoView ??= vi.fn();
Element.prototype.hasPointerCapture ??= vi.fn(() => false);
Element.prototype.releasePointerCapture ??= vi.fn();

beforeEach(() => {
  networkStore.setState({
    minLatencyMs: 0,
    maxLatencyMs: 0,
    mutationFailureRate: 0,
    queryFailureRate: 0,
  });
  resetDb({ seed: 42 });
  setActor(null);
  useSession.setState({ user: null, userId: null });
  useUi.setState({ theme: "light", sidebarCollapsed: false, commandOpen: false });
  useDepotScope.setState({ depotId: null });
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});
