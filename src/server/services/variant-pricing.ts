import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { RateMicros } from '@/lib/fx';
import { usdListPrice } from '@/lib/pricing';
import { productVariants } from '../db/schema';
import { ActionError } from '../errors';
import { syncLegacyUsdPrices } from './catalog-rules';
import type { Tx } from './posting';
import { rateOn } from './rates';

/**
 * The stored price columns for a sell price typed in either currency (see `lib/pricing.ts`).
 * An SRD price needs a recorded rate; without one it is refused in words rather than saved at zero.
 */
export async function storedPrice(
  tx: Tx,
  entered: { currency: 'USD' | 'SRD'; amountCents: number },
): Promise<{
  listPriceCents: number;
  priceCurrency: 'USD' | 'SRD';
  priceEnteredCents: number | null;
}> {
  if (entered.currency === 'USD') {
    return {
      listPriceCents: entered.amountCents,
      priceCurrency: 'USD',
      priceEnteredCents: null,
    };
  }
  let rate: RateMicros;
  try {
    rate = await rateOn(new Date(), tx);
  } catch {
    throw new ActionError(
      'Record an exchange rate (Exchange rates → New rate) before pricing in SRD.',
    );
  }
  return {
    listPriceCents: usdListPrice(entered, rate),
    priceCurrency: 'SRD',
    priceEnteredCents: entered.amountCents,
  };
}

/**
 * Bring every SRD-priced variant's USD list price in line with the rate in effect now, and keep
 * the USD price list in step (as a save in the editor does). Fixed USD prices and every price list
 * entry of a USD-priced variant are left alone. Returns how many variants moved.
 */
export async function repriceSrdVariants(tx: Tx): Promise<number> {
  let rate: RateMicros;
  try {
    rate = await rateOn(new Date(), tx);
  } catch {
    return 0;
  }
  const rows = await tx
    .select({
      id: productVariants.id,
      entered: productVariants.priceEnteredCents,
      listPriceCents: productVariants.listPriceCents,
    })
    .from(productVariants)
    .where(
      and(
        eq(productVariants.priceCurrency, 'SRD'),
        isNotNull(productVariants.priceEnteredCents),
      ),
    );
  const changed = rows
    .map((row) => ({
      id: row.id,
      amountCents: usdListPrice({ currency: 'SRD', amountCents: row.entered ?? 0 }, rate),
      before: row.listPriceCents,
    }))
    .filter((row) => row.amountCents !== row.before);
  for (const row of changed) {
    await tx
      .update(productVariants)
      .set({ listPriceCents: row.amountCents, updatedAt: sql`now()` })
      .where(eq(productVariants.id, row.id));
  }
  await syncLegacyUsdPrices(
    tx,
    changed.map(({ id, amountCents }) => ({ id, amountCents })),
  );
  return changed.length;
}
