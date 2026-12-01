import { z } from 'zod';

/**
 * Business setup: which tools a business uses, what its team sees first, and the presets that give
 * a starting point (audit 2026-11-30, #5 and the first-release checklist).
 *
 * Pure and shared by the server (validation, enforcement) and the browser (navigation, preview), so
 * the sidebar, phone tabs, command palette, Overview, direct routes and server actions all read the
 * same rule.
 *
 * Three states per tool:
 * - **shown**: in navigation, shortcuts and search, as before.
 * - **hidden**: out of everyday links and jump suggestions. Still reachable by direct link and from
 *   Business setup's list of all tools, and everything it does keeps working.
 * - **disabled**: new work for the tool stops (forms, server actions, public entry points, scheduled
 *   jobs). History stays readable and exports keep working. Only tools whose new-work entry points are
 *   all guarded can be disabled; everything else can only be hidden.
 *
 * An empty stored setup means "the application default": every tool shown and the original Overview,
 * so an existing installation looks exactly as before until an owner applies a change.
 */

export const TOOL_STATES = ['shown', 'hidden', 'disabled'] as const;
export type ToolState = (typeof TOOL_STATES)[number];

export type ToolDefinition = {
  id: string;
  label: string;
  /** Route prefixes that belong to the tool (navigation hrefs first). */
  routes: string[];
  /** Kept reachable always, never hidden: the owner needs it to recover from a bad setup. */
  core?: boolean;
  /** True only where every entry point that creates new work checks the setup. */
  canDisable?: boolean;
  /** What disabling stops, said in the preview. */
  disableEffect?: string;
};

export const TOOLS = [
  { id: 'overview', label: 'Overview', routes: ['/dashboard'], core: true },
  { id: 'pos', label: 'Quick sale', routes: ['/pos'] },
  { id: 'sales', label: 'Sales', routes: ['/sales'] },
  { id: 'orders', label: 'Orders', routes: ['/orders'] },
  { id: 'customers', label: 'Customers', routes: ['/customers'] },
  {
    id: 'quotes',
    label: 'Requests',
    routes: ['/quotes'],
    canDisable: true,
    disableEffect:
      'The shop stops accepting new quote requests and staff cannot start quotes from requests. Existing requests stay readable and can still be closed.',
  },
  { id: 'items', label: 'Products', routes: ['/items'], core: true },
  { id: 'bundles', label: 'Bundles', routes: ['/bundles'] },
  { id: 'categories', label: 'Categories', routes: ['/categories'] },
  { id: 'priceLists', label: 'Price lists', routes: ['/price-lists'] },
  { id: 'inventory', label: 'Inventory', routes: ['/inventory'], core: true },
  {
    id: 'reorder',
    label: 'Reorder advice',
    routes: ['/reorder'],
    canDisable: true,
    disableEffect:
      'The nightly reorder run stops and no new advice or draft purchase orders are created from it. Past runs stay readable.',
  },
  { id: 'suppliers', label: 'Suppliers', routes: ['/suppliers'] },
  { id: 'purchaseOrders', label: 'Purchase orders', routes: ['/purchase-orders'] },
  { id: 'finance', label: 'Finance', routes: ['/finance'] },
  { id: 'ledger', label: 'Cash ledger', routes: ['/ledger'] },
  { id: 'wallets', label: 'Wallets', routes: ['/wallets'] },
  { id: 'invoices', label: 'Invoices', routes: ['/invoices'] },
  { id: 'obligations', label: 'Obligations', routes: ['/obligations'] },
  { id: 'expenses', label: 'Expenses', routes: ['/expenses'] },
  {
    id: 'recurringExpenses',
    label: 'Recurring expenses',
    routes: ['/expenses/recurring'],
    canDisable: true,
    disableEffect:
      'Scheduled expenses stop posting automatically and no schedule can be created or changed. Expenses already posted are untouched.',
  },
  {
    id: 'commissions',
    label: 'Commissions',
    routes: ['/commissions'],
    canDisable: true,
    disableEffect:
      'Seller profiles and commission rates can no longer be created or changed. Commissions already earned can still be paid out, and the history stays readable.',
  },
  { id: 'exchangeRates', label: 'Exchange rates', routes: ['/exchange-rates'], core: true },
  { id: 'reconciliation', label: 'Reconciliation', routes: ['/reconciliation'] },
  { id: 'reports', label: 'Reports', routes: ['/reports'] },
  { id: 'activity', label: 'Activity log', routes: ['/activity'], core: true },
  { id: 'owners', label: 'Owners', routes: ['/owners'] },
  { id: 'storefront', label: 'Storefront', routes: ['/storefront'] },
  { id: 'storefronts', label: 'Storefronts', routes: ['/storefronts'] },
  { id: 'settings', label: 'Settings', routes: ['/settings'], core: true },
] as const satisfies readonly ToolDefinition[];

