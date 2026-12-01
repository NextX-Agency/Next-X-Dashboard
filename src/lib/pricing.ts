import { fromBase, type RateMicros, toBase } from './fx';
import type { Cents, CurrencyCode } from './money';

/**
 * Sell prices entered in either currency (audit 2026-11-30, #3, the NextX Audio pricing rule).
 *
 * The amount staff type stays fixed in the currency they chose. A USD price is the USD list price
 * as it always was. An SRD price keeps its SRD amount, and its USD equivalent follows the manual
 * rate: with 1 USD = SRD 38.50, SRD 2,500 is USD 64.94; at 40.00 it is USD 62.50, and the SRD
 * amount never moves. Posted sales keep the amount, currency and rate they were recorded with.
 */

export type EnteredPrice = { currency: CurrencyCode; amountCents: Cents };

/** The USD list price to store for an entered price, at the given rate. */
export function usdListPrice(entered: EnteredPrice, rateMicros: RateMicros | null): Cents {
  if (entered.currency === 'USD') return entered.amountCents;
  if (!rateMicros) {
    throw new Error('An SRD price needs an exchange rate.');
  }
  return toBase(entered.amountCents, rateMicros);
}

/** The same price in the other currency, for the preview beside the field (before rounding). */
export function otherCurrencyAmount(
  entered: EnteredPrice,
  rateMicros: RateMicros,
): EnteredPrice {
  return entered.currency === 'USD'
    ? { currency: 'SRD', amountCents: fromBase(entered.amountCents, rateMicros) }
    : { currency: 'USD', amountCents: toBase(entered.amountCents, rateMicros) };
}

/**
 * A variant's sell price in the currency of a sale, before any counter rounding. An SRD-priced
 * option is charged its exact SRD amount in SRD, and its USD equivalent at the live rate in USD;
 * a USD-priced option is the USD list price, converted for an SRD sale.
 */
export function sellPriceIn(
  price: { listPriceCents: Cents; fixedSrdCents?: Cents | null | undefined },
  currency: CurrencyCode,
  rateMicros: RateMicros | null | undefined,
): Cents {
  const fixed = price.fixedSrdCents ?? null;
  if (currency === 'SRD') {
    if (fixed !== null) return fixed;
    return rateMicros ? fromBase(price.listPriceCents, rateMicros) : price.listPriceCents;
  }
  if (fixed !== null && rateMicros) return toBase(fixed, rateMicros);
  return price.listPriceCents;
}
