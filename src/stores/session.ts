import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { getDb, setActor } from "@/data/instance";
import { can, type Permission } from "@/lib/permissions";
import type { Person } from "@/types/domain";

interface SessionState {
  user: Person | null;
  /** Person id persisted across reloads. */
  userId: string | null;
  login: (personId: string) => Person;
  logout: () => void;
  refreshUser: () => void;
  can: (permission: Permission) => boolean;
}

function safeStorage(): Storage {
  try {
    const probe = "__waypoint_probe__";
    window.localStorage.setItem(probe, probe);
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    const memory = new Map<string, string>();
    return {
      get length() {
        return memory.size;
      },
      clear: () => memory.clear(),
      getItem: (key) => memory.get(key) ?? null,
      key: (index) => Array.from(memory.keys())[index] ?? null,
      removeItem: (key) => void memory.delete(key),
      setItem: (key, value) => void memory.set(key, value),
    };
  }
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      user: null,
      userId: null,
      login: (personId) => {
        const person = getDb().people.get(personId);
        if (!person) throw new Error(`Unknown person ${personId}`);
        setActor(person.id);
        set({ user: person, userId: person.id });
        return person;
      },
      logout: () => {
        setActor(null);
        set({ user: null, userId: null });
      },
      refreshUser: () => {
        const id = get().userId;
        if (!id) return;
        const person = getDb().people.get(id);
        setActor(person?.id ?? null);
        set({ user: person ?? null, userId: person?.id ?? null });
      },
      can: (permission) => can(get().user?.role, permission),
    }),
    {
      name: "waypoint.session",
      storage: createJSONStorage(safeStorage),
      partialize: (state) => ({ userId: state.userId }),
      onRehydrateStorage: () => (state) => {
        state?.refreshUser();
      },
    },
  ),
);

/** Hook returning a stable boolean for one permission. */
export function usePermission(permission: Permission): boolean {
  return useSession((s) => can(s.user?.role, permission));
}
