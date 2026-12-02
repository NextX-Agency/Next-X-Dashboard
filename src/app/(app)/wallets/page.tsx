import { Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import {
  WalletActions,
  WalletSheet,
  WalletTransferSheet,
} from '@/components/forms/wallet-sheets';
import { EmptyState } from '@/components/patterns/empty-state';
import { PageHeader } from '@/components/patterns/page-header';
import { Badge } from '@/components/ui/badge';
import { Money } from '@/components/ui/money';
import { Surface } from '@/components/ui/surface';
import { humanise } from '@/lib/format';
import { getCurrentMember } from '@/server/auth';
import { listWallets, type WalletRow } from '@/server/queries/finance';
import { type LocationOption, listLocationOptions } from '@/server/queries/pickers';

// Staff pages read live, per-member data behind sign-in: blocking routes by design. This opts the
// page out of the development-only instant-navigation validation, as the layout does.
export const instant = false;

export const metadata: Metadata = { title: 'Wallets' };

export default async function WalletsPage() {
  const [wallets, member, locations] = await Promise.all([
    listWallets(),
    getCurrentMember(),
    listLocationOptions(),
  ]);
  const isOwner = member?.role === 'owner';
  const active = wallets.filter((wallet) => wallet.active);
  const archived = wallets.filter((wallet) => !wallet.active);
  return (
    <>
      <PageHeader
        title="Wallets"
        description="Cash, bank and card balances are derived from the append-only finance ledger. Only active wallets are offered for new payments; archived wallets keep their history."
        action={
          <div className="flex flex-wrap gap-2">
            <WalletTransferSheet wallets={wallets} />
            <WalletSheet />
          </div>
        }
      />
      {wallets.length === 0 ? (
        <EmptyState
          Icon={Wallet}
          title="No wallets yet"
          description="Create the places where business money is held before posting new finance movements."
        />
      ) : (
        <>
          {/* One group per currency with its total: "how much SRD do we hold" in one look. */}
          <div className="space-y-6">
            {currenciesByUse(active).map((currency) => {
              const group = active.filter((wallet) => wallet.currency === currency);
              const total = group.reduce((sum, wallet) => sum + wallet.balanceCents, 0);
              return (
                <section key={currency} aria-label={`${currency} wallets`}>
                  <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
                    <h2 className="text-[12px] text-ink-3 uppercase tracking-[0.08em]">
                      {currency}
                    </h2>
                    <span className="text-[12px] text-ink-3">
                      Total <Money cents={total} currency={currency} size="sm" />
                    </span>
                  </div>
                  <WalletGrid wallets={group} isOwner={isOwner} locations={locations} />
                </section>
              );
            })}
          </div>
          {archived.length > 0 ? (
            <details className="mt-6">
              <summary className="cursor-pointer text-[13px] text-ink-2">
                Archived wallets ({archived.length})
              </summary>
              <div className="mt-3">
                <WalletGrid wallets={archived} isOwner={isOwner} locations={locations} />
              </div>
            </details>
          ) : null}
        </>
      )}
      <p className="mt-5 text-[12px] text-ink-4">
        Balances are calculated at read time; no wallet counter can drift from the ledger.
      </p>
    </>
  );
}

function WalletGrid({
  wallets,
  isOwner,
  locations,
}: {
  wallets: WalletRow[];
  isOwner: boolean;
  locations: LocationOption[];
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {wallets.map((wallet) => (
        <Surface key={wallet.id} className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate font-medium text-[14px] text-ink">{wallet.name}</h3>
              <p className="mt-0.5 truncate text-[12px] text-ink-3">
                {humanise(wallet.kind)} · {wallet.locationName ?? 'All locations'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {wallet.active ? null : <Badge tone="neutral">Archived</Badge>}
              {isOwner ? <WalletActions wallet={wallet} locations={locations} /> : null}
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between gap-3">
            <Money cents={wallet.balanceCents} currency={wallet.currency} size="lg" />
            <span className="text-[12px] text-ink-4">
              {wallet.entryCount} {wallet.entryCount === 1 ? 'entry' : 'entries'}
            </span>
          </div>
          {wallet.notes ? (
            <p className="mt-2 line-clamp-3 text-[12px] text-ink-3">{wallet.notes}</p>
          ) : null}
        </Surface>
      ))}
    </div>
  );
}

/** Currencies in order of use, busiest first, so the money the shop actually handles leads. */
function currenciesByUse(wallets: WalletRow[]): WalletRow['currency'][] {
  const entries = new Map<WalletRow['currency'], number>();
  for (const wallet of wallets) {
    entries.set(wallet.currency, (entries.get(wallet.currency) ?? 0) + wallet.entryCount);
  }
  return [...entries.keys()].sort((a, b) => (entries.get(b) ?? 0) - (entries.get(a) ?? 0));
}
