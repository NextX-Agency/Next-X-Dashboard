import { describe, expect, it } from 'vitest';
import { codeFrom, firstFree, slugFrom } from '@/server/services/product-identity';

describe('identifiers made from a name', () => {
  it('turns a product name into a code and a slug', () => {
    expect(codeFrom('KZ ZSN Pro 2')).toBe('KZ-ZSN-PRO-2');
    expect(slugFrom('Céleste  Ember / 3.5mm')).toBe('celeste-ember-3-5mm');
    expect(codeFrom('  --  ')).toBe('');
  });

  it('takes the first free suffix on a collision and stays within the length limit', () => {
    expect(firstFree('KZ-AZ09', new Set(), 64)).toBe('KZ-AZ09');
    expect(firstFree('KZ-AZ09', new Set(['KZ-AZ09', 'KZ-AZ09-2']), 64)).toBe('KZ-AZ09-3');
    const long = 'A'.repeat(64);
    const next = firstFree(long, new Set([long]), 64);
    expect(next).toHaveLength(64);
    expect(next.endsWith('-2')).toBe(true);
  });
});
