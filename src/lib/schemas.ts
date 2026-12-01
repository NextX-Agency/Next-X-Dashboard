import { z } from 'zod';
import { EXPENSE_CLASSIFICATIONS } from './expense-classification';
import { parseRate } from './fx';
import { parseMoney } from './money';
import {
  normaliseAssetUrl,
  normaliseClockTime,
  normaliseInstagram,
  normalisePhone,
  PUBLIC_COPY_LIMITS,
} from './settings-fields';
import { isStorefrontDomain, normalizeStorefrontDomain } from './storefront-domain';

/**
 * Validation, shared by the forms and the Server Actions that receive them.
 *
 * Money arrives from a form as a string and leaves these schemas as integer
 * cents. Doing the conversion here rather than in each action means there is
 * exactly one place a decimal becomes an integer, and no action can forget.
 */

/** A user-typed amount, coerced to minor units. Rejects nonsense loudly. */
export const moneyInput = z
  .string()
  .trim()
  .transform((value, ctx) => {
    try {
      return parseMoney(value === '' ? '0' : value);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Enter an amount like 29.55' });
      return z.NEVER;
    }
  })
  .refine((cents) => cents >= 0, 'Cannot be negative');

/** Money that must be greater than zero. */
export const positiveMoney = moneyInput.refine((cents) => cents > 0, {
  message: 'Must be more than zero',
});

export const rateInput = z
  .string()
  .trim()
  .transform((value, ctx) => {
    try {
      return parseRate(value);
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a rate like 38.50 or 38,50 (one decimal separator)',
      });
      return z.NEVER;
    }
  });

/** A date from an `<input type="date">`, read as UTC midnight so the same
 *  string means the same day regardless of who is looking at it. */
export const dateInput = z
  .string()
  .trim()
  .min(1, 'Pick a date')
  .transform((value, ctx) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      ctx.addIssue({ code: 'custom', message: 'Not a valid date' });
      return z.NEVER;
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      ctx.addIssue({ code: 'custom', message: 'Not a valid date' });
      return z.NEVER;
    }
    return parsed;
  });

export const quantity = z.coerce
  .number()
  .int('Whole units only')
  .positive('Must be at least 1');

export const uuid = z.string().uuid('Not a valid reference');
export const optionalUuid = z
  .union([uuid, z.literal(''), z.null()])
  .transform((value) => (value === '' || value === null ? null : value));

const shortText = z.string().trim().min(1, 'Required').max(200);
const optionalText = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((value) => (value === '' ? undefined : value));

/** Optional text that must pass `normalise` when present; empty means "not set". */
function optionalNormalised(
  normalise: (value: string) => string | null,
  message: string,
  max = 200,
) {
  return z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .optional()
    .transform((value, ctx) => {
      if (!value) return undefined;
      const cleaned = normalise(value);
      if (cleaned === null) {
        ctx.addIssue({ code: 'custom', message });
        return z.NEVER;
      }
      return cleaned;
    });
}

function limitedText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .optional()
    .transform((value) => (value === '' ? undefined : value));
}

export const currency = z.enum(['USD', 'SRD']);
export const paymentMethod = z.enum(['cash', 'bank_transfer', 'card', 'other']);
export const orderSource = z.enum(['manual', 'pos', 'web', 'whatsapp', 'messenger']);
export const fulfillmentType = z.enum(['pickup', 'delivery']);
export const storefrontStatus = z.enum(['draft', 'active', 'inactive']);

const storefrontSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Required')
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase words separated by hyphens');

const storefrontDomain = z
  .union([z.string().trim().max(253), z.literal('')])
  .transform((value) => normalizeStorefrontDomain(value) ?? undefined)
  .refine((value) => value === undefined || isStorefrontDomain(value), {
    message: 'Enter a hostname such as shop-nextx.com, without a protocol.',
  });

export const storefrontSchema = z.object({
  name: shortText,
  slug: storefrontSlug,
  domain: storefrontDomain.optional(),
  status: storefrontStatus.default('draft'),
  defaultCurrency: currency.default('USD'),
  defaultLocale: z.string().trim().min(2).max(20).default('en-SR'),
  defaultPriceListId: optionalUuid.optional(),
  allowPickup: z.boolean().default(false),
  allowDelivery: z.boolean().default(false),
});

