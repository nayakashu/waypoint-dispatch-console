import { create } from "zustand";
import { persist } from "zustand/middleware";

interface DepotScopeState {
  /** Depot the console is scoped to. Null shows the whole network. */
  depotId: string | null;
  setDepot: (depotId: string | null) => void;
}

/** The top bar depot switcher. List pages use it as their default depot filter. */
export const useDepotScope = create<DepotScopeState>()(
  persist(
    (set) => ({
      depotId: null,
      setDepot: (depotId) => set({ depotId }),
    }),
    { name: "waypoint.depot" },
  ),
);
