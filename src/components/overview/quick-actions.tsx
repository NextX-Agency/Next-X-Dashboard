import {
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Coins,
  FileText,
  type LucideIcon,
  MessageSquareText,
  Package,
  PackagePlus,
  Plus,
  Receipt,
  Truck,
  Users,
} from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import type { ShortcutDefinition, ShortcutId } from '@/lib/business-setup';
import { cn } from '@/lib/cn';

const ICONS: Record<ShortcutId, LucideIcon> = {
  'quick-sale': Plus,
  orders: ClipboardList,
  products: Package,
  'add-product': PackagePlus,
  inventory: Boxes,
  'count-stock': ClipboardCheck,
  'full-sale': Receipt,
  'log-expense': Coins,
  requests: MessageSquareText,
  customers: Users,
  'new-purchase-order': Truck,
  reports: FileText,
};

/**
 * The jobs staff do every day, one click from Home, each landing on the form itself rather than a
 * list where possible. The first is the primary action and is the only filled tile; the rest are
 * quiet. Nothing here is decoration: each tile is a plain link. Which tiles, and in what order, is
 * the owner's choice in Business setup (up to six: 2 x 3 on a phone, 3 x 2 on a tablet, one row on
 * a wide screen); a tool that is hidden or turned off drops its tile.
 */
export function QuickActions({ shortcuts }: { shortcuts: ShortcutDefinition[] }) {
  if (shortcuts.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
      {shortcuts.map(({ id, href, title, hint }, index) => {
        // The first shortcut is the main job of the day and the only filled tile.
        const primary = index === 0;
        const Icon = ICONS[id as ShortcutId] ?? Plus;
        return (
          <li key={id}>
            <Link
              href={href as Route}
              className={cn(
                'flex min-h-14 flex-row items-center gap-3 rounded-card border p-3 transition-colors sm:min-h-[108px] sm:flex-col sm:items-stretch sm:justify-between sm:gap-0 sm:p-4',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                primary
                  ? 'border-accent bg-accent text-accent-fg hover:bg-accent-hover'
                  : 'border-line bg-raised text-ink hover:border-accent',
              )}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span>
                <span className="block font-bold text-[14px] sm:text-[15px]">{title}</span>
                <span
                  className={cn(
                    'block text-[12.5px] max-sm:hidden',
                    primary ? 'text-accent-fg' : 'text-ink-3',
                  )}
                >
                  {hint}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
