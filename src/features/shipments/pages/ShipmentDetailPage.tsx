import { ArrowRightLeft, MessageSquare, Pencil } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { Can } from "@/app/guards";
import {
  DetailError,
  DetailSkeleton,
  ExceptionSeverityBadge,
  ExceptionStatusBadge,
  PageHeader,
  PriorityBadge,
  ShipmentStatusBadge,
} from "@/components/common";
import { RegionMap } from "@/components/region-map";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DescriptionList,
  EmptyState,
  Skeleton,
} from "@/components/ui/display";
import { FormField, Input, Textarea } from "@/components/ui/inputs";
import { Dialog, DialogContent } from "@/components/ui/overlays";
import { useLookups } from "@/data/hooks";
import { useDocumentTitle } from "@/hooks";
import { formatDateTime, formatRelative, formatTime } from "@/lib/dates";
import { boundsOf } from "@/lib/geo";
import {
  EXCEPTION_REASON_LABEL,
  SHIPMENT_STATUS_LABEL,
  formatVolume,
  formatWeight,
} from "@/lib/format";
import { isOverdue, nextStatuses } from "@/lib/shipmentStatus";
import { usePermission } from "@/stores/session";
import type { Shipment, ShipmentStatus } from "@/types/domain";
import {
  useAddShipmentNote,
  useShipment,
  useShipmentEvents,
  useShipmentExceptions,
  useTransitionShipment,
  useUpdateShipment,
} from "../api";
import { ShipmentFormDialog } from "../components/ShipmentFormDialog";

export function ShipmentDetailPage() {
  const { shipmentId = "" } = useParams();
  const query = useShipment(shipmentId);
  useDocumentTitle(query.data ? query.data.reference : "Shipment");
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <DetailError
        error={query.error}
        entity="Shipment"
        backTo="/shipments"
        backLabel="Back to shipments"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <ShipmentDetail shipment={query.data} />;
}

