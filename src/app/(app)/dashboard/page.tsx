import type { Metadata, Route } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { AlertsSection } from '@/components/overview/alerts-panel';
import { LazyCashFlowChart } from '@/components/overview/cash-flow-chart-lazy';
import { ImportPipeline } from '@/components/overview/import-pipeline';
import { InventoryDecisions } from '@/components/overview/inventory-decisions';
import { InventoryHealth } from '@/components/overview/inventory-health';
import { MarginLeaders } from '@/components/overview/margin-leaders';
import { MarginWaterfall } from '@/components/overview/margin-waterfall';
import { MoneyOwed } from '@/components/overview/money-owed';
import { OwnerEquity } from '@/components/overview/owner-equity';
import { PositionStrip, PositionStripSkeleton } from '@/components/overview/position-strip';
import { QuickActions } from '@/components/overview/quick-actions';
import { RecentActivity } from '@/components/overview/recent-activity';
import { SetupChecklist } from '@/components/overview/setup-checklist';
import { PageHeader } from '@/components/patterns/page-header';
import { PeriodSelector } from '@/components/patterns/period-selector';
import { PosTodayCard } from '@/components/pos/today-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Surface, SurfaceHeader } from '@/components/ui/surface';
import { primaryAction, setupValues, visibleShortcuts } from '@/lib/business-setup';
import { formatDate } from '@/lib/format';
import { formatRate } from '@/lib/fx';
import { isPeriodPreset, type PeriodPreset } from '@/lib/report-period';
import { getBusinessSetup } from '@/server/queries/business-setup';
import {
  getCashFlow,
  getImportPipeline,
  getLiveRate,
  getSetupState,
} from '@/server/queries/overview';
import { getDefaultPeriod } from '@/server/queries/reports';

// Staff pages read live, per-member data behind sign-in: blocking routes by design. This opts the
// page out of the development-only instant-navigation validation, as the layout does.
export const instant = false;

/** Set by POST /api/setup-banner when the checklist is dismissed (F-13). */
const SETUP_DISMISS_COOKIE = 'setup-checklist-dismissed';

/** Stable keys for placeholder rows. Skeletons never reorder, but an
 *  index key still teaches the wrong habit to whoever copies this next. */
const SKELETON_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export const metadata: Metadata = { title: 'Overview' };

type SearchParams = Promise<{ period?: string }>;

/**
 * The Overview.
 *
 * Every panel streams behind its own Suspense boundary, so a slow aggregate
 * holds up one card rather than the page. The shell, the headings and the
 * skeleton geometry are all part of the static prerender. Only the
 * waterfall reads `?period=` — the rest of the page is a position, and a
 * position is always "right now".
 */