export type ToolId = (typeof TOOLS)[number]['id'];
export const TOOL_IDS = TOOLS.map((tool) => tool.id) as [ToolId, ...ToolId[]];

const TOOL_BY_ID = new Map<string, ToolDefinition>(TOOLS.map((tool) => [tool.id, tool]));
export function toolDefinition(id: ToolId): ToolDefinition {
  return TOOL_BY_ID.get(id) as ToolDefinition;
}

/**
 * The tool a path belongs to: the longest matching route prefix, so `/expenses/recurring` is
 * Recurring expenses rather than Expenses.
 */
export function toolForPath(pathname: string): ToolId | null {
  let best: { id: ToolId; length: number } | null = null;
  for (const tool of TOOLS) {
    for (const route of tool.routes) {
      if (pathname === route || pathname.startsWith(`${route}/`)) {
        if (!best || route.length > best.length) best = { id: tool.id, length: route.length };
      }
    }
  }
  return best?.id ?? null;
}

/* ── Overview shortcuts ─────────────────────────────────────────────────── */

export type ShortcutDefinition = {
  id: string;
  title: string;
  hint: string;
  href: string;
  tool: ToolId;
};

export const SHORTCUTS = [
  {
    id: 'quick-sale',
    title: 'Quick sale',
    hint: 'Pick, pay, send the receipt',
    href: '/pos',
    tool: 'pos',
  },
  {
    id: 'orders',
    title: 'Orders',
    hint: 'Confirm, collect, fulfil',
    href: '/orders',
    tool: 'orders',
  },
  {
    id: 'products',
    title: 'Products',
    hint: 'Find, edit, publish',
    href: '/items',
    tool: 'items',
  },
  {
    id: 'add-product',
    title: 'Add product',
    hint: 'A new product, saved as a draft',
    href: '/items/new',
    tool: 'items',
  },
  {
    id: 'inventory',
    title: 'Inventory',
    hint: 'Available, low and out',
    href: '/inventory',
    tool: 'inventory',
  },
  {
    id: 'count-stock',
    title: 'Count stock',
    hint: 'Count and reconcile',
    href: '/inventory/count',
    tool: 'inventory',
  },
  {
    id: 'full-sale',
    title: 'Full sale form',
    hint: 'Dates, deposits, drafts',
    href: '/sales/new',
    tool: 'sales',
  },
  {
    id: 'log-expense',
    title: 'Log expense',
    hint: 'Money that went out',
    href: '/expenses?new=1',
    tool: 'expenses',
  },
  {
    id: 'requests',
    title: 'Requests',
    hint: 'Quote requests from the shop',
    href: '/quotes',
    tool: 'quotes',
  },
  {
    id: 'customers',
    title: 'Customers',
    hint: 'Who bought what',
    href: '/customers',
    tool: 'customers',
  },
  {
    id: 'new-purchase-order',
    title: 'New purchase order',
    hint: 'Buy stock from a supplier',
    href: '/purchase-orders/new',
    tool: 'purchaseOrders',
  },
  {
    id: 'reports',
    title: 'Reports',
    hint: 'Profit, margin, FX',
    href: '/reports',
    tool: 'reports',
  },
] as const satisfies readonly ShortcutDefinition[];

