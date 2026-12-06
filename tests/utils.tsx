import { QueryClient } from "@tanstack/react-query";
import { render, screen, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { AppProviders } from "@/app/providers";
import { routes } from "@/app/routes";
import { PERSONA_IDS } from "@/data/seed";
import { useSession } from "@/stores/session";
import type { Role } from "@/types/domain";

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
}

export function loginAs(role: Role) {
  return useSession.getState().login(PERSONA_IDS[role]);
}

export interface RenderAppOptions {
  route?: string;
  role?: Role | null;
}

/** Render the full app (real routes, providers and guards) at a route. */
export function renderApp({ route = "/", role = "admin" }: RenderAppOptions = {}) {
  if (role) loginAs(role);
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const user = userEvent.setup();
  const result = render(
    <AppProviders client={createTestQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...result, router, user };
}

/** Render a single component with providers and a memory router. */
export function renderWithProviders(
  ui: ReactElement,
  { route = "/", role = "admin" }: RenderAppOptions = {},
): RenderResult & { user: ReturnType<typeof userEvent.setup> } {
  if (role) loginAs(role);
  const user = userEvent.setup();
  const result = render(
    <AppProviders client={createTestQueryClient()}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </AppProviders>,
  );
  return { ...result, user };
}

/** Wait for the page heading, which signals the lazy route has loaded. */
export function findHeading(name: string | RegExp) {
  return screen.findByRole("heading", { level: 1, name }, { timeout: 3000 });
}