export const storefrontUpdateSchema = storefrontSchema.extend({ id: uuid });
export const storefrontProductSchema = z.object({
  storefrontId: uuid,
  productId: uuid,
  visible: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1_000_000).default(0),
  featured: z.boolean().default(false),
  titleOverride: optionalText,
  descriptionOverride: optionalText,
  slugOverride: storefrontSlug.optional(),
});
export const storefrontProductBulkSchema = z.object({
  storefrontId: uuid,
  productIds: z.array(uuid).min(1).max(500),
  visible: z.boolean(),
});
export const storefrontLocationsSchema = z.object({
  storefrontId: uuid,
  locationIds: z.array(uuid).max(100),
});
export const storefrontPriceListSchema = z.object({
  storefrontId: uuid,
  priceListId: uuid,
});
export const priceListSchema = z.object({
  name: shortText,
  currency: currency,
  active: z.boolean().default(true),
});
export const priceListUpdateSchema = priceListSchema.extend({ id: uuid });
export const priceListItemSchema = z.object({
  priceListId: uuid,
  variantId: uuid,
  amountCents: positiveMoney,
});

/* ── Catalog ─────────────────────────────────────────────────────────────── */

export const variantSchema = z.object({
  id: uuid.optional(),
  name: shortText,
  /** Blank: generated on the server when Business setup allows it, kept as is for an existing variant. */
  sku: z.string().trim().max(64).default(''),
  /** The sell price as typed, in `priceCurrency` (USD unless the business prices in SRD too). */
  listPriceCents: moneyInput,
  priceCurrency: z.enum(['USD', 'SRD']).default('USD'),
  referenceCostCents: moneyInput,
  weightGrams: z.coerce.number().int().min(0).max(10_000_000).default(0),
  isStrategic: z.boolean().default(false),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  barcode: optionalText,
  attributes: z
    .record(z.string().trim().min(1).max(80), z.string().trim().min(1).max(160))
    .default({}),
});

const stringList = z.array(z.string().trim().min(1).max(240)).max(30).default([]);
export const compatibilitySchema = z.object({
  platforms: stringList,
  protocols: stringList,
  ecosystems: stringList,
});
export const buyerRequirementsSchema = z.object({
  hubRequired: z.boolean().optional(),
  hubName: optionalText,
  appRequired: z.boolean().optional(),
  appName: optionalText,
  accountRequired: z.boolean().optional(),
  wifiRequired: z.boolean().optional(),
  wifiBands: stringList,
  subscription: z.enum(['none', 'optional', 'required']).optional(),
  subscriptionNotes: optionalText,
  indoorOutdoor: z.enum(['indoor', 'outdoor', 'indoor-outdoor']).optional(),
  powerSource: optionalText,
  batteryType: optionalText,
  neutralWireRequired: z.boolean().optional(),
  installationNotes: optionalText,
  regionalNotes: optionalText,
});

