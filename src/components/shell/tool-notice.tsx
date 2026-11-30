'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useToolStateForPath } from '@/components/providers/setup-provider';
import { toolDefinition } from '@/lib/business-setup';

/**
 * Says so when a page belongs to a tool that Business setup hides or turns off, so a saved link or
 * a direct URL never leaves anyone guessing why a menu entry is missing or a form refuses.
 */
export function ToolNotice() {
  const pathname = usePathname();
  const found = useToolStateForPath(pathname);
  if (!found || found.state === 'shown') return null;
  const { label } = toolDefinition(found.tool);
  const off = found.state === 'disabled';
  return (
    <div
      role="status"
      className={
        off
          ? 'border-warning/40 border-b bg-warning-muted px-4 py-2 text-[13px] text-ink-2 lg:px-6'
          : 'border-line-subtle border-b bg-inset px-4 py-2 text-[12.5px] text-ink-3 lg:px-6'
      }
    >
      {off ? (
        <>
          <span className="font-semibold text-ink">{label} is turned off.</span> History and
          exports stay available, but nothing new can be started here.{' '}
        </>
      ) : (
        <>{label} is hidden from the menus in Business setup. Everything here still works. </>
      )}
      <Link href={'/tools' as Route} className="underline underline-offset-2 hover:text-ink">
        All tools
      </Link>
    </div>
  );
}
