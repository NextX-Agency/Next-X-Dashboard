import { sql } from 'drizzle-orm';
import { isDatabaseConfigured } from '@/lib/env';
import type { Cents } from '@/lib/money';
import { db } from '../db/client';
import { variantImageSql } from './image-sql';
import { maybe, num, text } from './row';

/**
 * A document (a sale, a purchase order) together with everything it caused —
 * its line items and the ledger entries and stock movements it posted. Kept
 * apart from `lists.ts` (list read models) and `reference.ts` (slow-moving
 * reference data): a document with its consequences is a different shape of
 * thing from either, and one detail page's queries growing here does not
 * erode the boundary those two files each hold.
 */

/* ── Sales ───────────────────────────────────────────────────────────────── */

export type SaleDetail = {
  id: string;
  number: string;
  invoiceNumber: string | null;
  status: 'draft' | 'confirmed' | 'void';
  customerId: string | null;
  sellerId: string | null;
  customerName: string | null;
  currency: 'USD' | 'SRD';
  fxRateMicros: number;
  totalCents: Cents;
  totalUsdCents: Cents;
  discountCents: Cents;
  discountReason: string | null;
  needsReview: boolean;
  reviewReason: string | null;
  cogsCents: Cents;
  grossProfitCents: Cents;
  paymentMethod: string;
  soldAt: string;
  dueAt: string | null;
  notes: string | null;
  items: {
    id: string;
    variantId: string;
    bundleId: string | null;
    bundleName: string | null;
    bundleSku: string | null;
    productId: string;
    productName: string;
    variantName: string;
    sku: string;
    quantity: number;
    quantityReturned: number;
    unitPriceCents: Cents;
    lineTotalCents: Cents;
    unitPriceUsdCents: Cents;
    lineTotalUsdCents: Cents;
    cogsCents: Cents;
    shortfall: number;
    /** The option's current photograph (live catalog, not a snapshot), or null for a placeholder. */
    imageUrl: string | null;
    /** F-6: serials captured at the point of sale, in the order typed. */
    serials: string[];
    components: {
      variantId: string;
      quantityPerBundle: number;
      quantity: number;
      productName: string;
      variantName: string;
      sku: string;
      weightGrams: number;
      cogsCents: Cents;
    }[];
  }[];
  ledgerEntries: {
    id: string;
    direction: 'in' | 'out';
    description: string;
    amountUsdCents: Cents;
    occurredAt: string;
  }[];
  /** Money received against this sale (F-4). `paidCents` is in the currency of
   *  the sale, like `totalCents`; the legacy ledger fallback keeps old direct
   *  receipts truthful until the one-off reconciliation migrates them. */
  payments: {
    id: string;
    amountCents: Cents;
    method: string;
    status: 'confirmed' | 'voided';
    receivedAt: string;
    notes: string | null;
  }[];
  refunds: {
    id: string;
    amountCents: Cents;
    method: string;
    refundedAt: string;
    reason: string;
  }[];
  paidCents: Cents;
  refundedCents: Cents;
  refundableCents: Cents;
  movements: {
    id: string;
    variantId: string;
    sku: string;
    quantity: number;
    valueCents: Cents;
    occurredAt: string;
  }[];
};