export default async function OverviewPage({ searchParams }: { searchParams: SearchParams }) {
  // Every figure here is measured against "now" (periods, ageing, last movement), which is request-time data.
  await connection();
  const setup = setupValues(await getBusinessSetup());
  const shortcuts = visibleShortcuts(setup);
  const main = primaryAction(setup);
  return (
    <>
      <PageHeader
        title="Overview"
        description="Cash, stock and margin as they stand right now. Every figure is derived from the ledgers, not typed in."
        meta={
          <Suspense fallback={<Skeleton className="h-[12px] w-40" />}>
            <RateNote />
          </Suspense>
        }
        action={
          main ? (
            <Button asChild variant="secondary">
              <Link href={main.href as Route}>{main.title}</Link>
            </Button>
          ) : null
        }
      />

      {/* On a phone the order is: what needs attention, the position, then the quick jobs. A
          business that has chosen its shortcuts in Business setup gets them first instead. */}
      <div className="flex flex-col gap-3 md:gap-4">
        <div className={setup.preset ? 'max-md:-order-4' : 'max-md:-order-1'}>
          <QuickActions shortcuts={shortcuts} />
        </div>

        <div className="max-md:-order-2">
          <PosTodayCard />
        </div>

        <div className="empty:hidden">
          <Suspense fallback={null}>
            <SetupSection />
          </Suspense>
        </div>

        <div className="max-md:-order-3">
          <Suspense
            fallback={
              <Surface>
                <SurfaceHeader
                  title="Needs attention"
                  hint="Inconsistencies the books can detect on their own"
                />
                <PanelSkeleton rows={3} />
              </Surface>
            }
          >
            <AlertsSection />
          </Suspense>
        </div>

        <div className="max-md:-order-2">
          <Suspense fallback={<PositionStripSkeleton />}>
            <PositionStrip />
          </Suspense>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Surface>
            <SurfaceHeader
              title="Money owed"
              hint="Credit sales waiting to be settled"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/sales?status=confirmed">All sales</Link>
                </Button>
              }
            />
            <Suspense fallback={<PanelSkeleton rows={3} />}>
              <MoneyOwed />
            </Suspense>
          </Surface>

          <Surface>
            <SurfaceHeader
              title="Stock position"
              hint="Sold, on hand and inbound"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/inventory">All stock</Link>
                </Button>
              }
            />
            <Suspense fallback={<PanelSkeleton rows={3} />}>
              <InventoryHealth />
            </Suspense>
          </Surface>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Surface>
            <SurfaceHeader
              title="Cash flow"
              hint="Money in and out by week, with the closing balance"
            />
            <Suspense fallback={<Skeleton className="m-4 h-[220px]" />}>
              <CashFlow />
            </Suspense>
          </Surface>

          <Surface>
            <SurfaceHeader
              title="Revenue to net"
              hint="Where the money actually goes"
              action={
                <div className="max-md:hidden">
                  <Suspense fallback={null}>
                    <WaterfallPeriodSelector />
                  </Suspense>
                </div>
              }
            />
            <div className="border-line-subtle border-b px-4 py-2.5 md:hidden">
              <Suspense fallback={null}>
                <WaterfallPeriodSelector />
              </Suspense>
            </div>
            <Suspense fallback={<Skeleton className="m-4 h-[260px]" />}>
              <Waterfall searchParams={searchParams} />
            </Suspense>
          </Surface>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:gap-4 xl:grid-cols-2">
          <Surface>
            <SurfaceHeader
              title="Import pipeline"
              hint="Amazon, AliExpress and other supplier commitments"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/purchase-orders">Purchase orders</Link>
                </Button>
              }
            />
            <Suspense fallback={<Skeleton className="m-4 h-16" />}>
              <ImportPipelineBlock />
            </Suspense>
          </Surface>

          <Surface>
            <SurfaceHeader
              title="Inventory decisions"
              hint="Weekly purchasing intelligence, ready for review"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/reorder">Review queue</Link>
                </Button>
              }
            />
            <Suspense fallback={<PanelSkeleton rows={4} />}>
              <InventoryDecisions />
            </Suspense>
          </Surface>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:gap-4 xl:grid-cols-3">
          <Surface>
            <SurfaceHeader
              title="Owner equity"
              hint="Contributions less draws"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/owners">Detail</Link>
                </Button>
              }
            />
            <Suspense fallback={<PanelSkeleton rows={2} />}>
              <OwnerEquity />
            </Suspense>
          </Surface>
          <Surface>
            <SurfaceHeader
              title="Margin leaders"
              hint="Lifetime gross profit by product"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/reports">Reports</Link>
                </Button>
              }
            />
            <Suspense fallback={<PanelSkeleton rows={5} />}>
              <MarginLeaders />
            </Suspense>
          </Surface>
          <Surface>
            <SurfaceHeader
              title="Recent activity"
              hint="Every change to the books, in the order it happened"
            />
            <Suspense fallback={<PanelSkeleton rows={8} />}>
              <RecentActivity />
            </Suspense>
          </Surface>
        </div>
      </div>
    </>
  );
}

async function CashFlow() {
  const data = await getCashFlow(12);
  return <LazyCashFlowChart data={data} />;
}

async function ImportPipelineBlock() {
  return <ImportPipeline data={await getImportPipeline()} />;
}

/**
 * The setup checklist, server-gated so a dismissal survives a reload (F-13).
 * Reading the cookie here is what makes the page dynamic for that render —
 * hence its own Suspense boundary, so the rest of the Overview still streams.
 */
async function SetupSection() {
  const [state, cookieStore] = await Promise.all([getSetupState(), cookies()]);
  if (state.complete || cookieStore.get(SETUP_DISMISS_COOKIE)) return null;
  return <SetupChecklist state={state} />;
}

async function Waterfall({ searchParams }: { searchParams: SearchParams }) {
  const { period } = await searchParams;
  const preset: PeriodPreset = isPeriodPreset(period) ? period : await getDefaultPeriod();
  return <MarginWaterfall preset={preset} />;
}

/** The control must show the same default the figures were computed for. */
async function WaterfallPeriodSelector() {
  return <PeriodSelector defaultValue={await getDefaultPeriod()} />;
}

async function RateNote() {
  const rate = await getLiveRate();
  if (!rate) return <span>No exchange rate set</span>;
  return (
    <span>
      USD base ·{' '}
      <span className="tabular text-ink-3">1 USD = {formatRate(rate.rateMicros, 2)} SRD</span>{' '}
      since {formatDate(rate.effectiveFrom)}
    </span>
  );
}

function PanelSkeleton({ rows }: { rows: number }) {
  return (
    <div className="divide-y divide-line-subtle">
      {SKELETON_ROWS.slice(0, rows).map((key) => (
        <div key={key} className="space-y-2 px-4 py-3">
          <Skeleton className="h-[13px] w-2/3" />
          <Skeleton className="h-[12px] w-full" />
        </div>
      ))}
    </div>
  );
}
