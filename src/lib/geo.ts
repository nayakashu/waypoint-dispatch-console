import type { Point } from "@/types/domain";

/**
 * Geometry on the Harbor Valley planar grid. One unit is one kilometre, the
 * origin is the south west corner and y grows to the north.
 */

export const REGION_BOUNDS = { minX: 0, minY: 0, maxX: 120, maxY: 80 } as const;

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function distanceKm(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Total length of a path through the points in order. */
export function pathLengthKm(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) total += distanceKm(a, b);
  }
  return total;
}

/** Minutes to cover a distance at a constant speed, rounded up. */
export function travelMinutes(km: number, speedKph: number): number {
  if (speedKph <= 0) throw new RangeError("Speed must be positive");
  return Math.ceil((km / speedKph) * 60);
}

/** Bearing in degrees clockwise from north, in [0, 360). */
export function headingDegrees(from: Point, to: Point): number {
  const radians = Math.atan2(to.x - from.x, to.y - from.y);
  const degrees = (radians * 180) / Math.PI;
  return (degrees + 360) % 360;
}

/** Linear interpolation between two points, `t` in [0, 1]. */
export function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Ray casting point in polygon test. Points on an edge may go either way. */
export function pointInPolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) continue;
    const crosses =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y) + pi.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function polygonCentroid(polygon: readonly Point[]): Point {
  if (polygon.length === 0) return { x: 0, y: 0 };
  const sum = polygon.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / polygon.length, y: sum.y / polygon.length };
}

export function boundsOf(points: readonly Point[], padding = 0): Bounds {
  if (points.length === 0) return { ...REGION_BOUNDS };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX: minX - padding, minY: minY - padding, maxX: maxX + padding, maxY: maxY + padding };
}

export function isWithinRadius(point: Point, center: Point, radiusKm: number): boolean {
  return distanceKm(point, center) <= radiusKm;
}

/** Axis aligned rectangle polygon, used by the seed for zones. */
export function rectangle(x: number, y: number, width: number, height: number): Point[] {
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
}

export function roundKm(km: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(km * factor) / factor;
}