export async function getSale(id: string): Promise<SaleDetail | null> {
  if (!isDatabaseConfigured()) return null;

  const [row] = await db.execute<Record<string, string | null>>(sql`
    SELECT
      s.id, s.number, s.invoice_number, s.status::text, s.customer_id, s.seller_id, c.name AS customer_name,
      s.currency::text, s.fx_rate_micros::text,
      s.total_cents::text, s.total_usd_cents::text, s.discount_cents::text,
      s.discount_reason, s.needs_review::text, s.review_reason,
      s.cogs_cents::text, s.gross_profit_cents::text,
      s.payment_method::text, s.sold_at::text, s.due_at::text, s.notes,
      COALESCE((
        SELECT SUM(CASE WHEN l.direction = 'in' THEN l.amount_cents ELSE -l.amount_cents END)
          FROM ledger_entries l
         WHERE l.source_kind = 'sale'
           AND l.source_id = s.id
           AND l.category = 'sales_receipt'
      ), 0)::text AS legacy_paid_cents
      ,COALESCE((
        SELECT SUM(l.amount_cents)
          FROM ledger_entries l
         WHERE l.source_kind = 'sale'
           AND l.source_id = s.id
           AND l.category = 'refund'
           AND l.direction = 'out'
      ), 0)::text AS legacy_refunded_cents
    FROM sales s
    LEFT JOIN customers c ON c.id = s.customer_id
    WHERE s.id = ${id}
    LIMIT 1
  `);

  if (!row) return null;

  const [items, ledgerEntries, movements, payments, serials, refunds, componentRows] =
    await Promise.all([
      db.execute<Record<string, string | null>>(sql`
      SELECT
        si.id, si.variant_id, si.bundle_id, si.bundle_name, si.bundle_sku,
        v.product_id,
        COALESCE(si.product_name_snapshot, p.name) AS product_name,
        COALESCE(si.variant_name_snapshot, v.name) AS variant_name,
        COALESCE(si.sku_snapshot, v.sku) AS sku,
        si.quantity, si.quantity_returned,
        si.unit_price_cents::text, si.line_total_cents::text, si.unit_price_usd_cents::text,
        si.line_total_usd_cents::text, si.cogs_cents::text, si.shortfall,
        ${variantImageSql('si.variant_id', 'v.product_id')} AS image_url
      FROM sale_items si
      JOIN product_variants v ON v.id = si.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE si.sale_id = ${id}
      ORDER BY si.position
    `),
      db.execute<Record<string, string | null>>(sql`
      SELECT id, direction::text, description, amount_usd_cents::text, occurred_at::text
        FROM ledger_entries
       WHERE source_kind = 'sale'
         AND (source_id = ${id}
              OR source_id IN (SELECT id FROM sale_payments WHERE sale_id = ${id})
              OR source_id IN (SELECT id FROM sale_refunds WHERE sale_id = ${id}))
       ORDER BY occurred_at, seq
    `),
      db.execute<Record<string, string | null>>(sql`
      SELECT m.id, m.variant_id, v.sku, m.quantity, m.value_cents::text, m.occurred_at::text
        FROM inventory_movements m
        JOIN product_variants v ON v.id = m.variant_id
       WHERE m.source_kind = 'sale' AND m.source_id = ${id}
       ORDER BY m.occurred_at, m.seq
    `),
      db.execute<Record<string, string | null>>(sql`
      SELECT id, amount_cents::text, method::text, status::text, received_at::text, notes
        FROM sale_payments
       WHERE sale_id = ${id}
       ORDER BY received_at, created_at
    `),
      db.execute<Record<string, string | null>>(sql`
      SELECT sale_item_id, serial
        FROM sale_item_serials
       WHERE sale_item_id IN (SELECT id FROM sale_items WHERE sale_id = ${id})
       ORDER BY created_at, serial
    `),
      db.execute<Record<string, string | null>>(sql`
      SELECT id, amount_cents::text, method::text, refunded_at::text, reason
        FROM sale_refunds
       WHERE sale_id = ${id}
      ORDER BY refunded_at, created_at
    `),
      db.execute<Record<string, string | null>>(sql`
      SELECT sale_item_id, variant_id, quantity_per_bundle, quantity,
        product_name, variant_name, sku, weight_grams, cogs_cents::text
      FROM sale_item_components
      WHERE sale_item_id IN (SELECT id FROM sale_items WHERE sale_id = ${id})
      ORDER BY created_at
    `),
    ]);

  const serialsByLine = new Map<string, string[]>();
  for (const row of serials) {
    const lineId = text(row.sale_item_id);
    const existing = serialsByLine.get(lineId);
    if (existing) existing.push(text(row.serial));
    else serialsByLine.set(lineId, [text(row.serial)]);
  }
  const componentRowsSafe: Record<string, string | null>[] = componentRows ?? [];
  const componentsByLine = new Map<string, Record<string, string | null>[]>();
  for (const component of componentRowsSafe) {
    const lineId = text(component.sale_item_id);
    componentsByLine.set(lineId, [...(componentsByLine.get(lineId) ?? []), component]);
  }

  return {
    id: text(row.id),
    number: text(row.number),
    invoiceNumber: maybe(row.invoice_number),
    status: text(row.status) as SaleDetail['status'],
    customerId: maybe(row.customer_id),
    sellerId: maybe(row.seller_id),
    customerName: maybe(row.customer_name),
    currency: text(row.currency, 'USD') as SaleDetail['currency'],
    fxRateMicros: num(row.fx_rate_micros, 1_000_000),
    totalCents: num(row.total_cents),
    totalUsdCents: num(row.total_usd_cents),
    discountCents: num(row.discount_cents),
    discountReason: maybe(row.discount_reason),
    needsReview: text(row.needs_review) === 'true',
    reviewReason: maybe(row.review_reason),
    cogsCents: num(row.cogs_cents),
    grossProfitCents: num(row.gross_profit_cents),
    paymentMethod: text(row.payment_method),
    soldAt: text(row.sold_at),
    dueAt: maybe(row.due_at),
    notes: maybe(row.notes),
    items: items.map((item) => ({
      id: text(item.id),
      variantId: text(item.variant_id),
      bundleId: maybe(item.bundle_id),
      bundleName: maybe(item.bundle_name),
      bundleSku: maybe(item.bundle_sku),
      productId: text(item.product_id),
      productName: text(item.product_name),
      variantName: text(item.variant_name),
      sku: text(item.sku),
      quantity: num(item.quantity),
      quantityReturned: num(item.quantity_returned),
      unitPriceCents: num(item.unit_price_cents),
      lineTotalCents: num(item.line_total_cents),
      unitPriceUsdCents: num(item.unit_price_usd_cents),
      lineTotalUsdCents: num(item.line_total_usd_cents),
      cogsCents: num(item.cogs_cents),
      shortfall: num(item.shortfall),
      imageUrl: maybe(item.image_url),
      serials: serialsByLine.get(text(item.id)) ?? [],
      components: (componentsByLine.get(text(item.id)) ?? []).map((component) => ({
        variantId: text(component.variant_id),
        quantityPerBundle: num(component.quantity_per_bundle),
        quantity: num(component.quantity),
        productName: text(component.product_name),
        variantName: text(component.variant_name),
        sku: text(component.sku),
        weightGrams: num(component.weight_grams),
        cogsCents: num(component.cogs_cents),
      })),
    })),
    ledgerEntries: ledgerEntries.map((entry) => ({
      id: text(entry.id),
      direction: text(entry.direction) as 'in' | 'out',
      description: text(entry.description),
      amountUsdCents: num(entry.amount_usd_cents),
      occurredAt: text(entry.occurred_at),
    })),
    payments: payments.map((payment) => ({
      id: text(payment.id),
      amountCents: num(payment.amount_cents),
      method: text(payment.method),
      status: text(payment.status, 'confirmed') as 'confirmed' | 'voided',
      receivedAt: text(payment.received_at),
      notes: maybe(payment.notes),
    })),
    paidCents:
      payments.reduce(
        (total, payment) =>
          payment.status === 'confirmed' ? total + num(payment.amount_cents) : total,
        0,
      ) + num(row.legacy_paid_cents),
    refundedCents:
      refunds.reduce((total, refund) => total + num(refund.amount_cents), 0) +
      num(row.legacy_refunded_cents),
    refundableCents: Math.max(
      0,
      payments.reduce(
        (total, payment) =>
          payment.status === 'confirmed' ? total + num(payment.amount_cents) : total,
        0,
      ) +
        num(row.legacy_paid_cents) -
        refunds.reduce((total, refund) => total + num(refund.amount_cents), 0) -
        num(row.legacy_refunded_cents),
    ),
    refunds: refunds.map((refund) => ({
      id: text(refund.id),
      amountCents: num(refund.amount_cents),
      method: text(refund.method),
      refundedAt: text(refund.refunded_at),
      reason: text(refund.reason),
    })),
    movements: movements.map((movement) => ({
      id: text(movement.id),
      variantId: text(movement.variant_id),
      sku: text(movement.sku),
      quantity: num(movement.quantity),
      valueCents: num(movement.value_cents),
      occurredAt: text(movement.occurred_at),
    })),
  };
}

