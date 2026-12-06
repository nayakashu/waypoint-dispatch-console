import type {
  Accessorial,
  Quote,
  QuoteVersion,
  RateCard,
  RateCardStatus,
  RateRule,
  ShippingMode,
} from "@/types/domain";
import { getDb } from "../instance";
import { NotFoundError, simulate } from "../simulate";

export interface RateCardListParams {
  customerId?: string;
  statuses?: RateCardStatus[];
}

export const rateCardsRepo = {
  list(params: RateCardListParams = {}): Promise<RateCard[]> {
    return simulate(() =>
      getDb()
        .rateCards.find(
          (c) =>
            (!params.customerId || c.customerId === params.customerId) &&
            (!params.statuses?.length || params.statuses.includes(c.status)),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
  },

  get(id: string): Promise<RateCard> {
    return simulate(() => {
      const card = getDb().rateCards.get(id);
      if (!card) throw new NotFoundError("Rate card", id);
      return card;
    });
  },
};

export const accessorialsRepo = {
  all(): Promise<Accessorial[]> {
    return simulate(() =>
      getDb()
        .accessorials.all()
        .sort((a, b) => a.code.localeCompare(b.code)),
    );
  },
};

export const quotesRepo = {
  list(): Promise<Quote[]> {
    return simulate(() =>
      getDb()
        .quotes.all()
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    );
  },

  get(id: string): Promise<Quote> {
    return simulate(() => {
      const quote = getDb().quotes.get(id);
      if (!quote) throw new NotFoundError("Quote", id);
      return quote;
    });
  },

  versions(quoteId: string): Promise<QuoteVersion[]> {
    return simulate(() =>
      getDb()
        .quoteVersions.find((v) => v.quoteId === quoteId)
        .sort((a, b) => a.version - b.version),
    );
  },
};

/**
 * Rules that apply to a weight and mode, highest priority first. Lane
 * specific rules outrank generic ones by priority. This is the starting point
 * for the pricing engine in Feature 4, which adds precedence, fuel and
 * accessorial handling.
 */
export function matchingRules(
  rules: readonly RateRule[],
  query: {
    mode: ShippingMode;
    weightKg: number;
    originZoneId?: string;
    destinationZoneId?: string;
  },
): RateRule[] {
  return rules
    .filter(
      (r) =>
        r.mode === query.mode &&
        query.weightKg >= r.minWeightKg &&
        (r.maxWeightKg === null || query.weightKg < r.maxWeightKg) &&
        (r.originZoneId === null || r.originZoneId === query.originZoneId) &&
        (r.destinationZoneId === null || r.destinationZoneId === query.destinationZoneId),
    )
    .sort((a, b) => b.priority - a.priority);
}
