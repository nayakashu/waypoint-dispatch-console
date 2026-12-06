import type { Bounds } from "./geo";
import type { Point } from "@/types/domain";

export interface Viewport {
  zoom: number;
  center: Point;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

/**
 * SVG viewBox for a viewport. The map's y axis points north, so world y is
 * flipped when drawing: screen y = -world y.
 */
export function computeViewBox(bounds: Bounds, viewport: Viewport): string {
  const width = (bounds.maxX - bounds.minX) / viewport.zoom;
  const height = (bounds.maxY - bounds.minY) / viewport.zoom;
  const x = viewport.center.x - width / 2;
  const y = -viewport.center.y - height / 2;
  return [x, y, width, height].map((n) => Math.round(n * 1000) / 1000).join(" ");
}

export function initialViewport(bounds: Bounds): Viewport {
  return {
    zoom: 1,
    center: { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 },
  };
}