export type OrderDetail = SaleDetail & {
  orderStatus: 'draft' | 'confirmed' | 'ready' | 'completed' | 'cancelled';
  source: 'manual' | 'pos' | 'web' | 'whatsapp' | 'messenger';
  storefrontId: string | null;
  storefrontName: string | null;
  locationId: string | null;
  fulfillment: {
    id: string;
    type: 'pickup' | 'delivery';
    status: 'pending' | 'ready' | 'fulfilled' | 'cancelled';
    locationId: string;
    scheduledFor: string | null;
    deliveryAddress: string | null;
    notes: string | null;
  } | null;
  /** Readable name of the order's location (fulfillment location first). */
  locationName: string | null;
  reservations: {
    id: string;
    orderItemId: string;
    variantId: string;
    /** "Product · Option", the exact thing to pick. */
    label: string;
    sku: string;
    locationId: string;
    locationName: string;
    quantity: number;
    status: 'active' | 'released' | 'consumed';
  }[];
};

export async function getOrder(id: string): Promise<OrderDetail | null> {
  if (!isDatabaseConfigured()) return null;
  const sale = await getSale(id);
  if (!sale) return null;

  const [header] = await db.execute<Record<string, string | null>>(sql`
    SELECT s.workflow_status::text, s.source::text, s.storefront_id,
           sf.name AS storefront_name, s.location_id,
           COALESCE(fl.name, sl.name) AS location_name
      FROM sales s
      LEFT JOIN storefronts sf ON sf.id = s.storefront_id
      LEFT JOIN locations sl ON sl.id = s.location_id
      LEFT JOIN order_fulfillments f ON f.order_id = s.id
      LEFT JOIN locations fl ON fl.id = f.location_id
     WHERE s.id = ${id} AND s.number LIKE 'ORD-%'
     LIMIT 1
  `);
  if (!header) return null;

  const [fulfillmentRows, reservationRows] = await Promise.all([
    db.execute<Record<string, string | null>>(sql`
      SELECT id, type::text, status::text, location_id, scheduled_for::text,
             delivery_address, notes
        FROM order_fulfillments
       WHERE order_id = ${id}
       LIMIT 1
    `),
    db.execute<Record<string, string | null>>(sql`
      SELECT r.id, r.order_item_id, r.variant_id, r.location_id, r.quantity::text, r.status::text,
             p.name AS product_name, v.name AS variant_name, v.sku, l.name AS location_name
        FROM inventory_reservations r
        JOIN product_variants v ON v.id = r.variant_id
        JOIN products p ON p.id = v.product_id
        LEFT JOIN locations l ON l.id = r.location_id
       WHERE r.order_id = ${id}
       ORDER BY r.created_at, r.id
    `),
  ]);
  const fulfillment = fulfillmentRows[0];
  return {
    ...sale,
    orderStatus: text(header.workflow_status, 'draft') as OrderDetail['orderStatus'],
    source: text(header.source, 'manual') as OrderDetail['source'],
    storefrontId: maybe(header.storefront_id),
    storefrontName: maybe(header.storefront_name),
    locationId: maybe(header.location_id),
    locationName: maybe(header.location_name),
    fulfillment: fulfillment
      ? {
          id: text(fulfillment.id),
          type: text(fulfillment.type, 'pickup') as NonNullable<
            OrderDetail['fulfillment']
          >['type'],
          status: text(fulfillment.status, 'pending') as NonNullable<
            OrderDetail['fulfillment']
          >['status'],
          locationId: text(fulfillment.location_id),
          scheduledFor: maybe(fulfillment.scheduled_for),
          deliveryAddress: maybe(fulfillment.delivery_address),
          notes: maybe(fulfillment.notes),
        }
      : null,
    reservations: reservationRows.map((reservation) => ({
      id: text(reservation.id),
      orderItemId: text(reservation.order_item_id),
      variantId: text(reservation.variant_id),
      label: `${text(reservation.product_name)} · ${text(reservation.variant_name)}`,
      sku: text(reservation.sku),
      locationId: text(reservation.location_id),
      locationName: text(reservation.location_name, 'Unknown location'),
      quantity: num(reservation.quantity),
      status: text(
        reservation.status,
        'active',
      ) as OrderDetail['reservations'][number]['status'],
    })),
  };
}