function ShipmentDetail({ shipment }: { shipment: Shipment }) {
  const lookups = useLookups();
  const [editing, setEditing] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const update = useUpdateShipment(shipment.id, () => setEditing(false));
  const transition = useTransitionShipment(shipment.id);
  const canTransition = usePermission("shipment:transition");
  const customer = lookups.customers.get(shipment.customerId);
  const depot = lookups.depots.get(shipment.depotId);
  const zone = lookups.zones.get(shipment.destination.zoneId);
  const editable = shipment.status === "created" || shipment.status === "planned";

  const move = (to: ShipmentStatus) => {
    if (to === "delivered") setDelivering(true);
    else transition.mutate({ to });
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Shipments", to: "/shipments" }, { label: shipment.reference }]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {shipment.reference}
            <ShipmentStatusBadge status={shipment.status} />
            <PriorityBadge priority={shipment.priority} />
            {isOverdue(shipment) ? <Badge tone="danger">Overdue</Badge> : null}
          </span>
        }
        description={`${customer?.name ?? "Unknown customer"} to ${shipment.destination.address}`}
        actions={
          editable ? (
            <Can permission="shipment:write">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil />
                Edit
              </Button>
            </Can>
          ) : null
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {canTransition && nextStatuses(shipment.status).length ? (
            <Card>
              <CardBody className="flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <ArrowRightLeft className="size-4" aria-hidden />
                  Move to
                </span>
                {nextStatuses(shipment.status).map((to) => (
                  <Button
                    key={to}
                    size="sm"
                    variant={to === "cancelled" || to === "failed" ? "secondary" : "primary"}
                    disabled={transition.isPending}
                    onClick={() => move(to)}
                  >
                    {SHIPMENT_STATUS_LABEL[to]}
                  </Button>
                ))}
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Delivery" />
            <CardBody>
              <DescriptionList
                items={[
                  { label: "Customer", value: customer?.name ?? "Unknown" },
                  { label: "Contact", value: shipment.destination.contactName },
                  { label: "Address", value: shipment.destination.address },
                  { label: "Zone", value: zone ? `${zone.name} (${zone.code})` : "Unknown" },
                  {
                    label: "Window",
                    value: `${shipment.promisedDate}, ${formatTime(shipment.timeWindow.start)} to ${formatTime(shipment.timeWindow.end)}`,
                  },
                  { label: "Service time", value: `${shipment.serviceMinutes} minutes` },
                  {
                    label: "Route",
                    value: shipment.routeId ? (
                      <Link
                        to={`/routes/${shipment.routeId}`}
                        className="text-primary hover:underline"
                      >
                        View route
                      </Link>
                    ) : (
                      "Not planned"
                    ),
                  },
                  {
                    label: "Proof of delivery",
                    value: shipment.proofOfDelivery
                      ? `Signed by ${shipment.proofOfDelivery.signedBy} at ${formatDateTime(shipment.proofOfDelivery.at)}`
                      : "None",
                  },
                  { label: "Notes", value: shipment.notes || "None" },
                ]}
              />
            </CardBody>
          </Card>
          <ParcelsCard shipment={shipment} />
          <Card>
            <CardHeader title="Activity" />
            <CardBody className="flex flex-col gap-4">
              <Timeline shipmentId={shipment.id} />
              <Can permission="shipment:write">
                <NoteForm shipmentId={shipment.id} />
              </Can>
            </CardBody>
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader
              title="Location"
              description={depot ? `Served from ${depot.name}` : undefined}
            />
            <CardBody>
              <RegionMap
                title={`Map of ${shipment.reference}`}
                height={240}
                bounds={boundsOf(
                  [shipment.destination.location, ...(depot ? [depot.location] : [])],
                  8,
                )}
                zones={zone ? [{ id: zone.id, polygon: zone.polygon, color: zone.color }] : []}
                markers={[
                  ...(depot
                    ? [
                        {
                          id: depot.id,
                          point: depot.location,
                          kind: "depot" as const,
                          label: depot.name,
                        },
                      ]
                    : []),
                  {
                    id: shipment.id,
                    point: shipment.destination.location,
                    kind: "stop",
                    label: shipment.destination.address,
                    highlighted: true,
                  },
                ]}
              />
            </CardBody>
          </Card>
          <ExceptionsCard shipmentId={shipment.id} />
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DescriptionList
                items={[
                  { label: "Depot", value: depot?.name ?? "Unknown" },
                  { label: "Created", value: formatDateTime(shipment.createdAt) },
                  { label: "Updated", value: formatRelative(shipment.updatedAt) },
                  {
                    label: "Tags",
                    value: shipment.tags.length ? (
                      <span className="flex flex-wrap gap-1">
                        {shipment.tags.map((t) => (
                          <Badge key={t}>{t}</Badge>
                        ))}
                      </span>
                    ) : (
                      "None"
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </div>
      <ShipmentFormDialog
        open={editing}
        onOpenChange={setEditing}
        shipment={shipment}
        submitting={update.isPending}
        onSubmit={(input) => update.mutate(input)}
      />
      <DeliverDialog
        open={delivering}
        onOpenChange={setDelivering}
        defaultName={shipment.destination.contactName}
        loading={transition.isPending}
        onConfirm={(signedBy) =>
          transition.mutate(
            { to: "delivered", signedBy },
            { onSuccess: () => setDelivering(false) },
          )
        }
      />
    </>
  );
}

function ParcelsCard({ shipment }: { shipment: Shipment }) {
  return (
    <Card>
      <CardHeader
        title="Parcels"
        description={`${formatWeight(shipment.totals.weightKg)}, ${formatVolume(shipment.totals.volumeM3)}, ${shipment.totals.pallets} pallets`}
      />
      <table className="w-full text-sm">
        <caption className="sr-only">Parcels</caption>
        <thead>
          <tr className="border-b bg-surface-muted/60 text-left text-xs uppercase text-muted-foreground">
            <th scope="col" className="px-4 py-2">
              Description
            </th>
            <th scope="col" className="px-4 py-2 text-right">
              Weight
            </th>
            <th scope="col" className="px-4 py-2 text-right">
              Volume
            </th>
            <th scope="col" className="px-4 py-2 text-right">
              Pallets
            </th>
          </tr>
        </thead>
        <tbody>
          {shipment.parcels.map((parcel) => (
            <tr key={parcel.id} className="border-b last:border-0">
              <td className="px-4 py-2">{parcel.description}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatWeight(parcel.weightKg)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatVolume(parcel.volumeM3)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{parcel.pallets}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function ExceptionsCard({ shipmentId }: { shipmentId: string }) {
  const query = useShipmentExceptions(shipmentId);
  return (
    <Card>
      <CardHeader title="Exceptions" />
      <CardBody>
        {query.isPending ? (
          <Skeleton className="h-12" />
        ) : !query.data?.length ? (
          <p className="text-sm text-muted-foreground">No exceptions recorded.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {query.data.map((e) => (
              <li key={e.id} className="text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {EXCEPTION_REASON_LABEL[e.reason]}
                  <ExceptionSeverityBadge severity={e.severity} />
                  <ExceptionStatusBadge status={e.status} />
                </p>
                <p className="text-muted-foreground">{e.resolution ?? e.description}</p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function Timeline({ shipmentId }: { shipmentId: string }) {
  const events = useShipmentEvents(shipmentId);
  const lookups = useLookups();
  if (events.isPending) return <Skeleton className="h-24" />;
  if (events.isError) return <p className="text-sm text-danger">Could not load activity.</p>;
  if (!events.data.length) {
    return <EmptyState icon={<MessageSquare />} title="No activity yet" />;
  }
  return (
    <ol className="flex flex-col gap-3" aria-label="Shipment activity">
      {events.data.map((event) => (
        <li key={event.id} className="flex gap-3 text-sm">
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />
          <div className="min-w-0">
            <p>{event.message}</p>
            <p className="text-xs text-muted-foreground">
              {lookups.people.get(event.actorId)?.name ?? "System"} ·{" "}
              {formatRelative(event.createdAt)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function NoteForm({ shipmentId }: { shipmentId: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useAddShipmentNote(shipmentId);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) {
          setError("Write a note first");
          return;
        }
        setError(null);
        add.mutate(text, { onSuccess: () => setText("") });
      }}
    >
      <FormField label="Add a note" error={error ?? undefined}>
        {(a) => (
          <Textarea
            {...a}
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Called the consignee, rescheduled for the afternoon"
          />
        )}
      </FormField>
      <div>
        <Button type="submit" size="sm" variant="secondary" loading={add.isPending}>
          Post note
        </Button>
      </div>
    </form>
  );
}

function DeliverDialog({
  open,
  onOpenChange,
  defaultName,
  loading,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName: string;
  loading: boolean;
  onConfirm: (signedBy: string) => void;
}) {
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Confirm delivery"
        description="Record who signed for the shipment."
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              loading={loading}
              onClick={() => {
                if (!name.trim()) {
                  setError("Enter the name of the person who signed");
                  return;
                }
                onConfirm(name.trim());
              }}
            >
              Mark delivered
            </Button>
          </>
        }
      >
        <FormField label="Signed by" required error={error ?? undefined}>
          {(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} />}
        </FormField>
      </DialogContent>
    </Dialog>
  );
}
