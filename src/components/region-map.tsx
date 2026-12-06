import { Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { REGION_BOUNDS, type Bounds } from "@/lib/geo";
import { MAX_ZOOM, MIN_ZOOM, computeViewBox, initialViewport, type Viewport } from "@/lib/mapView";
import { clamp, cn } from "@/lib/utils";
import type { Point } from "@/types/domain";
import { IconButton } from "./ui/button";

export interface MapZone {
  id: string;
  polygon: Point[];
  color: string;
  label?: string;
}

export type MarkerKind = "depot" | "stop" | "vehicle";

export interface MapMarker {
  id: string;
  point: Point;
  kind: MarkerKind;
  label: string;
  /** Short text drawn inside the marker, such as a stop sequence number. */
  badge?: string;
  tone?: "default" | "danger" | "success" | "muted";
  highlighted?: boolean;
}

export interface MapPath {
  id: string;
  points: Point[];
  color: string;
  label?: string;
  dashed?: boolean;
  highlighted?: boolean;
}

export interface RegionMapProps {
  title: string;
  zones?: MapZone[];
  markers?: MapMarker[];
  paths?: MapPath[];
  /** Area to frame initially. Defaults to the whole region. */
  bounds?: Bounds;
  height?: number;
  onMarkerClick?: (marker: MapMarker) => void;
  onMarkerHover?: (marker: MapMarker | null) => void;
  className?: string;
}

const toSvg = (p: Point) => `${p.x},${-p.y}`;

const MARKER_FILL: Record<NonNullable<MapMarker["tone"]>, string> = {
  default: "var(--primary)",
  danger: "var(--danger)",
  success: "var(--success)",
  muted: "var(--muted-foreground)",
};

/**
 * Schematic map of the Harbor Valley region. Pure SVG with wheel and button
 * zoom and drag to pan. No tiles or map library, so it works offline.
 */
export function RegionMap({
  title,
  zones = [],
  markers = [],
  paths = [],
  bounds = REGION_BOUNDS,
  height = 360,
  onMarkerClick,
  onMarkerHover,
  className,
}: RegionMapProps) {
  const [viewport, setViewport] = useState<Viewport>(() => initialViewport(bounds));
  const drag = useRef<{ x: number; y: number; center: Point } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const viewBox = useMemo(() => computeViewBox(bounds, viewport), [bounds, viewport]);
  const unit = (bounds.maxX - bounds.minX) / 120 / viewport.zoom;

  const zoomBy = useCallback((factor: number) => {
    setViewport((v) => ({ ...v, zoom: clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM) }));
  }, []);

  const onWheel = (event: WheelEvent<SVGSVGElement>) => {
    zoomBy(event.deltaY < 0 ? 1.2 : 1 / 1.2);
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if ((event.target as Element).closest("[data-marker]")) return;
    drag.current = { x: event.clientX, y: event.clientY, center: viewport.center };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    const svg = svgRef.current;
    if (!start || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0) return;
    const worldPerPixel = (bounds.maxX - bounds.minX) / viewport.zoom / rect.width;
    setViewport((v) => ({
      ...v,
      center: {
        x: start.center.x - (event.clientX - start.x) * worldPerPixel,
        y: start.center.y + (event.clientY - start.y) * worldPerPixel,
      },
    }));
  };

  const endDrag = () => {
    drag.current = null;
  };

  return (
    <div
      className={cn("relative overflow-hidden rounded-md border bg-surface-muted/40", className)}
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label={title}
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        className="block w-full cursor-grab touch-none select-none active:cursor-grabbing"
        style={{ height }}
        data-zoom={viewport.zoom.toFixed(2)}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
      >
        <title>{title}</title>
        <g data-layer="zones">
          {zones.map((zone) => (
            <g key={zone.id} data-zone={zone.id}>
              <polygon
                points={zone.polygon.map(toSvg).join(" ")}
                fill={zone.color}
                fillOpacity={0.12}
                stroke={zone.color}
                strokeOpacity={0.6}
                strokeWidth={0.3 * unit}
              />
              {zone.label ? (
                <text
                  x={(zone.polygon[0]?.x ?? 0) + 1}
                  y={-(zone.polygon[2]?.y ?? 0) + 2.5 * unit}
                  fontSize={1.8 * unit}
                  fill="var(--muted-foreground)"
                >
                  {zone.label}
                </text>
              ) : null}
            </g>
          ))}
        </g>
        <g data-layer="paths" fill="none">
          {paths.map((path) => (
            <polyline
              key={path.id}
              data-path={path.id}
              points={path.points.map(toSvg).join(" ")}
              stroke={path.color}
              strokeWidth={(path.highlighted ? 0.9 : 0.5) * unit}
              strokeOpacity={path.highlighted === false ? 0.35 : 0.9}
              strokeDasharray={path.dashed ? `${1.5 * unit} ${1 * unit}` : undefined}
              strokeLinejoin="round"
            >
              {path.label ? <title>{path.label}</title> : null}
            </polyline>
          ))}
        </g>
        <g data-layer="markers">
          {markers.map((marker) => (
            <MarkerShape
              key={marker.id}
              marker={marker}
              unit={unit}
              onClick={onMarkerClick}
              onHover={onMarkerHover}
            />
          ))}
        </g>
      </svg>
      <div className="absolute right-2 top-2 flex flex-col gap-1 rounded-md border bg-surface p-1 shadow-sm">
        <IconButton label="Zoom in" icon={<Plus />} onClick={() => zoomBy(1.5)} />
        <IconButton label="Zoom out" icon={<Minus />} onClick={() => zoomBy(1 / 1.5)} />
        <IconButton
          label="Reset view"
          icon={<RotateCcw />}

          onClick={() => setViewport(initialViewport(bounds))}
        />
      </div>
    </div>
  );
}