/** Orders that are still open (draft, confirmed, ready), grouped by customer, newest first. */
export async function listOpenOrdersByCustomer(): Promise<
  Record<string, { id: string; number: string; status: string }[]>
> {
  if (!isDatabaseConfigured()) return {};
  const rows = await db.execute<Record<string, string | null>>(sql`
    SELECT s.id, s.number, s.customer_id, s.workflow_status::text AS status
      FROM sales s
     WHERE s.number LIKE 'ORD-%'
       AND s.customer_id IS NOT NULL
       AND s.workflow_status IN ('draft', 'confirmed', 'ready')
     ORDER BY s.created_at DESC
     LIMIT 500
  `);
  const grouped: Record<string, { id: string; number: string; status: string }[]> = {};
  for (const row of rows) {
    const key = text(row.customer_id);
    const list = grouped[key] ?? [];
    list.push({
      id: text(row.id),
      number: text(row.number),
      status: humaniseStatus(text(row.status)),
    });
    grouped[key] = list;
  }
  return grouped;
}

function humaniseStatus(status: string): string {
  return status === 'draft' ? 'enquiry, not confirmed' : status;
}

/* ── Purchase orders ─────────────────────────────────────────────────────── */

export type PurchaseOrderDetail = {
  id: string;
  number: string;
  status: 'draft' | 'ordered' | 'shipped' | 'received' | 'cancelled';
  supplierId: string | null;
  supplierName: string | null;
  currency: 'USD' | 'SRD';
  fxRateMicros: number;
  taxCents: Cents;
  cardFeeCents: Cents;
  deliveryCents: Cents;
  shippingCents: Cents;
  shippingTaxCents: Cents;
  orderedAt: string | null;
  expectedAt: string | null;
  receivedAt: string | null;
  reference: string | null;
  notes: string | null;
  items: {
    id: string;
    variantId: string;
    productId: string;
    productName: string;
    variantName: string;
    sku: string;
    quantity: number;
    quantityReceived: number;
    weightGrams: number;
    subtotalCents: Cents;
    overheadCents: Cents;
    shippingOverheadCents: Cents;
    landedCostCents: Cents;
    imageUrl: string | null;
  }[];
  ledgerEntries: {
    id: string;
    direction: 'in' | 'out';
    description: string;
    amountUsdCents: Cents;
    occurredAt: string;
  }[];
  movements: {
    id: string;
    variantId: string;
    sku: string;
    quantity: number;
    valueCents: Cents;
    occurredAt: string;
  }[];
  /** Money paid to the supplier (F-9). Derived, never stored on the order. */
  paidCents: Cents;
  refundedCents: Cents;
  refundableCents: Cents;
  payments: {
    id: string;
    amountCents: Cents;
    method: string;
    paidAt: string;
    notes: string | null;
  }[];
  refunds: {
    id: string;
    amountCents: Cents;
    method: string;
    refundedAt: string;
    reason: string;
  }[];
};

