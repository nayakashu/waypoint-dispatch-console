import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { ErrorState, PageHeader, PersonChip } from "@/components/common";
import { DataTable } from "@/components/data-table";
import {
  Badge,
  Card,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type BadgeProps,
} from "@/components/ui/display";
import { useLookups } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { quotesRepo, rateCardsRepo } from "@/data/repositories/rates";
import { useDocumentTitle, useUrlParams } from "@/hooks";
import { formatRelative } from "@/lib/dates";
import { CUSTOMER_TIER_LABEL, RATE_CARD_STATUS_LABEL, titleCase } from "@/lib/format";
import { formatBps } from "@/lib/money";
import type { Customer, Quote, QuoteStatus, RateCard, RateCardStatus } from "@/types/domain";

const TABS = ["cards", "customers", "quotes"] as const;
type Tab = (typeof TABS)[number];

const CARD_TONE: Record<RateCardStatus, BadgeProps["tone"]> = {
  draft: "neutral",
  active: "success",
  expired: "warning",
};

const QUOTE_TONE: Record<QuoteStatus, BadgeProps["tone"]> = {
  draft: "neutral",
  pending_approval: "warning",
  approved: "success",
  rejected: "danger",
  sent: "info",
};

export function RatesPage() {
  useDocumentTitle("Rates");
  const url = useUrlParams();
  const raw = url.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? "") ? (raw as Tab) : "cards";
  return (
    <>
      <PageHeader
        title="Rates"
        description="Customer rate cards and quotes. The quote builder extends this module."
      />
      <Tabs value={tab} onValueChange={(v) => url.set({ tab: v })}>
        <TabsList aria-label="Rates sections">
          <TabsTrigger value="cards">Rate cards</TabsTrigger>
          <TabsTrigger value="customers">Customers</TabsTrigger>
          <TabsTrigger value="quotes">Quotes</TabsTrigger>
        </TabsList>
        <div className="mt-4">
          <TabsContent value="cards">
            <RateCardsTable />
          </TabsContent>
          <TabsContent value="customers">
            <CustomersTable />
          </TabsContent>
          <TabsContent value="quotes">
            <QuotesTable />
          </TabsContent>
        </div>
      </Tabs>
    </>
  );
}

function RateCardsTable() {
  const navigate = useNavigate();
  const lookups = useLookups();
  const query = useQuery({
    queryKey: queryKeys.rates.cards({}),
    queryFn: () => rateCardsRepo.list(),
  });
  const columns = useMemo<ColumnDef<RateCard, unknown>[]>(
    () => [
      {
        id: "name",
        header: "Rate card",
        cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
      },
      {
        id: "customer",
        header: "Customer",
        cell: ({ row }) => lookups.customers.get(row.original.customerId)?.name ?? "",
      },
      {
        id: "status",
        header: "Status",
        size: 110,
        cell: ({ row }) => (
          <Badge tone={CARD_TONE[row.original.status]}>
            {RATE_CARD_STATUS_LABEL[row.original.status]}
          </Badge>
        ),
      },
      {
        id: "validity",
        header: "Valid",
        size: 200,
        cell: ({ row }) => (
          <span className="text-muted-foreground tabular-nums">
            {row.original.validFrom} to {row.original.validTo}
          </span>
        ),
      },
      {
        id: "fuel",
        header: "Fuel",
        size: 80,
        cell: ({ row }) => formatBps(row.original.fuelSurchargeBps),
      },
      { id: "rules", header: "Rules", size: 70, cell: ({ row }) => row.original.rules.length },
    ],
    [lookups],
  );
  return (
    <Card>
      {query.isError ? (
        <div className="p-4">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : (
        <DataTable
          caption="Rate cards"
          data={query.data ?? []}
          columns={columns}
          loading={query.isPending}
          onRowClick={(card) => navigate(`/rates/cards/${card.id}`)}
          getRowId={(card) => card.id}
          emptyTitle="No rate cards yet"
        />
      )}
    </Card>
  );
}

function CustomersTable() {
  const lookups = useLookups();
  const customers = Array.from(lookups.customers.values());
  const columns = useMemo<ColumnDef<Customer, unknown>[]>(
    () => [
      {
        id: "name",
        header: "Customer",
        cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
      },
      {
        id: "tier",
        header: "Tier",
        size: 110,
        cell: ({ row }) => (
          <Badge tone={row.original.tier === "enterprise" ? "info" : "neutral"}>
            {CUSTOMER_TIER_LABEL[row.original.tier]}
          </Badge>
        ),
      },
      {
        id: "manager",
        header: "Account manager",
        cell: ({ row }) => (
          <PersonChip person={lookups.people.get(row.original.accountManagerId)} />
        ),
      },
      {
        id: "depot",
        header: "Home depot",
        size: 140,
        cell: ({ row }) => lookups.depots.get(row.original.defaultDepotId)?.name ?? "",
      },
      {
        id: "email",
        header: "Orders email",
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.contactEmail}</span>
        ),
      },
    ],
    [lookups],
  );
  return (
    <Card>
      <DataTable
        caption="Customers"
        data={customers}
        columns={columns}
        loading={!lookups.ready}
        getRowId={(c) => c.id}
        emptyTitle="No customers"
      />
    </Card>
  );
}

function QuotesTable() {
  const lookups = useLookups();
  const query = useQuery({ queryKey: queryKeys.rates.quotes, queryFn: () => quotesRepo.list() });
  const columns = useMemo<ColumnDef<Quote, unknown>[]>(
    () => [
      {
        id: "number",
        header: "Quote",
        size: 100,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.number}</span>,
      },
      {
        id: "customer",
        header: "Customer",
        cell: ({ row }) => lookups.customers.get(row.original.customerId)?.name ?? "",
      },
      {
        id: "status",
        header: "Status",
        size: 150,
        cell: ({ row }) => (
          <Badge tone={QUOTE_TONE[row.original.status]}>{titleCase(row.original.status)}</Badge>
        ),
      },
      {
        id: "version",
        header: "Version",
        size: 90,
        cell: ({ row }) => `v${row.original.currentVersion}`,
      },
      {
        id: "updated",
        header: "Updated",
        size: 140,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{formatRelative(row.original.updatedAt)}</span>
        ),
      },
    ],
    [lookups],
  );
  return (
    <Card>
      {query.isError ? (
        <div className="p-4">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : (
        <DataTable
          caption="Quotes"
          data={query.data ?? []}
          columns={columns}
          loading={query.isPending}
          getRowId={(q) => q.id}
          emptyTitle="No quotes yet"
          emptyDescription="The quote builder will create quotes here."
        />
      )}
    </Card>
  );
}
