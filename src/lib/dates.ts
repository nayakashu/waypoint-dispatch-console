import {
  differenceInMinutes,
  format,
  formatDistanceStrict,
  isValid,
  parseISO,
  startOfDay,
  subDays,
} from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import type { IsoDate } from "@/types/domain";

export function toDate(value: IsoDate | Date): Date {
  return value instanceof Date ? value : parseISO(value);
}

export function formatDateTime(value: IsoDate | Date | null): string {
  if (!value) return "N/A";
  const d = toDate(value);
  return isValid(d) ? format(d, "MMM d, yyyy HH:mm") : "Invalid date";
}

export function formatDate(value: IsoDate | Date | null): string {
  if (!value) return "N/A";
  const d = toDate(value);
  return isValid(d) ? format(d, "MMM d, yyyy") : "Invalid date";
}

export function formatTime(value: IsoDate | Date): string {
  return format(toDate(value), "HH:mm");
}

export function formatInZone(
  value: IsoDate | Date,
  timeZone: string,
  pattern = "EEE MMM d, HH:mm zzz",
): string {
  return formatInTimeZone(toDate(value), timeZone, pattern);
}

/** "5 minutes ago" style string relative to `now`. */
export function formatRelative(value: IsoDate | Date, now: Date = new Date()): string {
  return formatDistanceStrict(toDate(value), now, { addSuffix: true });
}

export function minutesBetween(start: IsoDate | Date, end: IsoDate | Date): number {
  return differenceInMinutes(toDate(end), toDate(start));
}

export interface DateRange {
  from: Date;
  to: Date;
}

export const RANGE_PRESETS = [
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "14d", label: "Last 14 days", days: 14 },
  { id: "30d", label: "Last 30 days", days: 30 },
  { id: "60d", label: "Last 60 days", days: 60 },
] as const;
export type RangePresetId = (typeof RANGE_PRESETS)[number]["id"];

export function rangeFromPreset(id: RangePresetId, now: Date = new Date()): DateRange {
  const preset = RANGE_PRESETS.find((p) => p.id === id) ?? RANGE_PRESETS[2];
  return { from: startOfDay(subDays(now, preset.days - 1)), to: now };
}

export function isWithin(value: IsoDate | Date, range: DateRange): boolean {
  const t = toDate(value).getTime();
  return t >= range.from.getTime() && t <= range.to.getTime();
}

export function dayKey(value: IsoDate | Date): string {
  return format(toDate(value), "yyyy-MM-dd");
}

export const COMMON_TIMEZONES = [
  "UTC",
  "America/Toronto",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Australia/Sydney",
] as const;