export async function getPurchaseOrder(id: string): Promise<PurchaseOrderDetail | null> {
  if (!isDatabaseConfigured()) return null;

  const [row] = await db.execute<Record<string, string | null>>(sql`
    SELECT
      o.id, o.number, o.status::text, o.supplier_id, s.name AS supplier_name,
      o.currency::text, o.fx_rate_micros::text,
      o.tax_cents::text, o.card_fee_cents::text, o.delivery_cents::text,
      o.shipping_cents::text, o.shipping_tax_cents::text,
      o.ordered_at::text, o.expected_at::text, o.received_at::text,
      o.reference, o.notes,
      (
        COALESCE((SELECT SUM(pp.amount_cents) FROM purchase_order_payments pp
                   WHERE pp.purchase_order_id = o.id), 0)
        + COALESCE((
            SELECT SUM(CASE WHEN l.direction = 'out' THEN l.amount_cents ELSE -l.amount_cents END)
              FROM ledger_entries l
             WHERE l.source_kind = 'purchase_order'
               AND l.source_id = o.id
               AND l.category = 'purchase'
          ), 0)
        - COALESCE((SELECT SUM(pr.amount_cents) FROM purchase_order_refunds pr
                   WHERE pr.purchase_order_id = o.id), 0)
        - COALESCE((
            SELECT SUM(l.amount_cents)
              FROM ledger_entries l
             WHERE l.source_kind = 'purchase_order'
               AND l.source_id = o.id
               AND l.category = 'refund'
               AND l.direction = 'in'
          ), 0)
      )::text AS paid_cents
      ,(
        COALESCE((
          SELECT SUM(l.amount_cents)
            FROM ledger_entries l
           WHERE l.source_kind = 'purchase_order'
             AND l.source_id = o.id
             AND l.category = 'refund'
             AND l.direction = 'in'
        ), 0)
       )::text AS legacy_refunded_cents
    FROM purchase_orders o
    LEFT JOIN suppliers s ON s.id = o.supplier_id
    WHERE o.id = ${id}
    LIMIT 1
  `);

  if (!row) return null;

  const [items, ledgerEntries, movements, payments, refunds] = await Promise.all([
    db.execute<Record<string, string | null>>(sql`
      SELECT
        i.id, i.variant_id, v.product_id, p.name AS product_name,
        v.name AS variant_name, v.sku,
        i.quantity, i.quantity_received, i.weight_grams,
        i.subtotal_cents::text, i.overhead_cents::text, i.shipping_overhead_cents::text,
        i.landed_cost_cents::text,
        ${variantImageSql('i.variant_id', 'v.product_id')} AS image_url
      FROM purchase_order_items i
      JOIN product_variants v ON v.id = i.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE i.purchase_order_id = ${id}
      ORDER BY i.position
    `),
    db.execute<Record<string, string | null>>(sql`
      SELECT id, direction::text, description, amount_usd_cents::text, occurred_at::text
        FROM ledger_entries
       WHERE source_kind = 'purchase_order'
         AND (source_id = ${id}
              OR source_id IN (SELECT id FROM purchase_order_payments WHERE purchase_order_id = ${id})
              OR source_id IN (SELECT id FROM purchase_order_refunds WHERE purchase_order_id = ${id}))
       ORDER BY occurred_at, seq
    `),
    db.execute<Record<string, string | null>>(sql`
      SELECT m.id, m.variant_id, v.sku, m.quantity, m.value_cents::text, m.occurred_at::text
        FROM inventory_movements m
        JOIN product_variants v ON v.id = m.variant_id
       WHERE m.source_kind = 'purchase_order' AND m.source_id = ${id}
       ORDER BY m.occurred_at, m.seq
    `),
    db.execute<Record<string, string | null>>(sql`
      SELECT id, amount_cents::text, method::text, paid_at::text, notes
        FROM purchase_order_payments
       WHERE purchase_order_id = ${id}
       ORDER BY paid_at, created_at
    `),
    db.execute<Record<string, string | null>>(sql`
      SELECT id, amount_cents::text, method::text, refunded_at::text, reason
        FROM purchase_order_refunds
       WHERE purchase_order_id = ${id}
       ORDER BY refunded_at, created_at
    `),
  ]);

  return {
    id: text(row.id),
    number: text(row.number),
    status: text(row.status) as PurchaseOrderDetail['status'],
    supplierId: maybe(row.supplier_id),
    supplierName: maybe(row.supplier_name),
    currency: text(row.currency, 'USD') as PurchaseOrderDetail['currency'],
    fxRateMicros: num(row.fx_rate_micros, 1_000_000),
    taxCents: num(row.tax_cents),
    cardFeeCents: num(row.card_fee_cents),
    deliveryCents: num(row.delivery_cents),
    shippingCents: num(row.shipping_cents),
    shippingTaxCents: num(row.shipping_tax_cents),
    orderedAt: maybe(row.ordered_at),
    expectedAt: maybe(row.expected_at),
    receivedAt: maybe(row.received_at),
    reference: maybe(row.reference),
    notes: maybe(row.notes),
    items: items.map((item) => ({
      id: text(item.id),
      variantId: text(item.variant_id),
      productId: text(item.product_id),
      productName: text(item.product_name),
      variantName: text(item.variant_name),
      sku: text(item.sku),
      quantity: num(item.quantity),
      quantityReceived: num(item.quantity_received),
      weightGrams: num(item.weight_grams),
      subtotalCents: num(item.subtotal_cents),
      overheadCents: num(item.overhead_cents),
      shippingOverheadCents: num(item.shipping_overhead_cents),
      landedCostCents: num(item.landed_cost_cents),
      imageUrl: maybe(item.image_url),
    })),
    paidCents: num(row.paid_cents),
    refundedCents:
      refunds.reduce((total, refund) => total + num(refund.amount_cents), 0) +
      num(row.legacy_refunded_cents),
    refundableCents: Math.max(0, num(row.paid_cents)),
    ledgerEntries: ledgerEntries.map((entry) => ({
      id: text(entry.id),
      direction: text(entry.direction) as 'in' | 'out',
      description: text(entry.description),
      amountUsdCents: num(entry.amount_usd_cents),
      occurredAt: text(entry.occurred_at),
    })),
    movements: movements.map((movement) => ({
      id: text(movement.id),
      variantId: text(movement.variant_id),
      sku: text(movement.sku),
      quantity: num(movement.quantity),
      valueCents: num(movement.value_cents),
      occurredAt: text(movement.occurred_at),
    })),
    payments: payments.map((payment) => ({
      id: text(payment.id),
      amountCents: num(payment.amount_cents),
      method: text(payment.method),
      paidAt: text(payment.paid_at),
      notes: maybe(payment.notes),
    })),
    refunds: refunds.map((refund) => ({
      id: text(refund.id),
      amountCents: num(refund.amount_cents),
      method: text(refund.method),
      refundedAt: text(refund.refunded_at),
      reason: text(refund.reason),
    })),
  };
}
