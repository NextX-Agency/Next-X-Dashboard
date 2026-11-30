import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { PageHeader } from '@/components/patterns/page-header';
import { Badge } from '@/components/ui/badge';
import { Surface } from '@/components/ui/surface';
import { TOOLS, toolState } from '@/lib/business-setup';
import { getBusinessSetup } from '@/server/queries/business-setup';

// Staff pages read live, per-member data behind sign-in: blocking routes by design.
export const instant = false;

export const metadata: Metadata = { title: 'All tools' };

/**
 * Every tool, including those Business setup hides from the menus: hiding changes what is in view,
 * never what a permitted person can open. Turned-off tools are listed too, for their history.
 */
export default async function AllToolsPage() {
  await connection();
  const setup = await getBusinessSetup();
  return (
    <>
      <PageHeader
        title="All tools"
        description="Every part of the dashboard, including tools hidden from the menus. Owners choose what is shown in Settings → Business setup."
      />
      <Surface className="overflow-clip">
        <ul className="divide-y divide-line-subtle">
          {TOOLS.map((tool) => {
            const state = toolState(setup, tool.id);
            return (
              <li key={tool.id}>
                <Link
                  href={tool.routes[0] as Route}
                  className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-[13.5px] text-ink hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  {tool.label}
                  {state === 'hidden' ? (
                    <Badge tone="neutral">Hidden from menus</Badge>
                  ) : state === 'disabled' ? (
                    <Badge tone="warning">Turned off</Badge>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </Surface>
    </>
  );
}
