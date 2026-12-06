import type { Minor } from "@/types/domain";

/**
 * Money helpers. Amounts are integers in minor units so arithmetic never
 * drifts. Percentages are basis points (1 bps = 0.01%).
 */

export function assertMinor(value: number): Minor {
  if (!Number.isInteger(value)) throw new RangeError(`Expected integer minor units, got ${value}`);
  return value;
}

export function toMinor(major: number): Minor {
  return Math.round(major * 100);
}

export function toMajor(minor: Minor): number {
  return minor / 100;
}

export function sumMinor(values: readonly Minor[]): Minor {
  return values.reduce((total, v) => total + assertMinor(v), 0);
}

/**
 * Apply basis points to an amount using half up rounding, so 12.5% of 1 cent
 * is 0 and 50% of 1 cent is 1.
 */
export function applyBps(amount: Minor, bps: number): Minor {
  assertMinor(amount);
  return Math.round((amount * bps) / 10_000);
}

/** Margin of a price over a cost in basis points. Zero price yields zero. */
export function marginBps(price: Minor, cost: Minor): number {
  if (price === 0) return 0;
  return Math.round(((price - cost) / price) * 10_000);
}

/** Split an amount into `parts` integers that sum exactly to the amount. */
export function allocate(amount: Minor, parts: number): Minor[] {
  assertMinor(amount);
  if (parts <= 0) throw new RangeError("Parts must be positive");
  const base = Math.trunc(amount / parts);
  let remainder = amount - base * parts;
  return Array.from({ length: parts }, () => {
    if (remainder > 0) {
      remainder -= 1;
      return base + 1;
    }
    if (remainder < 0) {
      remainder += 1;
      return base - 1;
    }
    return base;
  });
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: Minor, currency = "CAD"): string {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-CA", { style: "currency", currency });
    formatters.set(currency, formatter);
  }
  return formatter.format(toMajor(amount));
}

export function formatBps(bps: number, digits = 1): string {
  return `${(bps / 100).toFixed(digits)}%`;
}
