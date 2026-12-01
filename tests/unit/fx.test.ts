import { describe, expect, it } from 'vitest';
import { formatRate, fromBase, isRateStale, normaliseToUsd, parseRate, toBase } from '@/lib/fx';
import { parseMoney } from '@/lib/money';

describe('parseRate', () => {
  it('scales to micro-units exactly', () => {
    expect(parseRate('38.5')).toBe(38_500_000);
    expect(parseRate(38.5)).toBe(38_500_000);
    expect(parseRate('1')).toBe(1_000_000);
  });

  it('rejects zero and nonsense', () => {
    expect(() => parseRate('0')).toThrow(RangeError);
    expect(() => parseRate('abc')).toThrow(TypeError);
  });
});

describe('conversion at the sheet rate of 38.5 SRD per USD', () => {
  const rate = parseRate('38.5');

  it('matches the sheet: 55.00 USD sells for 2117.50 SRD', () => {
    expect(fromBase(parseMoney('55.00'), rate)).toBe(parseMoney('2117.50'));
    expect(toBase(parseMoney('2117.50'), rate)).toBe(parseMoney('55.00'));
  });

  it('matches the sheet: 64.04 USD profit is 2465.54 SRD', () => {
    expect(fromBase(parseMoney('64.04'), rate)).toBe(parseMoney('2465.54'));
  });

  it('never rounds an amount already in the base currency', () => {
    const odd = parseMoney('0.01');
    expect(normaliseToUsd(odd, 'USD', rate)).toBe(odd);
  });

  it('normalises SRD through the recorded rate', () => {
    expect(normaliseToUsd(parseMoney('3850.00'), 'SRD', rate)).toBe(parseMoney('100.00'));
  });

  it('formats for display', () => {
    expect(formatRate(38_500_000)).toBe('38.5000');
  });
});

describe('isRateStale', () => {
  const now = new Date('2026-09-01T00:00:00Z');

  it('flags a rate older than a week', () => {
    expect(isRateStale(new Date('2026-08-20T00:00:00Z'), now)).toBe(true);
    expect(isRateStale(new Date('2026-08-29T00:00:00Z'), now)).toBe(false);
  });
});

describe('decimal comma and ambiguous rates (audit 2026-11-30)', () => {
  it('reads a single comma as the decimal separator', async () => {
    const { parseRate } = await import('@/lib/fx');
    expect(parseRate('38,5')).toBe(38_500_000);
    expect(parseRate(' 38,50 ')).toBe(38_500_000);
  });

  it('refuses a rate with more than one separator instead of guessing', async () => {
    const { parseRate, readRateInput } = await import('@/lib/fx');
    expect(() => parseRate('1,038.5')).toThrow(TypeError);
    expect(() => parseRate('38.5.0')).toThrow(TypeError);
    const reading = readRateInput('1.038,5');
    expect(reading.ok).toBe(false);
    if (!reading.ok) expect(reading.message).toMatch(/one decimal separator/);
  });

  it('reports an empty field separately from a bad one', async () => {
    const { readRateInput } = await import('@/lib/fx');
    expect(readRateInput('  ')).toEqual({ ok: false, empty: true, message: 'Enter the rate.' });
    expect(readRateInput('abc').ok).toBe(false);
    expect(readRateInput('40')).toEqual({ ok: true, micros: 40_000_000 });
  });
});

describe('entered-currency sell prices (audit pricing rule)', () => {
  it('keeps an SRD price fixed while its USD equivalent follows the rate', async () => {
    const { usdListPrice, otherCurrencyAmount } = await import('@/lib/pricing');
    expect(usdListPrice({ currency: 'SRD', amountCents: 250_000 }, 38_500_000)).toBe(6494);
    expect(usdListPrice({ currency: 'SRD', amountCents: 250_000 }, 40_000_000)).toBe(6250);
    expect(usdListPrice({ currency: 'USD', amountCents: 6500 }, null)).toBe(6500);
    expect(otherCurrencyAmount({ currency: 'USD', amountCents: 6500 }, 38_500_000)).toEqual({
      currency: 'SRD',
      amountCents: 250_250,
    });
    expect(
      otherCurrencyAmount({ currency: 'USD', amountCents: 6500 }, 40_000_000).amountCents,
    ).toBe(260_000);
    expect(() => usdListPrice({ currency: 'SRD', amountCents: 100 }, null)).toThrow();
  });
});