function MarkerShape({
  marker,
  unit,
  onClick,
  onHover,
}: {
  marker: MapMarker;
  unit: number;
  onClick: ((marker: MapMarker) => void) | undefined;
  onHover: ((marker: MapMarker | null) => void) | undefined;
}) {
  const { x, y } = marker.point;
  const fill = MARKER_FILL[marker.tone ?? "default"];
  const size = (marker.highlighted ? 1.6 : 1.2) * unit;
  const interactive = Boolean(onClick);
  const shape =
    marker.kind === "depot" ? (
      <rect
        x={x - size * 1.2}
        y={-y - size * 1.2}
        width={size * 2.4}
        height={size * 2.4}
        rx={0.3 * unit}
        fill="var(--foreground)"
      />
    ) : marker.kind === "vehicle" ? (
      <polygon
        points={`${x},${-y - size * 1.4} ${x + size},${-y + size} ${x - size},${-y + size}`}
        fill={fill}
        stroke="var(--surface)"
        strokeWidth={0.2 * unit}
      />
    ) : (
      <circle
        cx={x}
        cy={-y}
        r={size}
        fill={fill}
        stroke={marker.highlighted ? "var(--foreground)" : "var(--surface)"}
        strokeWidth={0.25 * unit}
      />
    );
  return (
    <g
      data-marker={marker.kind}
      data-id={marker.id}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? marker.label : undefined}
      className={interactive ? "cursor-pointer focus:outline-none" : undefined}
      onClick={interactive ? () => onClick?.(marker) : undefined}
      onKeyDown={
        interactive
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick?.(marker);
              }
            }
          : undefined
      }
      onMouseEnter={onHover ? () => onHover(marker) : undefined}
      onMouseLeave={onHover ? () => onHover(null) : undefined}
    >
      <title>{marker.label}</title>
      {shape}
      {marker.badge ? (
        <text
          x={x}
          y={-y + 0.45 * unit}
          textAnchor="middle"
          fontSize={1.2 * unit}
          fontWeight={600}
          fill="var(--surface)"
          pointerEvents="none"
        >
          {marker.badge}
        </text>
      ) : null}
    </g>
  );
}
