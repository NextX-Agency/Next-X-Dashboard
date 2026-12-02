'use client';

import { ChevronDown } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useShowsHref } from '@/components/providers/setup-provider';
import { cn } from '@/lib/cn';
import {
  isGroupOpen,
  NAV_TOGGLES_STORAGE_KEY,
  type NavToggles,
  parseNavToggles,
  revealCurrentGroup,
} from '@/lib/nav-toggle';
import { activeNavGroup, activeNavItem, NAVIGATION } from '@/lib/navigation';
import { BusinessWordmark } from './business-wordmark';

/**
 * Primary navigation: eight groups. Sell, Products, Stock and Money start open, as the daily groups
 * did in the old dashboard, and the group you are in is always open. A group you open or close by
 * hand stays that way on this device; after navigating, the group holding the new page always opens,
 * even if it was closed by hand earlier. The current page is a solid pill, the only filled element in the rail.
 */
export function Sidebar({
  className,
  onNavigate,
  showBrand = true,
}: {
  className?: string;
  /** The desktop rail carries the wordmark; the drawer draws its own header with a close button. */
  showBrand?: boolean;
  /** Called after a link is chosen. The mobile drawer uses it to close
   *  itself, which keeps that behaviour on the interactive element rather
   *  than on a click handler bolted to a wrapping div. */
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const currentGroup = activeNavGroup(pathname)?.id;
  const currentItem = activeNavItem(pathname);
  const shows = useShowsHref();
  // Tools hidden in Business setup leave the menu, except the page you are on.
  const groups = NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => item === currentItem || shows(item.href)),
  })).filter((group) => group.items.length > 0);
  // Groups the user has toggled by hand, remembered on this device; anything absent uses the default.
  const [toggled, setToggled] = useState<NavToggles>({});
  // Read after mount so the server render and the first client render agree. The current page's
  // group stays open even if it was saved closed.
  useEffect(() => {
    try {
      const saved = parseNavToggles(localStorage.getItem(NAV_TOGGLES_STORAGE_KEY));
      setToggled((state) => revealCurrentGroup({ ...saved, ...state }, currentGroup));
    } catch {
      // Storage blocked (private mode): the defaults still work.
    }
  }, [currentGroup]);
  const toggleGroup = (id: string, open: boolean) => {
    const next = { ...toggled, [id]: !open };
    setToggled(next);
    try {
      localStorage.setItem(NAV_TOGGLES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Not remembered on this device; the toggle still applies.
    }
  };
  // On a route change, forget a manual "closed" on the destination's group (derived-state update
  // during render, so the active link is visible on the very first paint).
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    const next = revealCurrentGroup(toggled, currentGroup);
    if (next !== toggled) setToggled(next);
  }

  return (
    <nav
      className={cn(
        'flex h-full flex-col gap-4 overflow-y-auto overscroll-contain px-3 py-3 lg:py-4',
        className,
      )}
      aria-label="Primary"
    >
      {showBrand ? (
        <div className="px-2">
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:min-h-0"
          >
            <BusinessWordmark />
          </Link>
        </div>
      ) : null}

      <ul className="flex flex-col gap-0.5">
        {groups.map((group) => {
          const single = group.items.length === 1;
          const open = isGroupOpen(toggled, group.id, currentGroup);
          const GroupIcon = group.Icon;

          if (single) {
            const item = group.items[0];
            if (!item) return null;
            const active = item === currentItem;
            return (
              <li key={group.id}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex h-11 items-center gap-2.5 rounded-control px-2.5 font-semibold text-[13.5px] lg:h-9',
                    'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                    active
                      ? 'bg-accent-muted text-accent before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:bg-accent lg:before:hidden'
                      : 'text-ink hover:bg-hover',
                  )}
                >
                  <GroupIcon aria-hidden="true" className="size-4 shrink-0" />
                  {group.label}
                </Link>
              </li>
            );
          }

          return (
            <li key={group.id}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`nav-${group.id}`}
                onClick={() => toggleGroup(group.id, open)}
                className={cn(
                  'flex h-11 w-full items-center gap-2.5 rounded-control px-2.5 font-semibold text-[13.5px] text-ink lg:h-9',
                  'hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                )}
              >
                <GroupIcon aria-hidden="true" className="size-4 shrink-0" />
                <span className="flex-1 truncate text-left">{group.label}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    'size-3.5 text-ink-3 transition-transform motion-safe:duration-200',
                    open && 'rotate-180',
                  )}
                />
              </button>
              {open ? (
                <ul
                  id={`nav-${group.id}`}
                  className="mt-0.5 mb-1.5 ml-[18px] flex flex-col gap-px border-line-subtle border-l pl-2 motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:animate-in motion-safe:duration-200"
                >
                  {group.items.map((item) => {
                    const active = item === currentItem;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'relative flex h-11 items-center rounded-control px-2.5 text-[14px] lg:h-8 lg:text-[13px]',
                            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                            active
                              ? 'bg-accent-muted font-semibold text-accent before:absolute before:inset-y-2 before:-left-[9px] before:w-[3px] before:rounded-full before:bg-accent lg:before:hidden'
                              : 'text-ink-2 hover:bg-hover hover:text-ink',
                          )}
                        >
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="mt-auto px-2.5">
        <Link
          href={'/tools' as Route}
          onClick={onNavigate}
          className="inline-flex min-h-11 items-center text-[12.5px] text-ink-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring lg:min-h-0"
        >
          All tools
        </Link>
      </div>
    </nav>
  );
}
