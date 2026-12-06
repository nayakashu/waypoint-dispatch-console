import type { InMemoryDb } from "./db";
import { createSeededDb, type SeedOptions } from "./seed";

let current: InMemoryDb | null = null;
let actorId: string | null = null;

/** The single in-memory database used by the app. Created lazily. */
export function getDb(): InMemoryDb {
  current ??= createSeededDb();
  return current;
}

/** Replace the database with a fresh seed. Used by tests and the dev panel. */
export function resetDb(options?: SeedOptions): InMemoryDb {
  current = createSeededDb(options);
  return current;
}

/** The person performing mutations, recorded in audit entries. */
export function setActor(id: string | null): void {
  actorId = id;
}

export function getActorId(): string {
  return actorId ?? "system";
}
