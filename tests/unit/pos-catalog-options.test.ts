import { describe, expect, it } from 'vitest';
import { groupProducts, matchingOptions, productMatches } from '@/lib/pos/catalog';
import type { Sellable } from '@/lib/pos/types';

const option = (patch: Partial<Sellable>): Sellable => ({
  key: `v:${patch.variantId}`,
  kind: 'variant',
  variantId: 'v',
  bundleId: null,
  productId: 'iem',
  name: 'KZ ZSN Pro 2',
  option: null,
  sku: 'SKU',
  brand: 'KZ',
  category: 'In-Ear Monitor',
  model: null,
  attributes: [],
  listPriceCents: 3896,
  onHand: 0,
  reserved: 0,
  valueCents: 0,
  referenceCostCents: 0,
  bundleCostCents: 0,
  image: null,
  components: [],
  ...patch,
});

const [iem] = groupProducts([
  option({
    variantId: 'a',
    sku: 'ZSN-BLK-35',
    option: 'Black · 3.5mm',
    attributes: ['Black', '3.5mm'],
    onHand: 2,
  }),
  option({
    variantId: 'b',
    sku: 'ZSN-SLV-44',
    option: 'Silver · 4.4mm',
    attributes: ['Silver', '4.4mm'],
    onHand: 0,
  }),
]);

describe('POS search matches a single option', () => {
  it('finds the exact option for compound words', () => {
    if (!iem) throw new Error('fixture');
    expect(matchingOptions(iem, 'zsn black 3.5mm').map((s) => s.variantId)).toEqual(['a']);
    expect(matchingOptions(iem, 'kz 4.4mm').map((s) => s.variantId)).toEqual(['b']);
  });

  it('does not match words spread over different options', () => {
    if (!iem) throw new Error('fixture');
    expect(productMatches(iem, 'black 4.4mm')).toBe(false);
    expect(productMatches(iem, 'silver 3.5mm')).toBe(false);
  });

  it('keeps exact SKU search and product-level words', () => {
    if (!iem) throw new Error('fixture');
    expect(matchingOptions(iem, 'ZSN-SLV-44').map((s) => s.variantId)).toEqual(['b']);
    expect(matchingOptions(iem, 'in-ear')).toHaveLength(2);
  });
});
