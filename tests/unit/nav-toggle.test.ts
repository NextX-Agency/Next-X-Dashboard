import { describe, expect, it } from 'vitest';
import { isGroupOpen, parseNavToggles, revealCurrentGroup } from '@/lib/nav-toggle';

describe('sidebar group state', () => {
  it('opens the current group and the daily groups when untouched', () => {
    expect(isGroupOpen({}, 'buy', 'buy')).toBe(true);
    expect(isGroupOpen({}, 'stock', 'buy')).toBe(true);
    expect(isGroupOpen({}, 'shop', 'buy')).toBe(false);
  });

  it('reads only boolean toggles from storage', () => {
    expect(parseNavToggles('{"sell":false,"buy":"x"}')).toEqual({ sell: false });
    expect(parseNavToggles('not json')).toEqual({});
    expect(parseNavToggles(null)).toEqual({});
    expect(parseNavToggles('[true]')).toEqual({});
  });

  it('respects a manual choice while staying on the same page', () => {
    expect(isGroupOpen({ sell: false }, 'sell', 'sell')).toBe(false);
    expect(isGroupOpen({ stock: true }, 'stock', 'sell')).toBe(true);
  });

  it('reopens a hand-closed group once you navigate into it', () => {
    const closedByHand = { sell: false, money: true };
    const after = revealCurrentGroup(closedByHand, 'sell');
    expect(isGroupOpen(after, 'sell', 'sell')).toBe(true);
    // Other groups keep what the user chose.
    expect(isGroupOpen(after, 'money', 'sell')).toBe(true);
  });

  it('returns the same object when there is nothing to forget', () => {
    const toggles = { money: true };
    expect(revealCurrentGroup(toggles, 'sell')).toBe(toggles);
    expect(revealCurrentGroup(toggles, undefined)).toBe(toggles);
  });
});
