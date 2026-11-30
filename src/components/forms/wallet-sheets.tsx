'use client';

import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  MoreHorizontal,
  Pencil,
  Plus,
} from 'lucide-react';
import { useAction } from 'next-safe-action/hooks';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Item, Menu } from '@/components/ui/dropdown-menu';
import { Field, FieldRow, Input, Select, Textarea } from '@/components/ui/field';
import { Sheet, SheetSection } from '@/components/ui/sheet';
import { SubmitButton } from '@/components/ui/submit-button';
import { businessDateInput } from '@/lib/business-date';
import { formatMoney } from '@/lib/money';
import {
  createWallet,
  editWallet,
  setWalletActive,
  transferBetweenWallets,
} from '@/server/actions/finance-core';
import type { WalletRow } from '@/server/queries/finance';
import type { LocationOption } from '@/server/queries/pickers';

export function WalletSheet() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('cash');
  const [currency, setCurrency] = useState<'USD' | 'SRD'>('USD');
  const [notes, setNotes] = useState('');
  const formId = useId();
  const action = useAction(createWallet, {
    onSuccess({ data }) {
      toast.success(`${data?.name} created`);
      setOpen(false);
      setName('');
      setNotes('');
      window.location.reload();
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not create wallet'),
  });

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Plus className="size-4" /> New wallet
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="New wallet"
        description="A wallet is a real place money sits. Its balance is derived from the finance ledger."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton form={formId} pending={action.isPending}>
              Create wallet
            </SubmitButton>
          </>
        }
      >
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            action.execute({
              name,
              kind: kind as 'cash' | 'bank_transfer' | 'card' | 'other',
              currency,
              notes: notes || undefined,
            });
          }}
        >
          <SheetSection title="Wallet">
            <Field label="Name" htmlFor={`${formId}-name`} required>
              <Input
                id={`${formId}-name`}
                value={name}
                required
                onChange={(e) => setName(e.target.value)}
                placeholder="Shop cash"
              />
            </Field>
            <FieldRow>
              <Field label="Type" htmlFor={`${formId}-kind`}>
                <Select
                  id={`${formId}-kind`}
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </Select>
              </Field>
              <Field label="Currency" htmlFor={`${formId}-currency`}>
                <Select
                  id={`${formId}-currency`}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'USD' | 'SRD')}
                >
                  <option value="USD">USD</option>
                  <option value="SRD">SRD</option>
                </Select>
              </Field>
            </FieldRow>
            <Field label="Notes" htmlFor={`${formId}-notes`}>
              <Textarea
                id={`${formId}-notes`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </SheetSection>
        </form>
      </Sheet>
    </>
  );
}

export function WalletTransferSheet({ wallets }: { wallets: WalletRow[] }) {
  const [open, setOpen] = useState(false);
  const [sourceWalletId, setSourceWalletId] = useState(
    wallets.find((wallet) => wallet.active)?.id ?? '',
  );
  const [destinationWalletId, setDestinationWalletId] = useState('');
  const [amountCents, setAmountCents] = useState('');
  const [occurredAt, setOccurredAt] = useState(businessDateInput());
  const [note, setNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>();
  const formId = useId();
  const action = useAction(transferBetweenWallets, {
    onSuccess({ data }) {
      if (!data) return;
      toast.success('Wallet transfer posted');
      setOpen(false);
      setIdempotencyKey(undefined);
      window.location.reload();
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not transfer funds'),
  });

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ArrowLeftRight className="size-4" /> Transfer
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Transfer between wallets"
        description="Only same-currency transfers are allowed. The source wallet must have enough derived balance."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton form={formId} pending={action.isPending}>
              Post transfer
            </SubmitButton>
          </>
        }
      >
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            const key = idempotencyKey ?? crypto.randomUUID();
            setIdempotencyKey(key);
            action.execute({
              sourceWalletId,
              destinationWalletId,
              amountCents,
              occurredAt,
              idempotencyKey: key,
              note: note || undefined,
            });
          }}
        >
          <SheetSection title="Movement">
            <FieldRow>
              <Field label="From" htmlFor={`${formId}-source`} required>
                <Select
                  id={`${formId}-source`}
                  value={sourceWalletId}
                  onChange={(e) => setSourceWalletId(e.target.value)}
                >
                  <option value="">Choose wallet</option>
                  {wallets
                    .filter((wallet) => wallet.active)
                    .map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name} · {wallet.currency}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label="To" htmlFor={`${formId}-destination`} required>
                <Select
                  id={`${formId}-destination`}
                  value={destinationWalletId}
                  onChange={(e) => setDestinationWalletId(e.target.value)}
                >
                  <option value="">Choose wallet</option>
                  {wallets
                    .filter((wallet) => wallet.active)
                    .map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name} · {wallet.currency}
                      </option>
                    ))}
                </Select>
              </Field>
            </FieldRow>
            <FieldRow>
              <Field label="Amount" htmlFor={`${formId}-amount`} required>
                <Input
                  id={`${formId}-amount`}
                  numeric
                  inputMode="decimal"
                  value={amountCents}
                  required
                  onChange={(e) => setAmountCents(e.target.value)}
                  placeholder="0.00"
                />
              </Field>
              <Field label="Date" htmlFor={`${formId}-date`} required>
                <Input
                  id={`${formId}-date`}
                  type="date"
                  value={occurredAt}
                  required
                  onChange={(e) => setOccurredAt(e.target.value)}
                />
              </Field>
            </FieldRow>
            <Field label="Note" htmlFor={`${formId}-note`}>
              <Input
                id={`${formId}-note`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Move cash to bank"
              />
            </Field>
          </SheetSection>
        </form>
      </Sheet>
    </>
  );
}

