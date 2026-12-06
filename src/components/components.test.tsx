import type { ColumnDef } from "@tanstack/react-table";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ExceptionSeverityBadge,
  PriorityBadge,
  ShipmentStatusBadge,
  UtilizationBar,
} from "./common";
import { DataTable, Pagination } from "./data-table";
import { RegionMap } from "./region-map";
import { Button } from "./ui/button";
import { FormField, Input } from "./ui/inputs";
import { EmptyState, StatTile } from "./ui/display";

interface Row {
  id: string;
  name: string;
}

const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: "name", id: "name", header: "Name", cell: ({ row }) => row.original.name },
];

describe("Button", () => {
  it("defaults to type button and handles clicks", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("type", "button");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("is disabled and busy while loading", () => {
    render(<Button loading>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });
});

describe("FormField", () => {
  it("wires the label, error and aria attributes", () => {
    render(
      <FormField label="Email" error="Required" required>
        {(a) => <Input {...a} />}
      </FormField>,
    );
    const input = screen.getByRole("textbox", { name: /Email/ });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Required");
    expect(screen.getByRole("alert")).toHaveTextContent("Required");
  });

  it("shows a hint when there is no error", () => {
    render(
      <FormField label="Name" hint="Your full name">
        {(a) => <Input {...a} />}
      </FormField>,
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription(
      "Your full name",
    );
  });
});

describe("DataTable", () => {
  it("renders rows and handles row clicks", async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        caption="People"
        data={[
          { id: "1", name: "Ava" },
          { id: "2", name: "Liam" },
        ]}
        columns={columns}
        onRowClick={onRowClick}
      />,
    );
    expect(screen.getAllByRole("row")).toHaveLength(3);
    await userEvent.click(screen.getByText("Liam"));
    expect(onRowClick).toHaveBeenCalledWith({ id: "2", name: "Liam" });
  });

  it("shows an empty state and skeleton rows", () => {
    const { rerender } = render(<DataTable data={[]} columns={columns} emptyTitle="Nobody here" />);
    expect(screen.getByText("Nobody here")).toBeInTheDocument();
    rerender(<DataTable data={[]} columns={columns} loading />);
    expect(screen.queryByText("Nobody here")).not.toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(7);
  });

  it("emits sorting changes and exposes aria-sort", async () => {
    const onSortingChange = vi.fn();
    render(
      <DataTable
        data={[{ id: "1", name: "Ava" }]}
        columns={columns}
        sorting={[{ id: "name", desc: true }]}
        onSortingChange={onSortingChange}
      />,
    );
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await userEvent.click(screen.getByRole("button", { name: /Name/ }));
    expect(onSortingChange).toHaveBeenCalled();
  });
});

describe("Pagination", () => {
  it("shows the range and disables bounds", async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageSize={20} total={45} onPageChange={onPageChange} />);
    expect(screen.getByText("1 to 20 of 45")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

describe("display", () => {
  it("renders stat tiles and empty states", () => {
    render(
      <>
        <StatTile label="On time" value="96.2%" hint="Delivered in range" />
        <EmptyState
          title="All clear"
          description="No exceptions"
          action={<Button>Refresh</Button>}
        />
      </>,
    );
    expect(screen.getByText("96.2%")).toBeInTheDocument();
    expect(screen.getByText("All clear")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
  });
});

describe("RegionMap", () => {
  const zone = {
    id: "z1",
    polygon: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
    color: "#3b82f6",
    label: "Zone one",
  };

  it("draws zones, paths and markers with an accessible title", () => {
    const { container } = render(
      <RegionMap
        title="Test map"
        zones={[zone]}
        paths={[
          {
            id: "p1",
            points: [
              { x: 1, y: 1 },
              { x: 5, y: 5 },
            ],
            color: "red",
          },
        ]}
        markers={[
          { id: "d1", point: { x: 1, y: 1 }, kind: "depot", label: "Depot" },
          { id: "s1", point: { x: 5, y: 5 }, kind: "stop", label: "Stop 1", badge: "1" },
          { id: "v1", point: { x: 3, y: 3 }, kind: "vehicle", label: "Van" },
        ]}
      />,
    );
    expect(screen.getByRole("img", { name: "Test map" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-zone]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-path]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-marker]")).toHaveLength(3);
    expect(screen.getByText("Zone one")).toBeInTheDocument();
  });

  it("flips the y axis when drawing points", () => {
    const { container } = render(
      <RegionMap title="Flip" paths={[{ id: "p1", points: [{ x: 2, y: 7 }], color: "red" }]} />,
    );
    expect(container.querySelector("polyline")).toHaveAttribute("points", "2,-7");
  });

  it("zooms in, out and resets", async () => {
    render(<RegionMap title="Zoom map" />);
    const svg = screen.getByRole("img", { name: "Zoom map" });
    const initial = svg.getAttribute("viewBox");
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(svg).toHaveAttribute("data-zoom", "1.50");
    expect(svg.getAttribute("viewBox")).not.toBe(initial);
    await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(svg).toHaveAttribute("data-zoom", "1.00");
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await userEvent.click(screen.getByRole("button", { name: "Reset view" }));
    expect(svg.getAttribute("viewBox")).toBe(initial);
  });

  it("makes markers keyboard operable when clickable", async () => {
    const onMarkerClick = vi.fn();
    render(
      <RegionMap
        title="Click map"
        onMarkerClick={onMarkerClick}
        markers={[{ id: "s1", point: { x: 5, y: 5 }, kind: "stop", label: "Stop 1" }]}
      />,
    );
    const marker = screen.getByRole("button", { name: "Stop 1" });
    await userEvent.click(marker);
    marker.focus();
    await userEvent.keyboard("{Enter}");
    expect(onMarkerClick).toHaveBeenCalledTimes(2);
    expect(onMarkerClick).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
  });
});

describe("UtilizationBar", () => {
  it("reports the value and flags overload", () => {
    render(
      <>
        <UtilizationBar value={0.5} label="Half" />
        <UtilizationBar value={1.25} label="Over" />
      </>,
    );
    expect(screen.getByRole("meter", { name: "Half" })).toHaveAttribute("aria-valuenow", "50");
    const over = screen.getByRole("meter", { name: "Over" });
    expect(over).toHaveAttribute("aria-valuenow", "100");
    expect(over).toHaveAttribute("aria-valuetext", "125%");
  });
});

describe("domain badges", () => {
  it("renders readable labels", () => {
    render(
      <>
        <ShipmentStatusBadge status="in_transit" />
        <PriorityBadge priority="critical" />
        <ExceptionSeverityBadge severity="high" />
      </>,
    );
    expect(screen.getByText("In transit")).toBeInTheDocument();
    expect(screen.getByText("Critical")).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();
  });
});