export type ShortcutId = (typeof SHORTCUTS)[number]['id'];
const SHORTCUT_IDS = SHORTCUTS.map((shortcut) => shortcut.id) as [ShortcutId, ...ShortcutId[]];
const SHORTCUT_BY_ID = new Map<string, ShortcutDefinition>(SHORTCUTS.map((s) => [s.id, s]));
export function shortcutDefinition(id: ShortcutId): ShortcutDefinition {
  return SHORTCUT_BY_ID.get(id) as ShortcutDefinition;
}

/** The Overview as it was before Business setup existed. */
export const DEFAULT_SHORTCUTS: ShortcutId[] = [
  'quick-sale',
  'full-sale',
  'count-stock',
  'log-expense',
  'orders',
  'products',
];
export const DEFAULT_PRIMARY_ACTION: ShortcutId = 'new-purchase-order';
export const MAX_SHORTCUTS = 6;

/* ── The stored setup ───────────────────────────────────────────────────── */

export const PRESET_IDS = ['nextx-audio', 'general-retail'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

const toolsSchema = z.partialRecord(z.enum(TOOL_IDS), z.enum(TOOL_STATES));

/**
 * How products are entered (audit 2026-11-30, #6). Defaults keep the original form: every option
 * needs a typed SKU and every field is in view.
 */
export const catalogSetupSchema = z.object({
  /** When false, a blank SKU is generated on the server (and kept stable afterwards). */
  skuRequired: z.boolean().default(true),
  /** Name, category and sell price first; supplier, cost, weight and shop copy under Advanced. */
  quickEntry: z.boolean().default(false),
  /** Staff may type a sell price in SRD as well as USD (the SRD amount then stays fixed). */
  srdPrices: z.boolean().default(false),
  /**
   * Named fields on every product option, stored as option attributes and searched at the counter:
   * connector and tuning for audio, size and colour for apparel. Empty keeps the free-form list.
   */
  optionAttributes: z
    .array(z.string().trim().min(1).max(40))
    .max(8)
    .default([])
    .transform((names) => [...new Set(names)]),
});
export type CatalogSetup = z.infer<typeof catalogSetupSchema>;
export const DEFAULT_CATALOG_SETUP: CatalogSetup = {
  skuRequired: true,
  quickEntry: false,
  srdPrices: false,
  optionAttributes: [],
};

export const businessSetupValuesSchema = z.object({
  /** The preset this setup started from, for the record only; the values below are what apply. */
  preset: z.enum(PRESET_IDS).nullable().default(null),
  tools: toolsSchema.default({}),
  catalog: catalogSetupSchema.default(DEFAULT_CATALOG_SETUP),
  primaryAction: z.enum(SHORTCUT_IDS).default(DEFAULT_PRIMARY_ACTION),
  shortcuts: z
    .array(z.enum(SHORTCUT_IDS))
    .max(MAX_SHORTCUTS)
    .default(DEFAULT_SHORTCUTS)
    .transform((ids) => [...new Set(ids)]),
});
export type BusinessSetupValues = z.infer<typeof businessSetupValuesSchema>;

const historyEntrySchema = z.object({
  values: businessSetupValuesSchema,
  savedAt: z.string(),
  savedBy: z.string().nullable(),
});
export type BusinessSetupHistoryEntry = z.infer<typeof historyEntrySchema>;

export const storedBusinessSetupSchema = businessSetupValuesSchema.extend({
  /** Bumped on every save; a save based on an older revision is refused, never merged silently. */
  revision: z.number().int().min(0).default(0),
  savedAt: z.string().nullable().default(null),
  savedBy: z.string().nullable().default(null),
  /** The setups this one replaced, newest first, for undo. */
  history: z.array(historyEntrySchema).max(10).default([]),
});
export type StoredBusinessSetup = z.infer<typeof storedBusinessSetupSchema>;

export const HISTORY_LIMIT = 10;

/** Read whatever is stored, falling back to the application default rather than failing. */
export function parseBusinessSetup(raw: unknown): StoredBusinessSetup {
  const parsed = storedBusinessSetupSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  // A stored value this build cannot read (an older or newer shape) must not take the dashboard down.
  return storedBusinessSetupSchema.parse({});
}

export function setupValues(setup: StoredBusinessSetup): BusinessSetupValues {
  return {
    preset: setup.preset,
    tools: setup.tools,
    catalog: setup.catalog,
    primaryAction: setup.primaryAction,
    shortcuts: setup.shortcuts,
  };
}

export function toolState(setup: Pick<BusinessSetupValues, 'tools'>, id: ToolId): ToolState {
  const tool = toolDefinition(id);
  const state = setup.tools[id] ?? 'shown';
  if (tool.core) return 'shown';
  if (state === 'disabled' && !tool.canDisable) return 'hidden';
  return state;
}

export const isToolShown = (setup: Pick<BusinessSetupValues, 'tools'>, id: ToolId) =>
  toolState(setup, id) === 'shown';
export const isToolDisabled = (setup: Pick<BusinessSetupValues, 'tools'>, id: ToolId) =>
  toolState(setup, id) === 'disabled';

/** Shortcuts to draw on the Overview: configured order, minus tools that are not shown. */
export function visibleShortcuts(setup: BusinessSetupValues): ShortcutDefinition[] {
  return setup.shortcuts
    .map(shortcutDefinition)
    .filter((shortcut) => isToolShown(setup, shortcut.tool));
}

/** The Overview's header action, or null when its tool is not in use. */
export function primaryAction(setup: BusinessSetupValues): ShortcutDefinition | null {
  const action = shortcutDefinition(setup.primaryAction);
  return isToolShown(setup, action.tool) ? action : null;
}

/* ── Presets ────────────────────────────────────────────────────────────── */

export type Preset = {
  id: PresetId;
  label: string;
  description: string;
  values: BusinessSetupValues;
};

/**
 * Starting points, not locks: applying one shows a preview, and every value stays editable after.
 * Neither preset disables a tool. Turning a workflow off is an owner decision made per tool, with
 * its open work in view.
 */
export const PRESETS: Preset[] = [
  {
    id: 'nextx-audio',
    label: 'NextX Audio',
    description:
      'Counter and pickup first: Quick sale, orders, products and stock lead the Overview. Products are added with a name, category and price; SKU is optional and weight sits under Advanced.',
    values: {
      preset: 'nextx-audio',
      tools: {},
      catalog: {
        skuRequired: false,
        quickEntry: true,
        srdPrices: true,
        optionAttributes: ['Connector', 'Tuning', 'Microphone', 'Cable length'],
      },
      primaryAction: 'quick-sale',
      shortcuts: [
        'quick-sale',
        'orders',
        'products',
        'add-product',
        'count-stock',
        'inventory',
      ],
    },
  },
  {
    id: 'general-retail',
    label: 'General retail',
    description:
      'A single-shop retailer: selling, products and stock first, with a typed SKU on every option. Quote requests, commissions and owner equity are hidden from daily menus.',
    values: {
      preset: 'general-retail',
      catalog: {
        skuRequired: true,
        quickEntry: false,
        srdPrices: false,
        optionAttributes: ['Size', 'Colour'],
      },
      tools: {
        quotes: 'hidden',
        commissions: 'hidden',
        owners: 'hidden',
        storefronts: 'hidden',
      },
      primaryAction: 'quick-sale',
      shortcuts: [
        'quick-sale',
        'products',
        'inventory',
        'count-stock',
        'customers',
        'log-expense',
      ],
    },
  },
];

export function presetById(id: PresetId): Preset {
  return PRESETS.find((preset) => preset.id === id) as Preset;
}

/* ── Preview ────────────────────────────────────────────────────────────── */

export type SetupChange = { label: string; from: string; to: string; note?: string };

const STATE_LABEL: Record<ToolState, string> = {
  shown: 'Shown',
  hidden: 'Hidden',
  disabled: 'Turned off',
};

/** Only what actually changes, in words, for the preview before applying. */
export function describeSetupChanges(
  before: BusinessSetupValues,
  after: BusinessSetupValues,
): SetupChange[] {
  const changes: SetupChange[] = [];
  for (const tool of TOOLS) {
    const from = toolState(before, tool.id);
    const to = toolState(after, tool.id);
    if (from === to) continue;
    changes.push({
      label: tool.label,
      from: STATE_LABEL[from],
      to: STATE_LABEL[to],
      ...(to === 'disabled' && 'disableEffect' in tool ? { note: tool.disableEffect } : {}),
      ...(from === 'disabled' && to !== 'disabled'
        ? { note: 'New work can be started again from its usual places.' }
        : {}),
    });
  }
  if (before.preset !== after.preset && after.preset) {
    changes.push({
      label: 'Starting preset',
      from: before.preset ? presetById(before.preset).label : 'None',
      to: presetById(after.preset).label,
    });
  }
  if (before.catalog.skuRequired !== after.catalog.skuRequired) {
    changes.push({
      label: 'SKU on new products',
      from: before.catalog.skuRequired ? 'Typed by staff' : 'Made automatically when blank',
      to: after.catalog.skuRequired ? 'Typed by staff' : 'Made automatically when blank',
      note: 'Existing SKUs never change.',
    });
  }
  if (before.catalog.quickEntry !== after.catalog.quickEntry) {
    changes.push({
      label: 'Add product form',
      from: before.catalog.quickEntry ? 'Quick entry' : 'Every field in view',
      to: after.catalog.quickEntry ? 'Quick entry' : 'Every field in view',
    });
  }
  if (before.catalog.srdPrices !== after.catalog.srdPrices) {
    changes.push({
      label: 'Sell prices',
      from: before.catalog.srdPrices ? 'USD or SRD' : 'USD only',
      to: after.catalog.srdPrices ? 'USD or SRD' : 'USD only',
      note: 'Existing prices keep their currency and amount.',
    });
  }
  if (before.catalog.optionAttributes.join() !== after.catalog.optionAttributes.join()) {
    changes.push({
      label: 'Option fields',
      from: before.catalog.optionAttributes.join(', ') || 'None',
      to: after.catalog.optionAttributes.join(', ') || 'None',
      note: 'Values already saved on products are kept.',
    });
  }
  if (before.primaryAction !== after.primaryAction) {
    changes.push({
      label: 'Overview main action',
      from: shortcutDefinition(before.primaryAction).title,
      to: shortcutDefinition(after.primaryAction).title,
    });
  }
  const list = (ids: ShortcutId[]) => ids.map((id) => shortcutDefinition(id).title).join(', ');
  if (before.shortcuts.join() !== after.shortcuts.join()) {
    changes.push({
      label: 'Overview shortcuts',
      from: list(before.shortcuts) || 'None',
      to: list(after.shortcuts) || 'None',
    });
  }
  return changes;
}

/** The setup a save produces: values replaced, revision bumped, the old values kept for undo. */
export function nextStoredSetup(
  current: StoredBusinessSetup,
  values: BusinessSetupValues,
  savedBy: string,
  savedAt: string,
  { dropLatestHistory = false }: { dropLatestHistory?: boolean } = {},
): StoredBusinessSetup {
  const history = dropLatestHistory ? current.history.slice(1) : current.history;
  const previous: BusinessSetupHistoryEntry = {
    values: setupValues(current),
    savedAt: current.savedAt ?? savedAt,
    savedBy: current.savedBy,
  };
  return {
    ...values,
    revision: current.revision + 1,
    savedAt,
    savedBy,
    history: dropLatestHistory ? history : [previous, ...history].slice(0, HISTORY_LIMIT),
  };
}
