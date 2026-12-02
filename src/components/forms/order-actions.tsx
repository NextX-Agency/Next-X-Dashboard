'use client';

import { useRouter } from 'next/navigation';
import { useAction } from 'next-safe-action/hooks';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Item, Menu } from '@/components/ui/dropdown-menu';
import { type CurrencyCode, formatMoney } from '@/lib/money';
import { balanceCentsOf } from '@/lib/payment-status';
import {
  cancelOrder,
  completeOrder,
  confirmOrder,
  markOrderReady,
} from '@/server/actions/orders';
import { RecordPaymentSheet } from './row-actions';

export function OrderActions({
  id,
  number,
  status,
  totalCents,
  paidCents,
  currency,
}: {
  id: string;
  number: string;
  status: 'draft' | 'confirmed' | 'ready' | 'completed' | 'cancelled';
  totalCents: number;
  paidCents: number;
  currency: CurrencyCode;
}) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const [paying, setPaying] = useState(false);
  const confirm = useAction(confirmOrder, {
    onSuccess: ({ data }) => {
      toast.success(`${data?.number} confirmed`, { description: 'Stock is reserved.' });
      router.refresh();
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not confirm the order'),
  });
  const ready = useAction(markOrderReady, {
    onSuccess: ({ data }) => {
      toast.success(`${data?.number} marked ready`);
      router.refresh();
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not mark the order ready'),
  });
  const complete = useAction(completeOrder, {
    onSuccess: ({ data }) => {
      toast.success(`${data?.number} completed`, { description: 'Stock left inventory.' });
      router.refresh();
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not complete the order'),
  });
  const cancel = useAction(cancelOrder, {
    onSuccess: ({ data }) => {
      toast.success(`${data?.number} cancelled`);
      setCancelling(false);
      router.refresh();
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not cancel the order'),
  });

  if (status === 'cancelled') return null;
  const balance = balanceCentsOf(totalCents, paidCents);
  return (
    <>
      <Menu>
        {status === 'draft' ? (
          <Item onSelect={() => confirm.execute({ id })}>Confirm and reserve stock</Item>
        ) : null}
        {status === 'confirmed' ? (
          <Item onSelect={() => ready.execute({ id })}>Mark ready</Item>
        ) : null}
        {status === 'confirmed' || status === 'ready' ? (
          <Item onSelect={() => complete.execute({ id })}>Complete order</Item>
        ) : null}
        {balance > 0 && status !== 'draft' ? (
          <Item onSelect={() => setPaying(true)}>Record payment</Item>
        ) : null}
        {status !== 'completed' ? (
          <Item danger onSelect={() => setCancelling(true)}>
            Cancel order
          </Item>
        ) : null}
      </Menu>
      {balance > 0 && status !== 'draft' ? (
        <RecordPaymentSheet
          open={paying}
          onOpenChange={setPaying}
          saleId={id}
          number={number}
          currency={currency}
          balanceCents={balance}
        />
      ) : null}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${number}?`}
        description="The order stays on the books and any active stock reservations are released. An order that has received money must be refunded first."
        confirmLabel="Cancel order"
        pending={cancel.isPending}
        onConfirm={() => cancel.execute({ id })}
      />
    </>
  );
}

type PickLine = {
  id: string;
  label: string;
  sku: string;
  quantity: number;
  locationName: string;
};

const NEXT_STEP: Record<
  'draft' | 'confirmed' | 'ready' | 'completed',
  { title: string; detail: string }
> = {
  draft: {
    title: 'Next: confirm the order',
    detail: 'Confirming reserves the stock below, so it cannot be sold to someone else.',
  },
  confirmed: {
    title: 'Next: pick and pack',
    detail: 'Take exactly these items from the location shown, then mark the order ready.',
  },
  ready: {
    title: 'Next: hand it over',
    detail: 'Completing the order takes the reserved stock out of inventory.',
  },
  completed: { title: 'Completed', detail: 'The stock has left inventory.' },
};

/**
 * The one thing to do next with an order, at the top of its page (audit 2026-11-30, #8): the
 * button that moves it forward, what to pick and from where, and what is still owed. Payment is
 * separate from fulfillment: an order can be completed with a balance, which stays owed.
 */
export function OrderNextStep({
  id,
  number,
  status,
  totalCents,
  paidCents,
  currency,
  locationName,
  pickList,
}: {
  id: string;
  number: string;
  status: 'draft' | 'confirmed' | 'ready' | 'completed' | 'cancelled';
  totalCents: number;
  paidCents: number;
  currency: CurrencyCode;
  locationName: string | null;
  pickList: PickLine[];
}) {
  const router = useRouter();
  const [paying, setPaying] = useState(false);
  const done = (message: string) => {
    toast.success(message);
    router.refresh();
  };
  const fail = (message: string | undefined, fallback: string) =>
    toast.error(message ?? fallback);
  const confirm = useAction(confirmOrder, {
    onSuccess: () => done(`${number} confirmed. Stock is reserved.`),
    onError: ({ error }) => fail(error.serverError, 'Could not confirm the order'),
  });
  const ready = useAction(markOrderReady, {
    onSuccess: () => done(`${number} is ready`),
    onError: ({ error }) => fail(error.serverError, 'Could not mark the order ready'),
  });
  const complete = useAction(completeOrder, {
    onSuccess: () => done(`${number} completed`),
    onError: ({ error }) => fail(error.serverError, 'Could not complete the order'),
  });
  if (status === 'cancelled') return null;
  const balance = balanceCentsOf(totalCents, paidCents);
  const step = NEXT_STEP[status];
  const busy = confirm.isPending || ready.isPending || complete.isPending;
  const activePicks = pickList.filter((line) => line.quantity > 0);
  return (
    <section
      aria-labelledby="order-next-step"
      className="rounded-card border border-accent-border bg-accent-muted/40 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="order-next-step" className="font-semibold text-[15px] text-ink">
            {step.title}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-3">
            {step.detail}
            {locationName && status !== 'completed' ? ` Location: ${locationName}.` : ''}
          </p>
          <p className="tabular mt-1 text-[13px] text-ink-2">
            {balance > 0
              ? `Still to pay: ${formatMoney(balance, currency)} of ${formatMoney(totalCents, currency)}`
              : `Paid in full (${formatMoney(totalCents, currency)})`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {status === 'draft' ? (
            <Button variant="primary" disabled={busy} onClick={() => confirm.execute({ id })}>
              Confirm and reserve stock
            </Button>
          ) : null}
          {status === 'confirmed' ? (
            <Button variant="primary" disabled={busy} onClick={() => ready.execute({ id })}>
              Mark ready
            </Button>
          ) : null}
          {status === 'ready' ? (
            <Button variant="primary" disabled={busy} onClick={() => complete.execute({ id })}>
              Complete order
            </Button>
          ) : null}
          {balance > 0 && status !== 'draft' ? (
            <Button variant="secondary" onClick={() => setPaying(true)}>
              Record payment
            </Button>
          ) : null}
        </div>
      </div>
      {(status === 'confirmed' || status === 'ready') && activePicks.length > 0 ? (
        <ul className="mt-3 divide-y divide-line-subtle rounded-control border border-line-subtle bg-raised">
          {activePicks.map((line) => (
            <li
              key={line.id}
              className="flex flex-wrap items-baseline gap-x-3 px-3 py-2 text-[13px]"
            >
              <span className="tabular font-semibold text-ink">{line.quantity} ×</span>
              {/* A real basis lets the location wrap below on a phone instead of squeezing the name. */}
              <span className="min-w-0 flex-[1_1_10rem] text-ink">
                {line.label}
                <span className="tabular block text-[11.5px] text-ink-4">{line.sku}</span>
              </span>
              <span className="text-ink-3">from {line.locationName}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {balance > 0 && status !== 'draft' ? (
        <RecordPaymentSheet
          open={paying}
          onOpenChange={setPaying}
          saleId={id}
          number={number}
          currency={currency}
          balanceCents={balance}
        />
      ) : null}
    </section>
  );
}
