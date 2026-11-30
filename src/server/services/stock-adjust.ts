import { asc, eq, sql } from 'drizzle-orm';
import { consumeStock } from '@/lib/costing';
import { mulDivRound } from '@/lib/money';
import { type AdjustmentKind, adjustmentProblem } from '@/lib/stock-rules';
import { locations, productVariants } from '../db/schema';
import { ActionError } from '../errors';
import { lockValuation, logActivity, postStockMovement, type Tx } from './posting';

/**
 * One manual stock correction, posted as an append-only movement.
 *
 * Shared by `adjustStock` (a single correction from the Inventory list) and the stock count, so the
 * rules cannot drift apart: the quantity is judged against the figure locked inside the transaction
 * (never what the browser last showed), a removal can never take a variant below zero, and the
 * movement is valued at the current weighted average so a correction does not silently change what
 * the remaining units are worth each.
 *
 * With a `locationId` the movement is booked to that location, and a removal is additionally
 * limited to what that location holds (legacy movements without a location count at the main one).
 */
/**
 * The location a new manual adjustment or count is posted to.
 *
 * A stock change without a place is how a correction ended up against the wrong shelf (audit
 * 2026-11-30, #1), so new staff writes always name one: an explicit id must be an existing ACTIVE
 * location; without one, the single active location is used, and with several the person has to
 * choose. Only an installation with no active location at all posts unlocated (legacy behaviour).
 * Historical unlocated movements are left as they are and still read at the main location.
 */
export async function resolveAdjustmentLocation(
  tx: Tx,
  locationId: string | null | undefined,
): Promise<{ id: string; name: string } | null> {
  if (locationId) {
    const [location] = await tx
      .select({ id: locations.id, name: locations.name, active: locations.active })
      .from(locations)
      .where(eq(locations.id, locationId))
      .limit(1);
    if (!location) {
      throw new ActionError(
        'That location no longer exists. Choose another location and try again.',
      );
    }
    if (!location.active) {
      throw new ActionError(
        `${location.name} is no longer an active location. Choose another location and try again.`,
      );
    }
    return { id: location.id, name: location.name };
  }
  const active = await tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.active, true))
    .orderBy(asc(locations.name))
    .limit(2);
  if (active.length === 0) return null;
  if (active.length === 1) return active[0] ?? null;
  throw new ActionError('Choose the location this change happened at.');
}

export type AdjustmentResult = {
  variantId: string;
  sku: string;
  onHandBefore: number;
  onHandAfter: number;
  /** Where the movement was booked, and that location's figure before and after. */
  locationName: string | null;
  atLocationBefore: number | null;
  atLocationAfter: number | null;
};

export async function postManualAdjustment(
  tx: Tx,
  input: {
    variantId: string;
    quantity: number;
    kind: AdjustmentKind;
    reason: string;
    memberId: string;
    locationId?: string | null;
    logAction?: string;
    /** Name the SKU in refusals; wanted when many variants are posted together. */
    nameSku?: boolean;
  },
): Promise<AdjustmentResult> {
  const [variant] = await tx
    .select()
    .from(productVariants)
    .where(eq(productVariants.id, input.variantId))
    .limit(1);
  if (!variant) throw new ActionError('That variant no longer exists.');

  // `lockValuation`, not a bare SUM: an adjustment read without FOR UPDATE races a concurrent sale
  // reading the same average, and both write a cost based on stock only one of them can have.
  const valuation = await lockValuation(tx, input.variantId);

  const problem = adjustmentProblem({
    kind: input.kind,
    quantity: input.quantity,
    onHand: valuation.quantity,
  });
  if (problem) throw new ActionError(input.nameSku ? `${variant.sku}: ${problem}` : problem);

  let atLocation: number | null = null;
  let locationName: string | null = null;
  if (input.locationId) {
    const [row] = await tx.execute<{ on_hand: string; name: string }>(sql`
      SELECT COALESCE(SUM(m.quantity), 0)::text AS on_hand,
             (SELECT name FROM locations WHERE id = ${input.locationId}) AS name
        FROM inventory_movements m
       WHERE m.variant_id = ${input.variantId}
         AND (m.location_id = ${input.locationId}
              OR (m.location_id IS NULL
                  AND ${input.locationId} = (SELECT id FROM locations WHERE slug = 'main' LIMIT 1)))
    `);
    atLocation = Number(row?.on_hand ?? 0);
    locationName = row?.name ?? null;
    if (input.quantity < 0 && atLocation + input.quantity < 0) {
      const held = Math.max(atLocation, 0);
      throw new ActionError(
        `${input.nameSku ? `${variant.sku}: o` : 'O'}nly ${held} at ${row?.name ?? 'that location'}, so ${-input.quantity} cannot be removed there.`,
      );
    }
  }

  const valueCents =
    input.quantity > 0
      ? valuation.quantity > 0
        ? mulDivRound(valuation.valueCents, input.quantity, valuation.quantity)
        : 0
      : -consumeStock(valuation, -input.quantity).cogsCents;

  await postStockMovement(tx, {
    variantId: input.variantId,
    locationId: input.locationId ?? null,
    kind: input.kind,
    quantity: input.quantity,
    valueCents,
    sourceKind: 'manual',
    sourceId: null,
    occurredAt: new Date(),
    note: input.reason,
    memberId: input.memberId,
  });

  await logActivity(tx, {
    memberId: input.memberId,
    action: input.logAction ?? `adjusted stock by ${input.quantity}`,
    entityType: 'variant',
    entityId: variant.id,
    entityLabel: variant.sku,
  });

  return {
    variantId: variant.id,
    sku: variant.sku,
    onHandBefore: valuation.quantity,
    onHandAfter: valuation.quantity + input.quantity,
    locationName,
    atLocationBefore: atLocation,
    atLocationAfter: atLocation === null ? null : atLocation + input.quantity,
  };
}
