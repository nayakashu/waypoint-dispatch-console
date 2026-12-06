import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";

export function useDebounce<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(handle);
  }, [value, delayMs]);
  return debounced;
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const previous = document.title;
    document.title = title ? `${title} | Waypoint` : "Waypoint Dispatch Console";
    return () => {
      document.title = previous;
    };
  }, [title]);
}

type ParamValue = string | number | boolean | string[] | null | undefined;

export interface UrlParams {
  get: (key: string) => string | undefined;
  getAll: (key: string) => string[];
  getNumber: (key: string, fallback: number) => number;
  set: (updates: Record<string, ParamValue>, options?: { resetPage?: boolean }) => void;
  clear: (keys: string[]) => void;
}

/**
 * Read and write list state (filters, sorting, pagination) in the URL so
 * views are shareable and survive reloads. Updating any key other than
 * `page` resets pagination by default.
 */
export function useUrlParams(): UrlParams {
  const [params, setParams] = useSearchParams();

  const set = useCallback<UrlParams["set"]>(
    (updates, options) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(updates)) {
            next.delete(key);
            if (value === null || value === undefined || value === "" || value === false) continue;
            if (Array.isArray(value)) value.forEach((v) => next.append(key, v));
            else next.set(key, String(value));
          }
          const resetPage = options?.resetPage ?? !("page" in updates);
          if (resetPage) next.delete("page");
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const clear = useCallback(
    (keys: string[]) => set(Object.fromEntries(keys.map((k) => [k, null]))),
    [set],
  );

  return useMemo(
    () => ({
      get: (key) => params.get(key) ?? undefined,
      getAll: (key) => params.getAll(key),
      getNumber: (key, fallback) => {
        const raw = params.get(key);
        const n = raw === null ? Number.NaN : Number(raw);
        return Number.isFinite(n) ? n : fallback;
      },
      set,
      clear,
    }),
    [params, set, clear],
  );
}

export interface HotkeyOptions {
  meta?: boolean;
  enabled?: boolean;
}

/** Register a global keyboard shortcut. `meta` matches Cmd on macOS and Ctrl elsewhere. */
export function useHotkey(
  key: string,
  handler: (event: KeyboardEvent) => void,
  options: HotkeyOptions = {},
): void {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  const { meta = false, enabled = true } = options;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== key.toLowerCase()) return;
      if (meta && !(event.metaKey || event.ctrlKey)) return;
      if (!meta) {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
        )
          return;
      }
      event.preventDefault();
      handlerRef.current(event);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [key, meta, enabled]);
}

export function useMediaQuery(query: string): boolean {
  const get = () =>
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
