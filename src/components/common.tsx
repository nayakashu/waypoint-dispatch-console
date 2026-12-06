import { AlertTriangle, Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { NotFoundError, errorMessage } from "@/data/simulate";
import { useDebounce } from "@/hooks";
import { RANGE_PRESETS, type RangePresetId } from "@/lib/dates";
import {
  DRIVER_STATUS_LABEL,
  EXCEPTION_SEVERITY_LABEL,
  EXCEPTION_STATUS_LABEL,
  PRIORITY_LABEL,
  ROUTE_STATUS_LABEL,
  SHIPMENT_STATUS_LABEL,
  VEHICLE_STATUS_LABEL,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  DriverStatus,
  ExceptionSeverity,
  ExceptionStatus,
  Person,
  Priority,
  RouteStatus,
  ShipmentStatus,
  VehicleStatus,
} from "@/types/domain";
import { Button } from "./ui/button";
import { Avatar, Badge, type BadgeProps } from "./ui/display";
import { Input } from "./ui/inputs";
import { Dialog, DialogContent } from "./ui/overlays";
import { Select } from "./ui/select";

/* ---------- Page header ---------- */

export interface Crumb {
  label: string;
  to?: string;
}

export function PageHeader({
  title,
  description,
  actions,
  crumbs,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  crumbs?: Crumb[];
}) {
  return (
    <header className="mb-6 flex flex-col gap-3">
      {crumbs?.length ? (
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {crumbs.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
                {index > 0 ? <span aria-hidden>/</span> : null}
                {crumb.to ? (
                  <Link to={crumb.to} className="hover:text-foreground hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page">{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

/* ---------- Error state ---------- */

export function ErrorState({
  error,
  onRetry,
  title = "Could not load data",
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border border-danger/30 bg-danger/5 px-6 py-10 text-center"
    >
      <AlertTriangle className="size-6 text-danger" aria-hidden />
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{errorMessage(error)}</p>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/* ---------- Search input with debounce ---------- */

export function SearchInput({
  value,
  onChange,
  placeholder = "Search",
  label = "Search",
  delayMs = 300,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  delayMs?: number;
}) {
  const [draft, setDraft] = useState(value);
  const debounced = useDebounce(draft, delayMs);
  useEffect(() => {
    if (debounced !== value) onChange(debounced);
    // Only react to the debounced draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  return (
    <div className="relative w-full max-w-xs">
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        className="pl-8"
      />
    </div>
  );
}

/* ---------- Filter bar ---------- */

export function FilterBar({
  children,
  onReset,
  active,
}: {
  children: ReactNode;
  onReset?: () => void;
  active?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b p-3" role="search">
      {children}
      {onReset && active ? (
        <Button variant="ghost" size="sm" onClick={onReset}>
          Reset filters
        </Button>
      ) : null}
    </div>
  );
}

/* ---------- Date range preset picker ---------- */

export function DateRangePicker({
  value,
  onChange,
}: {
  value: RangePresetId;
  onChange: (value: RangePresetId) => void;
}) {
  return (
    <div className="w-40">
      <Select
        aria-label="Date range"
        value={value}
        onValueChange={onChange}
        options={RANGE_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
      />
    </div>
  );
}

/* ---------- Confirm dialog ---------- */

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "danger",
  loading,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        description={description}
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button variant={tone} loading={loading ?? false} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </>
        }
      >
        <span className="sr-only">{description}</span>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Domain badges ---------- */

const SHIPMENT_TONE: Record<ShipmentStatus, BadgeProps["tone"]> = {
  created: "neutral",
  planned: "info",
  in_transit: "warning",
  delivered: "success",
  failed: "danger",
  cancelled: "neutral",
};

const PRIORITY_TONE: Record<Priority, BadgeProps["tone"]> = {
  standard: "neutral",
  express: "info",
  critical: "danger",
};

const ROUTE_TONE: Record<RouteStatus, BadgeProps["tone"]> = {
  draft: "neutral",
  planned: "info",
  dispatched: "warning",
  completed: "success",
};

const VEHICLE_TONE: Record<VehicleStatus, BadgeProps["tone"]> = {
  available: "success",
  on_route: "info",
  maintenance: "warning",
  out_of_service: "danger",
};

const DRIVER_TONE: Record<DriverStatus, BadgeProps["tone"]> = {
  on_shift: "success",
  off_shift: "neutral",
  on_leave: "warning",
};

const EXCEPTION_SEVERITY_TONE: Record<ExceptionSeverity, BadgeProps["tone"]> = {
  low: "neutral",
  medium: "warning",
  high: "danger",
};

const EXCEPTION_STATUS_TONE: Record<ExceptionStatus, BadgeProps["tone"]> = {
  open: "danger",
  investigating: "warning",
  resolved: "success",
};

export function ShipmentStatusBadge({ status }: { status: ShipmentStatus }) {
  return <Badge tone={SHIPMENT_TONE[status]}>{SHIPMENT_STATUS_LABEL[status]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge tone={PRIORITY_TONE[priority]}>{PRIORITY_LABEL[priority]}</Badge>;
}

export function RouteStatusBadge({ status }: { status: RouteStatus }) {
  return <Badge tone={ROUTE_TONE[status]}>{ROUTE_STATUS_LABEL[status]}</Badge>;
}

export function VehicleStatusBadge({ status }: { status: VehicleStatus }) {
  return (
    <Badge tone={VEHICLE_TONE[status]}>
      <span className={cn("size-1.5 rounded-full bg-current")} aria-hidden />
      {VEHICLE_STATUS_LABEL[status]}
    </Badge>
  );
}

export function DriverStatusBadge({ status }: { status: DriverStatus }) {
  return <Badge tone={DRIVER_TONE[status]}>{DRIVER_STATUS_LABEL[status]}</Badge>;
}

export function ExceptionSeverityBadge({ severity }: { severity: ExceptionSeverity }) {
  return (
    <Badge tone={EXCEPTION_SEVERITY_TONE[severity]}>{EXCEPTION_SEVERITY_LABEL[severity]}</Badge>
  );
}

export function ExceptionStatusBadge({ status }: { status: ExceptionStatus }) {
  return <Badge tone={EXCEPTION_STATUS_TONE[status]}>{EXCEPTION_STATUS_LABEL[status]}</Badge>;
}

/** Horizontal meter for load or utilization ratios. Above 1 renders as overloaded. */
export function UtilizationBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex min-w-24 items-center gap-2">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(pct, 100)}
        aria-valuetext={`${pct}%`}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className={cn(
            "h-full rounded-full",
            value > 1 ? "bg-danger" : value > 0.85 ? "bg-warning" : "bg-primary",
          )}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <span className={cn("text-xs tabular-nums", value > 1 && "font-medium text-danger")}>
        {pct}%
      </span>
    </div>
  );
}

export function PersonChip({
  person,
}: {
  person: Pick<Person, "id" | "name" | "avatarColor"> | undefined;
}) {
  if (!person) return <span className="text-muted-foreground">Unassigned</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <Avatar name={person.name} color={person.avatarColor} size="sm" />
      <span className="truncate">{person.name}</span>
    </span>
  );
}

/** Link that does not trigger the clickable row it sits in. */
export function RowLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="hover:underline" onClick={(e) => e.stopPropagation()}>
      {children}
    </Link>
  );
}

/* ---------- Detail page states ---------- */

export function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="h-10 w-2/3 animate-pulse rounded-md bg-surface-muted" />
      <div className="h-64 animate-pulse rounded-md bg-surface-muted" />
    </div>
  );
}

/** Not found or error state for a detail page, with a link back to its list. */
export function DetailError({
  error,
  entity,
  backTo,
  backLabel,
  onRetry,
}: {
  error: unknown;
  entity: string;
  backTo: string;
  backLabel: string;
  onRetry?: () => void;
}) {
  if (error instanceof NotFoundError) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <p className="text-sm font-medium">{entity} not found</p>
        <p className="text-sm text-muted-foreground">
          It may have been removed or the link is wrong.
        </p>
        <Link to={backTo} className="text-sm text-primary hover:underline">
          {backLabel}
        </Link>
      </div>
    );
  }
  return <ErrorState error={error} {...(onRetry ? { onRetry } : {})} />;
}
