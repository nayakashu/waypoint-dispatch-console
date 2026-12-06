import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { DetailError, DetailSkeleton, PageHeader } from "@/components/common";
import { Badge, Card, CardBody, CardHeader, DescriptionList } from "@/components/ui/display";
import { useLookups } from "@/data/hooks";
import { queryKeys } from "@/data/queryKeys";
import { accessorialsRepo, rateCardsRepo } from "@/data/repositories/rates";
import { useDocumentTitle } from "@/hooks";
import { MODE_LABEL, RATE_CARD_STATUS_LABEL, formatNumber } from "@/lib/format";
import { formatBps, formatMoney } from "@/lib/money";
import type { Accessorial, RateCard } from "@/types/domain";

export function RateCardDetailPage() {
  const { rateCardId = "" } = useParams();
  const query = useQuery({
    queryKey: queryKeys.rates.card(rateCardId),
    queryFn: () => rateCardsRepo.get(rateCardId),
  });
  useDocumentTitle(query.data ? query.data.name : "Rate card");
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <DetailError
        error={query.error}
        entity="Rate card"
        backTo="/rates"
        backLabel="Back to rates"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <RateCardDetail card={query.data} />;
}

function accessorialAmount(a: Accessorial, currency: string): string {
  switch (a.chargeType) {
    case "percent":
      return `${formatBps(a.amount)} of freight`;
    case "per_stop":
      return `${formatMoney(a.amount, currency)} per stop`;
    case "flat":
      return `${formatMoney(a.amount, currency)} flat`;
  }
}

function RateCardDetail({ card }: { card: RateCard }) {
  const lookups = useLookups();
  const accessorials = useQuery({
    queryKey: queryKeys.rates.accessorials,
    queryFn: () => accessorialsRepo.all(),
  });
  const zoneName = (id: string | null) => (id ? (lookups.zones.get(id)?.code ?? id) : "Any");
  const rules = [...card.rules].sort(
    (a, b) =>
      b.priority - a.priority || a.mode.localeCompare(b.mode) || a.minWeightKg - b.minWeightKg,
  );
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Rates", to: "/rates" }, { label: card.name }]}
        title={
          <span className="flex items-center gap-2">
            {card.name}
            <Badge tone={card.status === "active" ? "success" : "neutral"}>
              {RATE_CARD_STATUS_LABEL[card.status]}
            </Badge>
          </span>
        }
        description={lookups.customers.get(card.customerId)?.name}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Rules"
            description="Higher priority rules win when several match a lane and weight."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Rate rules</caption>
              <thead>
                <tr className="border-b bg-surface-muted/60 text-left text-xs uppercase text-muted-foreground">
                  <th scope="col" className="px-3 py-2">
                    Mode
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Lane
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Weight break
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Per kg
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Flat
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Priority
                  </th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id} className="border-b last:border-0">
                    <td className="px-3 py-2">{MODE_LABEL[rule.mode]}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {zoneName(rule.originZoneId)} to {zoneName(rule.destinationZoneId)}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {formatNumber(rule.minWeightKg)} to{" "}
                      {rule.maxWeightKg === null ? "any" : formatNumber(rule.maxWeightKg)} kg
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatMoney(rule.ratePerKgMinor, card.currency)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatMoney(rule.flatMinor, card.currency)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{rule.priority}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Terms" />
            <CardBody>
              <DescriptionList
                items={[
                  { label: "Currency", value: card.currency },
                  { label: "Valid", value: `${card.validFrom} to ${card.validTo}` },
                  { label: "Fuel surcharge", value: formatBps(card.fuelSurchargeBps) },
                  {
                    label: "Minimum charge",
                    value: formatMoney(card.minimumChargeMinor, card.currency),
                  },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Accessorials" />
            <CardBody>
              <ul className="flex flex-col gap-2 text-sm">
                {(accessorials.data ?? [])
                  .filter((a) => card.accessorialIds.includes(a.id))
                  .map((a) => (
                    <li key={a.id} className="flex justify-between gap-2">
                      <span>
                        <span className="font-mono text-xs text-muted-foreground">{a.code}</span>{" "}
                        {a.name}
                      </span>
                      <span className="tabular-nums">{accessorialAmount(a, card.currency)}</span>
                    </li>
                  ))}
              </ul>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
