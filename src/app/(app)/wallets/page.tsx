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
import { Surface, SurfaceBody, SurfaceHeader } from '@/components/ui/surface';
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
          <WalletGrid wallets={active} isOwner={isOwner} locations={locations} />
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
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {wallets.map((wallet) => (
        <Surface key={wallet.id}>
          <SurfaceHeader
            title={wallet.name}
            hint={`${humanise(wallet.kind)} · ${wallet.currency}`}
            action={
              <div className="flex items-center gap-1">
                <Badge tone={wallet.active ? 'positive' : 'neutral'}>
                  {wallet.active ? 'Active' : 'Archived'}
                </Badge>
                {isOwner ? <WalletActions wallet={wallet} locations={locations} /> : null}
              </div>
            }
          />
          <SurfaceBody>
            <Money cents={wallet.balanceCents} currency={wallet.currency} size="xl" />
            <div className="mt-3 flex items-center justify-between gap-3 text-[12px] text-ink-3">
              <span>{wallet.entryCount} ledger entries</span>
              <span className="truncate">{wallet.locationName ?? 'All locations'}</span>
            </div>
            {wallet.notes ? (
              <p className="mt-2 line-clamp-3 text-[12px] text-ink-3">{wallet.notes}</p>
            ) : null}
          </SurfaceBody>
        </Surface>
      ))}
    </div>
  );
}