/**
 * Owner controls for one wallet: edit its details, and archive or restore it. Editing never changes
 * its status, and archiving never touches its name, notes or history (audit 2026-11-30, #4).
 */
export function WalletActions({
  wallet,
  locations,
}: {
  wallet: WalletRow;
  locations: LocationOption[];
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const status = useAction(setWalletActive, {
    onSuccess({ data }) {
      toast.success(data?.active ? `${wallet.name} restored` : `${wallet.name} archived`);
      setConfirming(false);
      window.location.reload();
    },
    onError: ({ error }) => {
      setConfirming(false);
      toast.error(error.serverError ?? 'Could not change the wallet status');
    },
  });
  const archiveDescription =
    wallet.balanceCents !== 0
      ? `${wallet.name} still holds ${formatMoney(wallet.balanceCents, wallet.currency)}. Archived wallets keep their balance and history but cannot receive new payments. Transfer the balance out first unless you are sure.`
      : `${wallet.name} will leave new payment choices. Its ${wallet.entryCount} ledger ${wallet.entryCount === 1 ? 'entry stays' : 'entries stay'} readable, and you can restore it at any time.`;
  return (
    <>
      <Menu
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${wallet.name}`}>
            <MoreHorizontal aria-hidden="true" className="size-4" />
          </Button>
        }
      >
        <Item onSelect={() => setEditing(true)}>
          <Pencil aria-hidden="true" className="size-4 text-ink-4" /> Edit wallet
        </Item>
        {wallet.active ? (
          <Item danger onSelect={() => setConfirming(true)}>
            <Archive aria-hidden="true" className="size-4" /> Archive
          </Item>
        ) : (
          <Item onSelect={() => status.execute({ id: wallet.id, active: true })}>
            <ArchiveRestore aria-hidden="true" className="size-4 text-ink-4" /> Restore
          </Item>
        )}
      </Menu>
      {editing ? (
        <WalletEditSheet
          wallet={wallet}
          locations={locations}
          onClose={() => setEditing(false)}
        />
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Archive ${wallet.name}?`}
        description={archiveDescription}
        confirmLabel={wallet.balanceCents !== 0 ? 'Archive with balance' : 'Archive'}
        pending={status.isPending}
        onConfirm={() =>
          status.execute({
            id: wallet.id,
            active: false,
            confirmBalance: wallet.balanceCents !== 0,
          })
        }
      />
    </>
  );
}

function WalletEditSheet({
  wallet,
  locations,
  onClose,
}: {
  wallet: WalletRow;
  locations: LocationOption[];
  onClose: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(wallet.name);
  const [kind, setKind] = useState(wallet.kind);
  const [currency, setCurrency] = useState<'USD' | 'SRD'>(wallet.currency as 'USD' | 'SRD');
  const [locationId, setLocationId] = useState(wallet.locationId ?? '');
  const [notes, setNotes] = useState(wallet.notes ?? '');
  const used = wallet.entryCount > 0;
  const action = useAction(editWallet, {
    onSuccess() {
      toast.success(`${name} saved`);
      onClose();
      window.location.reload();
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not save the wallet'),
  });
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Edit wallet"
      description="Changes the wallet's details only. Its balance comes from the ledger and its status from Archive or Restore."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <SubmitButton form={formId} pending={action.isPending}>
            Save wallet
          </SubmitButton>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          action.execute({
            id: wallet.id,
            name,
            kind: kind as 'cash' | 'bank_transfer' | 'card' | 'other',
            currency,
            locationId: locationId || null,
            notes: notes || undefined,
          });
        }}
      >
        <SheetSection title="Wallet">
          <Field label="Name" htmlFor={`${formId}-name`} required>
            <Input
              id={`${formId}-name`}
              value={name}
              required
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <FieldRow>
            <Field label="Type" htmlFor={`${formId}-kind`}>
              <Select
                id={`${formId}-kind`}
                value={kind}
                onChange={(event) => setKind(event.target.value)}
              >
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field
              label="Currency"
              htmlFor={`${formId}-currency`}
              {...(used ? { hint: 'Fixed: the wallet already has ledger entries' } : {})}
            >
              <Select
                id={`${formId}-currency`}
                value={currency}
                disabled={used}
                onChange={(event) => setCurrency(event.target.value as 'USD' | 'SRD')}
              >
                <option value="USD">USD</option>
                <option value="SRD">SRD</option>
              </Select>
            </Field>
          </FieldRow>
          <Field label="Location" htmlFor={`${formId}-location`}>
            <Select
              id={`${formId}-location`}
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
            >
              <option value="">All locations</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Notes" htmlFor={`${formId}-notes`}>
            <Textarea
              id={`${formId}-notes`}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </SheetSection>
      </form>
    </Sheet>
  );
}
