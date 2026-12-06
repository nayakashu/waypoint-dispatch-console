# Waypoint Dispatch Console

A logistics operations console for shipments, routes, fleet, drivers, depots, delivery exceptions and customer rate cards. Built as a production style React application that runs fully in the browser on an in-memory data layer, so it needs no backend, database or map tiles.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

Sign in by choosing one of four demo personas (Admin, Dispatcher, Planner, Viewer). Data comes from a deterministic seed and resets on reload.

## Scripts

| Script                 | Purpose                                     |
| ---------------------- | ------------------------------------------- |
| `npm run dev`          | Vite dev server                             |
| `npm run build`        | Production build to `dist/`                 |
| `npm run preview`      | Serve the production build                  |
| `npm run typecheck`    | `tsc --noEmit` in strict mode               |
| `npm run lint`         | ESLint with zero warnings allowed           |
| `npm run test`         | Vitest unit and integration tests           |
| `npm run format`       | Prettier write                              |
| `npm run format:check` | Prettier check                              |
| `npm run verify`       | Typecheck, lint, test and build in sequence |

Node 20.19 or newer is required.

## Stack

Vite, React 19, TypeScript (strict, `noUncheckedIndexedAccess`), React Router 7, TanStack Query 5, TanStack Table 8, Zustand 5, Tailwind CSS 4, Radix UI, cmdk, React Hook Form with Zod 4, Recharts 3, date-fns, Vitest with Testing Library.

## Architecture

```
src/
  app/            routes, providers, guards, layout, command palette
  components/ui/  design system primitives (Button, inputs, overlays, Select, Combobox)
  components/     shared composites (DataTable, PageHeader, FilterBar, badges, RegionMap)
  data/           in-memory db, seed, simulate(), repositories, query keys, shared hooks
  features/       auth, dashboard, shipments, routes, exceptions, fleet, drivers,
                  depots, rates, audit, settings
  hooks/          useUrlParams, useDebounce, useHotkey, useMediaQuery, useDocumentTitle
  lib/            dates, format, geo, money, routing, shipment status, permissions
  stores/         session, UI and depot scope stores (Zustand)
  types/          domain models
tests/            integration tests that render the real router
```

### Data layer

There is no HTTP layer. `src/data/db.ts` holds typed in-memory collections and an event bus (`db.subscribe`). Repositories are `async` and run through `simulate()`, which adds latency and can inject failures. TanStack Query wraps the repositories, so loading, error, optimistic update and rollback paths behave like a real backend. Tune latency and failure rates in **Settings, Developer**.

Money is stored as integer minor units (`lib/money.ts`). Distances use a planar kilometre grid for the fictional Harbor Valley region (`lib/geo.ts`), rendered by the SVG `RegionMap` component with pan and zoom.

### Roles

| Role       | Can do                                                             |
| ---------- | ------------------------------------------------------------------ |
| Admin      | Everything, including organization settings, approvals and audit   |
| Dispatcher | Create and move shipments, resolve exceptions, edit the manifest   |
| Planner    | Create shipments, plan routes, edit rate cards, read the audit log |
| Viewer     | Read only access                                                   |

## Extension points for planned features

| Feature                                   | Starting point                                                                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Dispatch planning board                | `Route`, `RouteStop`, vehicle capacity and driver shift limits, `lib/routing.ts`, `routesRepo.unplanned`, `features/routes/RouteDetailPage.tsx` |
| 2. Live fleet tracking and exception desk | `TelemetryPing`, `Geofence`, versioned `DeliveryException`, `exceptionsRepo.claim`, `telemetryRepo.since`, `db.subscribe`                       |
| 3. Shipment manifest grid                 | `generateShipments()` (scales to 50,000 rows), `ManifestView` model and `manifestViewsRepo`                                                     |
| 4. Rate quote builder with approvals      | `RateCard`, `RateRule`, `Accessorial`, `Quote`, `QuoteVersion`, `matchingRules()`, `lib/money.ts`                                               |

Each feature depends only on this base, so the four can be built in any order.

## Tests

- Unit tests sit next to the code (`*.test.ts`). Integration tests in `tests/` render the real router with `renderApp`.
- `tests/setup.ts` reseeds the database with seed 42 and sets latency to zero before each test.
- Queries prefer roles and accessible names.

## License

[MIT](./LICENSE)