export const productSchema = z
  .object({
    /** Blank: made from the name on the server (see `resolveProductHandles`). */
    code: z
      .string()
      .trim()
      .max(64)
      .regex(/^(?:[A-Za-z0-9][A-Za-z0-9-]*)?$/, 'Letters, numbers and hyphens only')
      .default(''),
    name: shortText,
    slug: z
      .string()
      .trim()
      .max(120)
      .regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/, 'Lowercase words separated by hyphens')
      .default(''),
    categoryId: optionalUuid,
    supplierId: optionalUuid,
    brandId: optionalUuid,
    sourceUrl: z
      .union([z.string().trim().url('Not a valid URL'), z.literal('')])
      .transform((value) => (value === '' ? undefined : value))
      .optional(),
    summary: optionalText,
    description: optionalText,
    specs: z
      .record(z.string().trim().min(1).max(100), z.string().trim().min(1).max(500))
      .default({}),
    modelNumber: optionalText,
    keyFeatures: stringList,
    bestFor: stringList,
    compatibility: compatibilitySchema.default({
      platforms: [],
      protocols: [],
      ecosystems: [],
    }),
    buyerRequirements: buyerRequirementsSchema.optional(),
    boxContents: stringList,
    nextlyTake: optionalText,
    faqItems: z
      .array(z.object({ question: shortText, answer: z.string().trim().min(1).max(2000) }))
      .max(20)
      .default([]),
    featured: z.boolean().default(false),
    featuredPosition: z.coerce.number().int().min(0).nullable().optional(),
    newUntil: z
      .union([dateInput, z.literal('')])
      .transform((value) => (value === '' ? undefined : value))
      .optional(),
    showWhenOutOfStock: z.boolean().default(true),
    restockNotificationsEnabled: z.boolean().default(false),
    status: z.enum(['draft', 'active', 'archived']),
    /** F-6: months of cover from the day of sale. 0 means no warranty; the
     *  upper bound only stops a typo becoming a century. */
    warrantyMonths: z.coerce.number().int().min(0).max(600).default(0),
    catalogPublished: z.boolean(),
    notes: optionalText,
    variants: z.array(variantSchema).min(1, 'A product needs at least one variant'),
  })
  .superRefine((value, ctx) => {
    const defaults = value.variants.filter((variant) => variant.isDefault);
    if (defaults.length > 1)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['variants'],
        message: 'Choose only one default variant.',
      });
    if (defaults.some((variant) => !variant.isActive))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['variants'],
        message: 'The default variant must be active.',
      });
  });

export const restockRequestSchema = z.object({
  productId: uuid,
  variantId: optionalUuid,
  name: optionalText,
  contact: z.string().trim().min(3, 'Enter a WhatsApp number or email').max(200),
  channel: z.enum(['whatsapp', 'email']),
  /** Hidden field. Legitimate forms leave it empty; basic bots often do not. */
  website: z.string().max(0).optional(),
});
export const restockRequestStatusSchema = z.object({
  id: uuid,
  status: z.enum(['waiting', 'contacted', 'converted', 'cancelled']),
});
export type RestockRequestStatus = z.infer<typeof restockRequestStatusSchema>['status'];

