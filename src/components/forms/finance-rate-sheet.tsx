'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAction } from 'next-safe-action/hooks';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, FieldRow, Input, Textarea } from '@/components/ui/field';
import { Sheet, SheetSection } from '@/components/ui/sheet';
import { SubmitButton } from '@/components/ui/submit-button';
import { businessDateInput } from '@/lib/business-date';
import { formatDate } from '@/lib/format';
import { assessRateChange, formatRate, fromBase, readRateInput } from '@/lib/fx';
import { formatMoney } from '@/lib/money';
import { createFxRate } from '@/server/actions/finance';

/**
 * The one way to record a USD → SRD rate, used by Exchange rates and Settings alike (audit
 * 2026-11-30, #3), so both read the number the same way and both can confirm a large change.
 *
 * Before anything is saved the sheet shows how it read the input ("38,5" is 38.5000 SRD per USD),
 * what a sample price becomes, and how far it is from the current rate. A rate far from the current
 * one has to be ticked as checked, here and again on the server.
 */
export function FinanceRateSheet({
  currentRate,
  currentEffectiveFrom,
  size = 'md',
  variant = 'primary',
}: {
  /** The latest rate, in micro-units, if any. */
  currentRate: number | null;
  currentEffectiveFrom?: string | null;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary';
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [rate, setRate] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(businessDateInput());
  const [note, setNote] = useState('');
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const formId = useId();

  const reading = readRateInput(rate);
  const assessment = reading.ok ? assessRateChange(currentRate, reading.micros) : null;
  const needsConfirm = assessment?.status === 'large-change';
  const fieldError =
    !reading.ok && !reading.empty
      ? reading.message
      : assessment?.status === 'implausible'
        ? assessment.message
        : (serverMessage ?? undefined);
  const canSubmit =
    reading.ok && assessment?.status !== 'implausible' && (!needsConfirm || confirmed);

  const action = useAction(createFxRate, {
    onSuccess() {
      toast.success('Exchange rate recorded', {
        description: 'Transactions recorded from now on use it. Past ones keep theirs.',
      });
      setOpen(false);
      setRate('');
      setNote('');
      setConfirmed(false);
      setServerMessage(null);
      router.refresh();
    },
    onError: ({ error }) => {
      const message = error.serverError ?? 'Could not record the exchange rate.';
      setServerMessage(message);
      toast.error(message);
    },
  });

  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" /> New rate
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Record exchange rate"
        description="Rates are a dated series. A new rate applies from its date; every past transaction keeps the rate it was recorded with."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton
              form={formId}
              pending={action.isPending}
              disabled={action.isPending || !canSubmit}
            >
              Record rate
            </SubmitButton>
          </>
        }
      >
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit || !reading.ok) return;
            setServerMessage(null);
            action.execute({
              // Send the interpreted figure, so the server stores exactly what was previewed.
              rate: formatRate(reading.micros, 6),
              effectiveFrom,
              note: note || undefined,
              confirmLargeChange: confirmed,
            });
          }}
        >
          <SheetSection title="USD → SRD">
            <p className="text-[12px] text-ink-3">
              {currentRate
                ? `Current rate: 1 USD = SRD ${formatRate(currentRate, 4)}${
                    currentEffectiveFrom ? `, since ${formatDate(currentEffectiveFrom)}` : ''
                  }.`
                : 'No rate is recorded yet. SRD prices cannot be shown until one is.'}
            </p>
            <FieldRow>
              <Field
                label="Rate"
                htmlFor={`${formId}-rate`}
                hint="SRD per USD. A decimal comma is fine."
                required
                {...(fieldError ? { error: fieldError } : {})}
              >
                <Input
                  id={`${formId}-rate`}
                  numeric
                  inputMode="decimal"
                  value={rate}
                  required
                  placeholder="38.50"
                  aria-invalid={fieldError ? true : undefined}
                  onChange={(event) => {
                    setRate(event.target.value);
                    setConfirmed(false);
                    setServerMessage(null);
                  }}
                />
              </Field>
              <Field label="Effective from" htmlFor={`${formId}-date`} required>
                <Input
                  id={`${formId}-date`}
                  type="date"
                  value={effectiveFrom}
                  required
                  onChange={(event) => {
                    setEffectiveFrom(event.target.value);
                    setServerMessage(null);
                  }}
                />
              </Field>
            </FieldRow>
            {reading.ok && assessment?.status !== 'implausible' ? (
              <div
                className="tabular rounded-control border border-line-subtle bg-inset/60 px-3 py-2 text-[13px] text-ink-3"
                aria-live="polite"
              >
                <p className="text-ink">
                  Will save: 1 USD = SRD {formatRate(reading.micros, 4)}
                  {effectiveFrom ? `, from ${formatDate(effectiveFrom)}` : ''}
                </p>
                <p>
                  Example: {formatMoney(6500)} becomes{' '}
                  {formatMoney(fromBase(6500, reading.micros), 'SRD')}
                </p>
              </div>
            ) : null}
            {needsConfirm ? (
              <label className="flex cursor-pointer items-start gap-2 rounded-control border border-warning/40 bg-warning-muted p-3 text-[12px] text-ink-2">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-0.5 size-4 accent-accent"
                />
                <span>
                  {assessment?.message} I have checked it. Every new SRD sale will be booked at
                  this rate.
                </span>
              </label>
            ) : null}
            <Field label="Note" htmlFor={`${formId}-note`} hint="Where the rate came from">
              <Textarea
                id={`${formId}-note`}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Bank board rate, 30 Nov"
              />
            </Field>
          </SheetSection>
        </form>
      </Sheet>
    </>
  );
}
