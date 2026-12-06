import type { SortingState } from "@tanstack/react-table";

/** Convert between TanStack sorting state and a `sort=field:dir` URL value. */
export function sortingFromParam(value: string | undefined): SortingState {
  if (!value) return [];
  const [id, dir] = value.split(":");
  return id ? [{ id, desc: dir === "desc" }] : [];
}

export function sortingToParam(sorting: SortingState): string | undefined {
  const first = sorting[0];
  return first ? `${first.id}:${first.desc ? "desc" : "asc"}` : undefined;
}
