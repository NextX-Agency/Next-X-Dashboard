import { describe, expect, it } from 'vitest';
import {
  initialStockLocation,
  locationShortfall,
  onHandAt,
} from '@/components/catalog/location-choice';
import { availableToSell, stockStatus } from '@/lib/stock-rules';

describe('stockStatus with a threshold of two (audit regression)', () => {
  it.each([
    [0, 'out'],
    [1, 'low'],
    [2, 'low'],
    [3, 'available'],
  ] as const)('%i sellable units read %s', (units, status) => {
    expect(stockStatus(units, 2)).toBe(status);
  });

  it('counts an active hold against what is free to sell', () => {
    // Five on hand, all five reserved: nothing left to sell.
    expect(stockStatus(availableToSell(5, 5), 2)).toBe('out');
    // A reservation for the last unit turns Low into Out.
    expect(stockStatus(availableToSell(1, 0), 2)).toBe('low');
    expect(stockStatus(availableToSell(1, 1), 2)).toBe('out');
  });

  it('never shows a negative available figure', () => {
    expect(availableToSell(-3, 0)).toBe(0);
    expect(stockStatus(availableToSell(-3, 0), 2)).toBe('out');
  });
});

describe('stock location choice (audit regression)', () => {
  const locations = [
    { id: 'a', name: 'Commewijne Alkmaar' },
    { id: 'b', name: 'Paramaribo-Noord, Blauwgrond' },
  ];

  it('starts from the filtered location, never a guess', () => {
    expect(initialStockLocation(locations, 'b')).toBe('b');
    expect(initialStockLocation(locations, null)).toBeNull();
    expect(initialStockLocation(locations, 'gone')).toBeNull();
  });

  it('uses the only active location', () => {
    expect(initialStockLocation([{ id: 'x', name: 'Shop' }], null)).toBe('x');
  });

  it('reads zero at a location that holds nothing', () => {
    expect(onHandAt([{ id: 'b', onHand: 5 }], 'a')).toBe(0);
    expect(onHandAt([{ id: 'b', onHand: 5 }], 'b')).toBe(5);
    expect(onHandAt([{ id: 'b', onHand: 5 }], null)).toBeNull();
  });

  it('refuses a removal beyond the location even when the total covers it', () => {
    expect(locationShortfall(-1, 0, 'Commewijne Alkmaar')).toBe(
      'Only 0 at Commewijne Alkmaar, so 1 cannot be removed there.',
    );
    expect(locationShortfall(-1, 1, 'Alkmaar')).toBeNull();
    expect(locationShortfall(3, 0, 'Alkmaar')).toBeNull();
  });
});