export const productRelationshipSchema = z
  .object({
    productId: uuid,
    relatedProductId: uuid,
    relationshipType: z.enum([
      'accessory',
      'works_with',
      'alternative',
      'cheaper_alternative',
      'premium_alternative',
      'required_accessory',
    ]),
    position: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .refine((value) => value.productId !== value.relatedProductId, {
    message: 'A product cannot relate to itself.',
    path: ['relatedProductId'],
  });

export const storefrontCollectionSchema = z.object({
  name: shortText,
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: optionalText,
  imageUrl: z
    .union([z.string().trim().url(), z.literal('')])
    .transform((value) => value || undefined)
    .optional(),
  active: z.boolean().default(true),
  homepageVisible: z.boolean().default(false),
  position: z.coerce.number().int().min(0).max(10_000).default(0),
});
export const storefrontCollectionProductSchema = z.object({
  collectionId: uuid,
  productId: uuid,
  position: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const categorySchema = z.object({
  name: shortText,
  slug: z
    .string()
    .trim()
    .min(1, 'Required')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase words separated by hyphens'),
  description: optionalText,
  storefrontDescription: optionalText,
  imageUrl: z
    .union([z.string().trim().url('Not a valid URL'), z.literal('')])
    .transform((value) => value || undefined)
    .optional(),
  position: z.coerce.number().int().min(0).max(10_000).optional(),
  showInStorefrontNav: z.boolean().default(true),
  featured: z.boolean().default(false),
});

export const brandSchema = z.object({
  name: shortText,
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase words separated by hyphens'),
  website: z
    .union([z.string().trim().url('Not a valid URL'), z.literal('')])
    .transform((value) => value || undefined)
    .optional(),
  description: optionalText,
  active: z.boolean().default(true),
});

export const supplierSchema = z.object({
  name: shortText,
  kind: z.enum(['amazon', 'aliexpress', 'other']),
  website: z
    .union([z.string().trim().url('Not a valid URL'), z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .optional(),
  notes: optionalText,
  leadTimeDays: z.coerce.number().int().min(1).max(365).default(28),
});

export const bundleComponentSchema = z.object({
  variantId: uuid,
  quantity,
});

export const bundleSchema = z
  .object({
    /** Blank: generated on the server when Business setup allows it, kept as is for an existing variant. */
    sku: z.string().trim().max(64).default(''),
    name: shortText,
    description: optionalText,
    slug: z
      .union([
        z
          .string()
          .trim()
          .max(120)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase words separated by hyphens'),
        z.literal(''),
      ])
      .transform((value) => value || undefined)
      .optional(),
    summary: optionalText,
    storefrontImageUrl: z
      .union([z.string().trim().url('Not a valid URL'), z.literal('')])
      .transform((value) => value || undefined)
      .optional(),
    bestFor: stringList,
    compatibilityNotes: optionalText,
    nextlyTake: optionalText,
    seoTitle: optionalText,
    seoDescription: optionalText,
    catalogPublished: z.boolean().default(false),
    featured: z.boolean().default(false),
    position: z.coerce.number().int().min(0).max(10_000).default(0),
    priceCents: moneyInput,
    components: z.array(bundleComponentSchema).min(1, 'Add at least one component'),
  })
  .superRefine((value, ctx) => {
    if (value.catalogPublished && !value.slug)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['slug'],
        message: 'A public bundle needs a slug.',
      });
  });

export const customerSchema = z.object({
  name: shortText,
  phone: optionalText,
  email: z
    .union([z.string().trim().email('Not a valid email'), z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .optional(),
  addressLine: optionalText,
  city: optionalText,
  notes: optionalText,
});

/* ── Procurement ─────────────────────────────────────────────────────────── */

export const purchaseOrderItemSchema = z.object({
  variantId: uuid,
  quantity,
  subtotalCents: moneyInput,
});

export const purchaseOrderSchema = z.object({
  supplierId: optionalUuid,
  orderedAt: dateInput,
  expectedAt: z
    .union([dateInput, z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .optional(),
  reference: optionalText,
  notes: optionalText,
  taxCents: moneyInput,
  cardFeeCents: moneyInput,
  deliveryCents: moneyInput,
  shippingCents: moneyInput,
  shippingTaxCents: moneyInput,
  items: z.array(purchaseOrderItemSchema).min(1, 'Add at least one item'),
});

export const receivePurchaseOrderSchema = z.object({
  id: uuid,
  receivedAt: dateInput,
  /** Record the payment as a purchase_order_payment (F-9). Usually yes; off
   *  when the payment was already recorded by hand. */
  postPayment: z.boolean().default(true),
  paymentMethod,
});

/** Money paid to a supplier against a purchase order (F-9). Mirrors
 *  salePaymentSchema: amounts are always entered by hand, so unlike receiving
 *  the whole order in one go there is no default to prefill. */
export const purchaseOrderPaymentSchema = z.object({
  orderId: uuid,
  amountCents: positiveMoney,
  /** Stable across a client retry so the same payment cannot post twice. */
  idempotencyKey: uuid.optional(),
  paidAt: z
    .union([dateInput, z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .optional(),
  paymentMethod,
  walletId: optionalUuid.optional(),
  notes: optionalText,
});

/** A supplier refund against money already paid on a purchase order. */
export const purchaseOrderRefundSchema = z.object({
  orderId: uuid,
  amountCents: positiveMoney,
  refundedAt: z
    .union([dateInput, z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .optional(),
  paymentMethod,
  walletId: optionalUuid.optional(),
  reason: z.string().trim().min(3, 'Say why the supplier refunded the money').max(500),
  idempotencyKey: uuid.optional(),
});

/* ── Sales ───────────────────────────────────────────────────────────────── */

/**
 * Serial numbers captured on a sale line (F-6).
 *
 * A serial is whatever the manufacturer printed — 8 to 30 characters would be
 * presumptuous, so only the obvious nonsense is rejected. The client sends an
 * array; blank entries are dropped here rather than rejected, because the
 * input is a newline-separated textarea and a trailing Enter is normal
 * typing, not a mistake worth an error toast. Duplicates within a line are
 * folded away for the same reason.
 */
const serialList = z
  .array(z.string().trim().min(1).max(64))
  .default([])
  .transform((serials) => [...new Set(serials)]);

/**
 * Sane ceilings for a sale line. Without them a typo ("1000000000" units) is
 * valid until the database rejects the integer, and what staff then see is
 * "Something went wrong". 100,000 units and 10 million per unit are far beyond
 * anything NextX sells and keep `unit x quantity` far below 2^53.
 */
export const MAX_LINE_QUANTITY = 100_000;
export const MAX_UNIT_PRICE_CENTS = 1_000_000_000;
export const MAX_DOCUMENT_CENTS = 100_000_000_000;

export const lineQuantity = z.coerce
  .number({ error: 'Enter the number of units' })
  .int('Whole units only')
  .min(1, 'Must be at least 1')
  .max(
    MAX_LINE_QUANTITY,
    `At most ${MAX_LINE_QUANTITY.toLocaleString('en-US')} units per line`,
  );

export const unitPriceInput = positiveMoney.refine((cents) => cents <= MAX_UNIT_PRICE_CENTS, {
  message: 'That price is unrealistically high — check the decimal point',
});

const boundedMoney = moneyInput.refine((cents) => cents <= MAX_DOCUMENT_CENTS, {
  message: 'That amount is unrealistically high — check the decimal point',
});

export const saleItemSchema = z
  .object({
    variantId: uuid,
    bundleId: optionalUuid,
    quantity: lineQuantity,
    unitPriceCents: unitPriceInput,
    serials: serialList,
  })
  .refine((item) => item.serials.length <= item.quantity, {
    message: 'More serial numbers than units',
    path: ['serials'],
  });

/**
 * A document-level discount (F-2).
 *
 * Stored in the currency of the sale and kept separate from the line prices,
 * so a haggle does not erase what the product normally sells for. The reason
 * is optional free text — "rounded down", "bundle", "damaged box" are all
 * real and none deserve an enum someone has to maintain.
 */
export const saleSchema = z
  .object({
    customerId: optionalUuid,
    sellerId: optionalUuid,
    soldAt: dateInput.refine((date) => date <= new Date(), {
      message: 'A sale cannot be dated in the future',
    }),
    currency,
    paymentMethod,
    notes: optionalText,
    discountCents: boundedMoney.default(0),
    discountReason: optionalText,
    /** Wallet the payment lands in. Empty means "the wallet matching the
     *  method", resolved server-side; sent explicitly when the cashier picks. */
    walletId: optionalUuid.optional(),
    /** Stable across a retry or double click: the same key never creates a
     *  second sale. Generated once per form instance. */
    idempotencyKey: uuid.optional(),
    /** Draft records the intent without moving stock, cash or margin. */
    confirm: z.boolean().default(true),
    /** On a confirmed sale, whether the money arrived with it (the default —
     *  today's behaviour) or is expected later. "Later" posts no receipt: the
     *  balance sits as receivable until each payment banks its own. See F-4. */
    paidInFull: z.boolean().default(true),
    /** With `paidInFull: false`, part of the total may still have been paid on
     *  the spot (a deposit). It is recorded as a payment rather than skipped —
     *  the money is in hand and the ledger must say so. Clamped to the total
     *  by the action; never trusted to be well-formed here because the total
     *  is computed from the items, not typed. */
    paidNowCents: boundedMoney.default(0),
    /** Owner only, confirmed sales only: sell units that open orders have reserved. Without it the
     *  action refuses a sale that would leave a confirmed order unable to complete. */
    allowReservedStock: z.boolean().default(false),
    items: z
      .array(saleItemSchema)
      .min(1, 'Add at least one item')
      .max(100, 'At most 100 lines'),
  })
  .refine((sale) => sale.discountCents >= 0, {
    message: 'A discount cannot be negative — raise the unit price instead',
    path: ['discountCents'],
  })
  .refine(
    (sale) =>
      sale.discountCents <=
      sale.items.reduce((total, item) => total + item.unitPriceCents * item.quantity, 0),
    {
      message: 'The discount cannot exceed the total of the items',
      path: ['discountCents'],
    },
  )
  .refine((sale) => sale.paidNowCents === 0 || !sale.paidInFull, {
    message: 'A deposit only makes sense when the rest is paid later',
    path: ['paidNowCents'],
  });

/** Money received against a confirmed sale (F-4). */
export const salePaymentSchema = z.object({
  saleId: uuid,
  amountCents: positiveMoney.refine((cents) => cents <= MAX_DOCUMENT_CENTS, {
    message: 'That amount is unrealistically high — check the decimal point',
  }),
  /** Stable across a client retry so the same payment cannot post twice. */
  idempotencyKey: uuid.optional(),
  /** Optional: payments are banked on the day they arrive. An empty date input
   *  means "now", so it is folded to undefined here rather than reaching the
   *  database as a string. */
  receivedAt: z
    .union([dateInput, z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .refine((date) => date === undefined || date <= new Date(), {
      message: 'A payment cannot be dated in the future',
    })
    .optional(),
  paymentMethod,
  walletId: optionalUuid.optional(),
  notes: optionalText,
});

/** A cash refund against money already received on a confirmed sale. */
export const saleRefundSchema = z.object({
  saleId: uuid,
  amountCents: positiveMoney,
  paymentMethod,
  walletId: optionalUuid.optional(),
  refundedAt: z
    .union([dateInput, z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .refine((date) => date === undefined || date <= new Date(), {
      message: 'A refund cannot be dated in the future',
    })
    .optional(),
  reason: z.string().trim().min(3, 'Say why the money was refunded').max(500),
  idempotencyKey: uuid.optional(),
});

/* ── Canonical orders ───────────────────────────────────────────────────── */

export const orderItemSchema = z.object({
  variantId: uuid,
  quantity: lineQuantity,
  unitPriceCents: unitPriceInput,
});

export const orderSchema = z.object({
  customerId: optionalUuid,
  storefrontId: optionalUuid.optional(),
  source: orderSource.default('manual'),
  orderDate: dateInput.refine((date) => date <= new Date(), {
    message: 'An order cannot be dated in the future',
  }),
  currency,
  paymentMethod: paymentMethod.default('cash'),
  locationId: uuid,
  fulfillmentType,
  scheduledFor: z
    .union([dateInput, z.literal('')])
    .transform((value) => (value === '' ? undefined : value))
    .optional(),
  deliveryAddress: optionalText,
  fulfillmentNotes: optionalText,
  notes: optionalText,
  items: z.array(orderItemSchema).min(1, 'Add at least one item').max(100, 'At most 100 lines'),
  /** Stable across a retry or double click: the same key never creates a
   *  second order. */
  idempotencyKey: uuid.optional(),
});

export const orderIdSchema = z.object({ id: uuid });

export const orderPaymentSchema = salePaymentSchema.extend({
  orderId: uuid.optional(),
});

/* ── Finance ─────────────────────────────────────────────────────────────── */

export const expenseSchema = z.object({
  description: shortText,
  vendorName: z.string().trim().min(1, 'Enter a supplier, payee or counterparty').max(160),
  classification: z
    .enum(EXPENSE_CLASSIFICATIONS)
    .refine((value) => value !== 'unclassified', 'Choose a financial classification'),
  receiptNumber: z.string().trim().max(120).optional(),
  categoryId: optionalUuid,
  occurredAt: dateInput,
  currency,
  amountCents: positiveMoney,
  paymentMethod,
  walletId: optionalUuid.optional(),
  locationId: optionalUuid.optional(),
  storefrontId: optionalUuid.optional(),
  notes: optionalText,
  /** Expenses are cash leaving the business, so they post to the ledger too. */
  postToLedger: z.boolean().default(true),
});

export const recurringExpenseSchema = z.object({
  name: shortText,
  vendorName: shortText,
  currency,
  amountCents: positiveMoney,
  cadence: z.enum(['monthly', 'weekly', 'quarterly', 'yearly']),
  anchorDay: z.coerce.number().int().min(1).max(31),
  walletId: optionalUuid,
  locationId: optionalUuid,
  categoryId: optionalUuid,
  nextRunOn: dateInput,
  isActive: z.boolean().default(true),
  autoPost: z.boolean().default(true),
  amountIsEstimated: z.boolean().default(false),
  anchorDayIsEstimated: z.boolean().default(false),
});

export const ledgerEntrySchema = z
  .object({
    direction: z.enum(['in', 'out']),
    // Receipts, refunds, purchases and running costs are posted by their own
    // documents (a sale payment, a purchase order, an expense). Letting a
    // person type them here is how the cash ledger drifts from the paperwork.
    category: z.enum(['owner_contribution', 'owner_draw', 'other']),
    description: shortText,
    occurredAt: dateInput.refine((date) => date <= new Date(), {
      message: 'A cash movement cannot be dated in the future',
    }),
    currency,
    amountCents: positiveMoney.refine((cents) => cents <= MAX_DOCUMENT_CENTS, {
      message: 'That amount is unrealistically high — check the decimal point',
    }),
    paymentMethod,
    walletId: optionalUuid.optional(),
    locationId: optionalUuid.optional(),
    storefrontId: optionalUuid.optional(),
    memberId: optionalUuid,
    notes: optionalText,
  })
  .refine(
    (value) => !['owner_contribution', 'owner_draw'].includes(value.category) || value.memberId,
    { message: 'Choose which owner this belongs to', path: ['memberId'] },
  );

export const fxRateSchema = z.object({
  rate: rateInput,
  effectiveFrom: dateInput,
  note: optionalText,
  /** Needed when the new rate differs a lot from the current one. */
  confirmLargeChange: z.boolean().default(false),
});

export const settingsSchema = z.object({
  businessName: shortText,
  displayCurrency: currency,
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000),
  quoteValidityDays: z.coerce.number().int().min(1).max(365),
  defaultPaymentDays: z.coerce.number().int().min(0).max(365),
  weeklyPurchaseBudgetCents: z
    .union([moneyInput, z.literal('')])
    .optional()
    .transform((value) => (value === '' || value === undefined ? null : value)),
  reviewHorizonDays: z.coerce.number().int().min(1).max(90),
  safetyStockDays: z.coerce.number().int().min(0).max(365),
  defaultSupplierLeadTimeDays: z.coerce.number().int().min(1).max(365),
  targetBundleMarginBp: z.coerce.number().int().min(0).max(9900),
  defaultBundleDiscountBp: z.coerce.number().int().min(0).max(9900),
  // Business identity (F-3). Optional free text — an invoice prints whatever
  // is filled in. `whatsapp` is stored as typed; the click-to-chat link strips
  // non-digits at render time so a spaced or dashed number still works.
  legalName: optionalText,
  addressLine: optionalText,
  city: optionalText,
  phone: optionalNormalised(
    normalisePhone,
    'Enter a phone number such as 8123456 or +597 812 3456',
    40,
  ),
  whatsapp: optionalNormalised(
    normalisePhone,
    'Enter the WhatsApp number such as 8123456 or +597 812 3456. Digits only, with the country code if it is not Suriname',
    40,
  ),
  email: z
    .union([z.literal(''), z.string().trim().max(200).email('Not a valid email address')])
    .optional()
    .transform((value) => (value ? value.toLowerCase() : undefined)),
  taxId: optionalText,
  logoUrl: optionalNormalised(
    normaliseAssetUrl,
    'Use a secure https:// image address, or a path starting with /',
    500,
  ),
  invoiceFooter: optionalText,
  // Storefront footer (P0-10). Free text so the business can phrase hours and
  // handle however it likes; the footer only renders what is filled in.
  instagram: optionalNormalised(
    normaliseInstagram,
    'Enter the Instagram handle, for example nextx.sr (letters, numbers, dots and underscores)',
    120,
  ),
  openingHours: limitedText(PUBLIC_COPY_LIMITS.openingHours),
  pickupEnabled: z.boolean().default(false),
  pickupLabel: optionalText,
  pickupDetails: optionalText,
  sameDayPickupEnabled: z.boolean().default(false),
  pickupCutoffTime: optionalNormalised(
    normaliseClockTime,
    'Use 24-hour time such as 15:30',
    10,
  ),
  deliveryEnabled: z.boolean().default(false),
  deliveryDetails: optionalText,
  deliveryAreas: optionalText,
  deliveryFeeDisplay: optionalText,
  deliveryEstimateDisplay: optionalText,
  paymentMethods: z
    .array(z.object({ name: shortText, details: optionalText }))
    .max(10)
    .default([]),
  announcement: limitedText(PUBLIC_COPY_LIMITS.announcement),
  heroTitle: limitedText(PUBLIC_COPY_LIMITS.heroTitle),
  heroBody: limitedText(PUBLIC_COPY_LIMITS.heroBody),
  supportTitle: limitedText(PUBLIC_COPY_LIMITS.supportTitle),
  supportBody: limitedText(PUBLIC_COPY_LIMITS.supportBody),
  defaultNewArrivalDays: z.coerce.number().int().min(1).max(365).default(30),
  homepageAvailableNowEnabled: z.boolean().default(true),
  homepageAvailableNowLimit: z.coerce.number().int().min(1).max(24).default(6),
  homepageFeaturedBundlesEnabled: z.boolean().default(true),
  homepageFeaturedBundlesLimit: z.coerce.number().int().min(1).max(24).default(3),
  homepageJustArrivedEnabled: z.boolean().default(true),
  homepageJustArrivedLimit: z.coerce.number().int().min(1).max(24).default(4),
  homepageComingNextEnabled: z.boolean().default(true),
  homepageComingNextLimit: z.coerce.number().int().min(1).max(24).default(4),
});

export const memberSchema = z.object({
  fullName: shortText,
  email: z.string().trim().email('Not a valid email'),
  role: z.enum(['owner', 'staff', 'viewer']),
  isPrincipal: z.boolean().default(false),
});

/* ── Quote requests (F-5) ────────────────────────────────────────────────── */

export const quoteCreateSchema = z.object({
  requestId: uuid,
  variantId: uuid,
  unitPriceCents: positiveMoney,
  discountCents: moneyInput.default(0),
  notes: optionalText,
});

/** Submitted by a signed-out visitor from a product page. Deliberately
 *  strict-but-simple: name and a way to reach them required, free text capped
 *  so a bot cannot store an essay, quantity sane. Nothing here touches money —
 *  a request is a question, not an order. */
export const quoteRequestSchema = z.object({
  name: z.string().trim().min(1, 'Tell us who is asking').max(120),
  /** Phone or email, as typed. Not validated either way: the storefront asks
   *  for one field and a visitor answering with a WhatsApp number must not be
   *  rejected for it. */
  contact: z.string().trim().min(1, 'Give us a phone number or email').max(200),
  productId: optionalUuid,
  quantity: z.coerce.number().int().min(1).max(9_999).default(1),
  details: z
    .string()
    .trim()
    .max(2_000)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
});

const quoteRequestStatuses = ['new', 'contacted', 'converted', 'declined', 'archived'] as const;

export type QuoteRequestStatus = (typeof quoteRequestStatuses)[number];

/** An owner/staff moving a request along its pipeline. `converted` is set only
 *  by the convert action itself — the list offers the other three. */
export const quoteRequestStatusSchema = z.object({
  id: uuid,
  status: z.enum(['new', 'contacted', 'declined', 'archived']),
});

/** Fields an owner or staff member may correct after a visitor submits a
 * request. Conversion remains a separate action because it creates a sale. */
export const quoteRequestUpdateSchema = quoteRequestSchema.extend({ id: uuid });

/** Turning a request into a draft sale (F-5). The visitor asked about a
 *  product; an owner decides which colourway was actually quoted and at what
 *  price, and those two choices are the only things this form needs — the
 *  quantity carries over from the request because that is what was asked for. */
export const convertQuoteRequestSchema = z.object({
  id: uuid,
  variantId: uuid,
  unitPriceCents: positiveMoney,
});

export type QuoteRequestInput = z.input<typeof quoteRequestSchema>;
export type ConvertQuoteRequestInput = z.input<typeof convertQuoteRequestSchema>;

/* ── Types ───────────────────────────────────────────────────────────────── */

export type ProductInput = z.input<typeof productSchema>;
export type SaleInput = z.input<typeof saleSchema>;
export type OrderInput = z.input<typeof orderSchema>;
export type SalePaymentInput = z.input<typeof salePaymentSchema>;
export type PurchaseOrderInput = z.input<typeof purchaseOrderSchema>;
export type PurchaseOrderPaymentInput = z.input<typeof purchaseOrderPaymentSchema>;
export type ExpenseInput = z.input<typeof expenseSchema>;
export type LedgerEntryInput = z.input<typeof ledgerEntrySchema>;
export type CustomerInput = z.input<typeof customerSchema>;
