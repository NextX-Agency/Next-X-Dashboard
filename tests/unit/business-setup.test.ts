import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRIMARY_ACTION,
  DEFAULT_SHORTCUTS,
  describeSetupChanges,
  nextStoredSetup,
  parseBusinessSetup,
  presetById,
  primaryAction,
  setupValues,
  toolForPath,
  toolState,
  visibleShortcuts,
} from '@/lib/business-setup';

describe('business setup defaults', () => {
  it('reads an empty stored value as the application default (existing installs unchanged)', () => {
    const setup = parseBusinessSetup({});
    expect(setup.revision).toBe(0);
    expect(setup.shortcuts).toEqual(DEFAULT_SHORTCUTS);
    expect(setup.primaryAction).toBe(DEFAULT_PRIMARY_ACTION);
    expect(toolState(setup, 'quotes')).toBe('shown');
  });

  it('falls back to defaults rather than failing on an unreadable value', () => {
    const setup = parseBusinessSetup({ tools: { quotes: 'exploded' }, shortcuts: 'nope' });
    expect(setup.shortcuts).toEqual(DEFAULT_SHORTCUTS);
    expect(toolState(setup, 'quotes')).toBe('shown');
  });
});

describe('tool states', () => {
  it('never hides a core tool the owner needs to recover', () => {
    expect(
      toolState({ tools: { settings: 'hidden', inventory: 'disabled' } }, 'settings'),
    ).toBe('shown');
    expect(toolState({ tools: { inventory: 'disabled' } }, 'inventory')).toBe('shown');
  });

  it('downgrades "turned off" to hidden for a tool whose entry points are not all guarded', () => {
    expect(toolState({ tools: { wallets: 'disabled' } }, 'wallets')).toBe('hidden');
    expect(toolState({ tools: { quotes: 'disabled' } }, 'quotes')).toBe('disabled');
  });

  it('maps a path to the most specific tool', () => {
    expect(toolForPath('/expenses/recurring')).toBe('recurringExpenses');
    expect(toolForPath('/expenses')).toBe('expenses');
    expect(toolForPath('/quotes/abc')).toBe('quotes');
    expect(toolForPath('/tools')).toBeNull();
  });
});

describe('overview from the setup', () => {
  it('drops shortcuts and the main action for tools that are not shown', () => {
    const values = {
      ...setupValues(parseBusinessSetup({})),
      tools: { pos: 'hidden' as const, orders: 'hidden' as const },
    };
    expect(primaryAction(values)).toBeNull();
    expect(visibleShortcuts(values).map((s) => s.id)).not.toContain('orders');
  });

  it('defaults to NextX Audio: counter first, SKU optional, SRD prices', () => {
    const setup = parseBusinessSetup({});
    expect(setupValues(setup)).toMatchObject({
      ...presetById('nextx-audio').values,
      preset: null,
    });
  });

  it('NextX Audio puts the counter first and changes no tool state', () => {
    const audio = presetById('nextx-audio').values;
    expect(primaryAction(audio)?.id).toBe('quick-sale');
    expect(audio.shortcuts.slice(0, 2)).toEqual(['quick-sale', 'orders']);
    expect(audio.tools).toEqual({});
  });
});

describe('preview and undo', () => {
  it('lists only what changes', () => {
    const before = setupValues(parseBusinessSetup({}));
    const after = { ...before, tools: { quotes: 'disabled' as const } };
    const changes = describeSetupChanges(before, after);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ label: 'Requests', from: 'Shown', to: 'Turned off' });
    expect(changes[0]?.note).toMatch(/stops accepting/);
    expect(describeSetupChanges(before, before)).toEqual([]);
  });

  it('keeps the replaced setup for undo and bumps the revision', () => {
    const current = parseBusinessSetup({});
    const audio = presetById('nextx-audio').values;
    const saved = nextStoredSetup(current, audio, 'Owner', '2026-11-30T12:00:00.000Z');
    expect(saved.revision).toBe(1);
    expect(saved.history[0]?.values.shortcuts).toEqual(DEFAULT_SHORTCUTS);

    const firstHistory = saved.history[0];
    if (!firstHistory) throw new Error('expected history');
    const undone = nextStoredSetup(
      saved,
      firstHistory.values,
      'Owner',
      '2026-11-30T12:05:00.000Z',
      {
        dropLatestHistory: true,
      },
    );
    expect(undone.revision).toBe(2);
    expect(undone.shortcuts).toEqual(DEFAULT_SHORTCUTS);
    expect(undone.history).toHaveLength(0);
  });
});
