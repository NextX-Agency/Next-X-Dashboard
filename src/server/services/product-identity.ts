import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { products, productVariants } from '../db/schema';
import { ActionError } from '../errors';
import type { Tx } from './posting';

/**
 * Codes, slugs and SKUs that staff may leave blank (audit 2026-11-30, #6).
 *
 * A blank product code or slug is made from the name; a blank SKU is made from the product code
 * and option name, but only when Business setup says SKUs are optional. An existing variant never
 * gets a new SKU because a field was left empty on edit: sales, stock and search key off it, so a
 * generated SKU is as stable as a typed one. Every made-up value is checked against the unique
 * index inside the same transaction and given a numeric suffix on a collision.
 */

const MAX_CODE = 40;
const MAX_SKU = 64;

export function codeFrom(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function slugFrom(value: string): string {
  return codeFrom(value).toLowerCase();
}

function withSuffix(base: string, n: number, max: number): string {
  if (n <= 1) return base.slice(0, max);
  const suffix = `-${n}`;
  return `${base.slice(0, max - suffix.length).replace(/-+$/, '')}${suffix}`;
}

/** The first of base, base-2, base-3... that `taken` does not hold. */
export function firstFree(base: string, taken: Set<string>, max: number): string {
  for (let n = 1; n < 10_000; n += 1) {
    const candidate = withSuffix(base, n, max);
    if (!taken.has(candidate)) return candidate;
  }
  throw new ActionError('Could not make a unique identifier. Type one instead.');
}

async function takenValues(
  tx: Tx,
  column: 'code' | 'slug',
  prefix: string,
  excludeId?: string,
): Promise<Set<string>> {
  const col = column === 'code' ? products.code : products.slug;
  const rows = await tx
    .select({ value: col })
    .from(products)
    .where(
      and(
        sql`${col} LIKE ${`${prefix.replace(/[%_\\]/g, '\\$&')}%`}`,
        excludeId ? ne(products.id, excludeId) : undefined,
      ),
    );
  return new Set(rows.map((row) => row.value));
}

/** The code and slug to save: as typed, or made from the name when left blank. */
export async function resolveProductHandles(
  tx: Tx,
  input: { name: string; code: string; slug: string; productId?: string },
): Promise<{ code: string; slug: string }> {
  let code = input.code.trim().toUpperCase();
  let slug = input.slug.trim();
  if (!code) {
    const base = codeFrom(input.name).slice(0, MAX_CODE) || 'PRODUCT';
    code = firstFree(base, await takenValues(tx, 'code', base, input.productId), MAX_CODE);
  }
  if (!slug) {
    const base = slugFrom(input.name).slice(0, 120) || 'product';
    slug = firstFree(base, await takenValues(tx, 'slug', base, input.productId), 120);
  }
  return { code, slug };
}

type VariantIdentity = { id?: string | undefined; name: string; sku: string };

/**
 * The SKU each variant is saved with. Typed SKUs are kept (upper-cased); a blank SKU on an existing
 * variant keeps the stored one; a blank SKU on a new variant is generated, or refused when the
 * business requires typed SKUs.
 */
export async function resolveVariantSkus<T extends VariantIdentity>(
  tx: Tx,
  input: { code: string; variants: T[]; skuRequired: boolean; productId?: string },
): Promise<(T & { sku: string })[]> {
  const existingIds = input.variants.flatMap((variant) => (variant.id ? [variant.id] : []));
  const stored = new Map<string, string>();
  if (existingIds.length > 0 && input.productId) {
    const rows = await tx
      .select({ id: productVariants.id, sku: productVariants.sku })
      .from(productVariants)
      .where(
        and(
          inArray(productVariants.id, existingIds),
          eq(productVariants.productId, input.productId),
        ),
      );
    for (const row of rows) stored.set(row.id, row.sku);
  }

  const missing = input.variants.filter(
    (variant) => !variant.sku.trim() && !(variant.id && stored.has(variant.id)),
  );
  if (missing.length > 0 && input.skuRequired) {
    const named = missing.map((variant) => variant.name || 'a new option').join(', ');
    throw new ActionError(
      `Enter a SKU for ${named}. This business requires a typed SKU for every option (Business setup).`,
    );
  }

  // Everything already taken that a generated SKU could collide with.
  const base = input.code.slice(0, 48) || 'SKU';
  const takenRows =
    missing.length > 0
      ? await tx
          .select({ sku: productVariants.sku })
          .from(productVariants)
          .where(sql`${productVariants.sku} LIKE ${`${base.replace(/[%_\\]/g, '\\$&')}%`}`)
      : [];
  const taken = new Set(takenRows.map((row) => row.sku));
  for (const variant of input.variants) {
    if (variant.sku.trim()) taken.add(variant.sku.trim().toUpperCase());
  }

  const single = input.variants.length === 1;
  return input.variants.map((variant) => {
    const typed = variant.sku.trim().toUpperCase();
    if (typed) return { ...variant, sku: typed };
    const kept = variant.id ? stored.get(variant.id) : undefined;
    if (kept) return { ...variant, sku: kept };
    const option = codeFrom(variant.name);
    const wanted =
      single || !option || option === 'STANDARD' || option === 'STANDAARD'
        ? base
        : `${base}-${option}`;
    const sku = firstFree(wanted.slice(0, MAX_SKU), taken, MAX_SKU);
    taken.add(sku);
    return { ...variant, sku };
  });
}
