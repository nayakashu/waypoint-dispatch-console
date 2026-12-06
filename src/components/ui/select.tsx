import * as SelectPrimitive from "@radix-ui/react-select";
import { Command } from "cmdk";
import { Check, ChevronDown, ChevronsUpDown } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Checkbox } from "./inputs";
import { Popover, PopoverContent, PopoverTrigger } from "./overlays";

export interface Option<V extends string = string> {
  value: V;
  label: string;
  description?: string;
}

const triggerClass =
  "inline-flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-surface px-3 text-sm text-foreground disabled:opacity-50 aria-[invalid=true]:border-danger";

/* ---------- Select (single, Radix) ---------- */

export interface SelectProps<V extends string> {
  value: V | undefined;
  onValueChange: (value: V) => void;
  options: readonly Option<V>[];
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}

export function Select<V extends string>({
  value,
  onValueChange,
  options,
  placeholder = "Select",
  id,
  disabled,
  className,
  ...aria
}: SelectProps<V>) {
  return (
    <SelectPrimitive.Root
      value={value ?? ""}
      onValueChange={(v) => onValueChange(v as V)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger id={id} className={cn(triggerClass, className)} {...aria}>
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon>
          <ChevronDown className="size-4 opacity-60" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border bg-surface shadow-lg"
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                className="relative flex cursor-pointer select-none items-center rounded py-1.5 pl-7 pr-2 text-sm outline-none data-[highlighted]:bg-surface-muted"
              >
                <SelectPrimitive.ItemIndicator className="absolute left-2">
                  <Check className="size-4" />
                </SelectPrimitive.ItemIndicator>
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/* ---------- Combobox (single, searchable) ---------- */

export interface ComboboxProps {
  value: string | null;
  onChange: (value: string | null) => void;
  options: readonly Option[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  id?: string;
  clearable?: boolean;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string | undefined;
}

export function Combobox({
  value,
  onChange,
  options,
  placeholder = "Select",
  searchPlaceholder = "Search",
  emptyText = "No results",
  id,
  clearable = false,
  disabled,
  ...aria
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={triggerClass}
          {...aria}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronsUpDown className="size-4 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command>
          <Command.Input
            placeholder={searchPlaceholder}
            className="h-9 w-full border-b bg-transparent px-3 text-sm outline-none"
          />
          <Command.List className="max-h-64 overflow-y-auto p-1">
            <Command.Empty className="px-2 py-3 text-center text-sm text-muted-foreground">
              {emptyText}
            </Command.Empty>
            {clearable && value ? (
              <Command.Item
                value="__clear__"
                onSelect={() => {
                  onChange(null);
                  setOpen(false);
                }}
                className="cursor-pointer rounded px-2 py-1.5 text-sm text-muted-foreground data-[selected=true]:bg-surface-muted"
              >
                Clear selection
              </Command.Item>
            ) : null}
            {options.map((option) => (
              <Command.Item
                key={option.value}
                value={`${option.label} ${option.value}`}
                onSelect={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm data-[selected=true]:bg-surface-muted"
              >
                <Check
                  className={cn("size-4", option.value === value ? "opacity-100" : "opacity-0")}
                />
                <span className="truncate">{option.label}</span>
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ---------- Multi select (filter chips) ---------- */

export interface MultiSelectProps<V extends string> {
  label: string;
  values: readonly V[];
  onChange: (values: V[]) => void;
  options: readonly Option<V>[];
}

export function MultiSelect<V extends string>({
  label,
  values,
  onChange,
  options,
}: MultiSelectProps<V>) {
  const selectedLabels = useMemo(
    () => options.filter((o) => values.includes(o.value)).map((o) => o.label),
    [options, values],
  );
  const toggle = (value: V) => {
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(triggerClass, "w-auto min-w-32")}
          aria-label={`Filter by ${label}`}
        >
          <span className="truncate">
            {label}
            {selectedLabels.length
              ? `: ${selectedLabels.length === 1 ? selectedLabels[0] : `${selectedLabels.length} selected`}`
              : ""}
          </span>
          <ChevronDown className="size-4 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1">
        <ul className="flex flex-col" aria-label={label}>
          {options.map((option) => {
            const checked = values.includes(option.value);
            const inputId = `ms-${label}-${option.value}`;
            return (
              <li key={option.value}>
                <label
                  htmlFor={inputId}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-muted"
                >
                  <Checkbox
                    id={inputId}
                    checked={checked}
                    onCheckedChange={() => toggle(option.value)}
                  />
                  {option.label}
                </label>
              </li>
            );
          })}
        </ul>
        {values.length ? (
          <button
            type="button"
            onClick={() => onChange([])}
            className="mt-1 w-full rounded px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-surface-muted"
          >
            Clear
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
