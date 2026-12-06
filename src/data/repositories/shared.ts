import { createId } from "@/lib/utils";
import type { AuditAction, EntityName, Page, SortState } from "@/types/domain";
import { getActorId, getDb } from "../instance";

export interface PageParams {
  page?: number;
  pageSize?: number;
}

export function paginate<T>(items: readonly T[], params: PageParams = {}): Page<T> {
  const pageSize = Math.max(1, params.pageSize ?? 20);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(1, params.page ?? 1), totalPages);
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
}

type Comparable = string | number | boolean | null | undefined;

export function sortBy<T>(
  items: readonly T[],
  sort: SortState | undefined,
  accessor: (item: T, key: string) => Comparable,
): T[] {
  if (!sort) return [...items];
  const dir = sort.desc ? -1 : 1;
  return [...items].sort((a, b) => {
    const av = accessor(a, sort.id);
    const bv = accessor(b, sort.id);
    if (av === bv) return 0;
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    return av > bv ? dir : -dir;
  });
}

export function matchesSearch(
  search: string | undefined,
  ...fields: Array<string | number | null | undefined>
): boolean {
  if (!search) return true;
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return fields.some(
    (f) => f !== null && f !== undefined && String(f).toLowerCase().includes(needle),
  );
}

export function recordAudit(
  action: AuditAction,
  entity: EntityName,
  entityId: string,
  summary: string,
): void {
  getDb().audit.insert({
    id: createId("aud"),
    actorId: getActorId(),
    action,
    entity,
    entityId,
    summary,
    createdAt: new Date().toISOString(),
  });
}

export function nowIso(): string {
  return new Date().toISOString();
}
