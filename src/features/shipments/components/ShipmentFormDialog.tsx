import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { Button, IconButton } from "@/components/ui/button";
import { FormField, Input, Textarea } from "@/components/ui/inputs";
import { Dialog, DialogContent } from "@/components/ui/overlays";
import { Combobox, Select } from "@/components/ui/select";
import { useCustomerOptions, useDepots, useZones } from "@/data/hooks";
import type { ShipmentInput } from "@/data/repositories/shipments";
import { PRIORITY_LABEL } from "@/lib/format";
import { useDepotScope } from "@/stores/depot";
import { PRIORITIES, type Shipment } from "@/types/domain";
import {
  emptyShipmentForm,
  formToShipmentInput,
  shipmentFormSchema,
  shipmentToForm,
  type ShipmentFormValues,
} from "../schemas";

export interface ShipmentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shipment?: Shipment;
  submitting: boolean;
  onSubmit: (input: ShipmentInput) => void;
}

/** Create and edit form for shipments, validated with Zod. */
export function ShipmentFormDialog({
  open,
  onOpenChange,
  shipment,
  submitting,
  onSubmit,
}: ShipmentFormDialogProps) {
  const customers = useCustomerOptions();
  const depots = useDepots();
  const zones = useZones();
  const scopedDepot = useDepotScope((s) => s.depotId);
  const defaults = useMemo(
    () => (shipment ? shipmentToForm(shipment) : emptyShipmentForm(scopedDepot, new Date())),
    [shipment, scopedDepot],
  );
  const form = useForm<ShipmentFormValues>({
    resolver: zodResolver(shipmentFormSchema),
    defaultValues: defaults,
    values: open ? defaults : undefined,
    resetOptions: { keepDirtyValues: true },
  });
  const parcels = useFieldArray({ control: form.control, name: "parcels" });
  const { errors } = form.formState;
  const depotId = form.watch("depotId");
  const zoneOptions = (zones.data ?? [])
    .filter((z) => z.depotId === depotId)
    .map((z) => ({ value: z.id, label: `${z.name} (${z.code})` }));

  const submit = form.handleSubmit((values) => {
    const zone = zones.data?.find((z) => z.id === values.zoneId);
    onSubmit(formToShipmentInput(values, zone));
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={shipment ? `Edit ${shipment.reference}` : "New shipment"}
        description={shipment ? undefined : "Book a delivery for a customer."}
        className="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="shipment-form" loading={submitting}>
              {shipment ? "Save changes" : "Create shipment"}
            </Button>
          </>
        }
      >
        <form
          id="shipment-form"
          className="flex flex-col gap-4 overflow-y-auto"
          onSubmit={submit}
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Customer" required error={errors.customerId?.message}>
              {(a) => (
                <Controller
                  control={form.control}
                  name="customerId"
                  render={({ field }) => (
                    <Combobox
                      {...a}
                      value={field.value || null}
                      onChange={(v) => field.onChange(v ?? "")}
                      placeholder="Select a customer"
                      options={(customers.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
                    />
                  )}
                />
              )}
            </FormField>
            <FormField label="Priority" required>
              {(a) => (
                <Controller
                  control={form.control}
                  name="priority"
                  render={({ field }) => (
                    <Select
                      {...a}
                      value={field.value}
                      onValueChange={field.onChange}
                      options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
                    />
                  )}
                />
              )}
            </FormField>
            <FormField label="Depot" required error={errors.depotId?.message}>
              {(a) => (
                <Controller
                  control={form.control}
                  name="depotId"
                  render={({ field }) => (
                    <Select
                      {...a}
                      value={field.value || undefined}
                      placeholder="Select a depot"
                      onValueChange={(v) => {
                        field.onChange(v);
                        form.setValue("zoneId", "");
                      }}
                      options={(depots.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
                    />
                  )}
                />
              )}
            </FormField>
            <FormField label="Delivery zone" required error={errors.zoneId?.message}>
              {(a) => (
                <Controller
                  control={form.control}
                  name="zoneId"
                  render={({ field }) => (
                    <Select
                      {...a}
                      value={field.value || undefined}
                      placeholder={depotId ? "Select a zone" : "Select a depot first"}
                      disabled={!depotId}
                      onValueChange={field.onChange}
                      options={zoneOptions}
                    />
                  )}
                />
              )}
            </FormField>
            <FormField label="Contact name" required error={errors.contactName?.message}>
              {(a) => (
                <Input {...a} {...form.register("contactName")} placeholder="Receiving desk" />
              )}
            </FormField>
            <FormField label="Address" required error={errors.address?.message}>
              {(a) => <Input {...a} {...form.register("address")} placeholder="12 Market Street" />}
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <FormField label="Delivery date" required error={errors.promisedDate?.message}>
              {(a) => <Input type="date" {...a} {...form.register("promisedDate")} />}
            </FormField>
            <FormField label="Window start" required error={errors.windowStart?.message}>
              {(a) => <Input type="time" {...a} {...form.register("windowStart")} />}
            </FormField>
            <FormField label="Window end" required error={errors.windowEnd?.message}>
              {(a) => <Input type="time" {...a} {...form.register("windowEnd")} />}
            </FormField>
            <FormField label="Service minutes" error={errors.serviceMinutes?.message}>
              {(a) => (
                <Input
                  type="number"
                  min={1}
                  {...a}
                  {...form.register("serviceMinutes", { valueAsNumber: true })}
                />
              )}
            </FormField>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Parcels</legend>
            {parcels.fields.map((field, index) => (
              <div
                key={field.id}
                className="grid grid-cols-[1fr_6rem_6rem_5rem_auto] items-end gap-2"
              >
                <FormField label={`Parcel ${index + 1} description`}>
                  {(a) => (
                    <Input
                      {...a}
                      {...form.register(`parcels.${index}.description`)}
                      placeholder="Dry goods carton"
                    />
                  )}
                </FormField>
                <FormField label="Kg" error={errors.parcels?.[index]?.weightKg?.message}>
                  {(a) => (
                    <Input
                      type="number"
                      step="0.1"
                      {...a}
                      {...form.register(`parcels.${index}.weightKg`, { valueAsNumber: true })}
                    />
                  )}
                </FormField>
                <FormField label="m³" error={errors.parcels?.[index]?.volumeM3?.message}>
                  {(a) => (
                    <Input
                      type="number"
                      step="0.01"
                      {...a}
                      {...form.register(`parcels.${index}.volumeM3`, { valueAsNumber: true })}
                    />
                  )}
                </FormField>
                <FormField label="Pallets">
                  {(a) => (
                    <Input
                      type="number"
                      min={0}
                      {...a}
                      {...form.register(`parcels.${index}.pallets`, { valueAsNumber: true })}
                    />
                  )}
                </FormField>
                <IconButton
                  label={`Remove parcel ${index + 1}`}
                  icon={<Trash2 />}
                  disabled={parcels.fields.length === 1}
                  onClick={() => parcels.remove(index)}
                />
              </div>
            ))}
            {errors.parcels?.root?.message ? (
              <p role="alert" className="text-xs text-danger">
                {errors.parcels.root.message}
              </p>
            ) : null}
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  parcels.append({ description: "", weightKg: 5, volumeM3: 0.05, pallets: 0 })
                }
              >
                <Plus />
                Add parcel
              </Button>
            </div>
          </fieldset>
          <FormField label="Tags" hint="Comma separated, up to 10">
            {(a) => (
              <Input {...a} {...form.register("tagsText")} placeholder="fragile, signature" />
            )}
          </FormField>
          <FormField label="Delivery notes" error={errors.notes?.message}>
            {(a) => (
              <Textarea {...a} {...form.register("notes")} placeholder="Use the rear loading bay" />
            )}
          </FormField>
        </form>
      </DialogContent>
    </Dialog>
  );
}
