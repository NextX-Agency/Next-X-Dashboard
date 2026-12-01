'use client';

import { useBrand } from '@/components/providers/setup-provider';
import { Wordmark } from './wordmark';

/** The default identity, used until a business sets its own name or logo in Settings. */
const DEFAULT_NAMES = new Set(['nextx', 'next x', 'nextx audio', 'nextly', '']);

/**
 * The dashboard's top-left mark (audit 2026-11-30, #5): the business's own logo when Settings has
 * one, else its name when it is not NextX, else the NextX mark. Another business on the same build
 * sees its own identity in the rail and the phone drawer.
 */
export function BusinessWordmark() {
  const brand = useBrand();
  const name = brand?.name.trim() ?? '';
  if (brand?.logoUrl) {
    return (
      <span className="flex items-center gap-2">
        {/* A logo can be hosted anywhere, so it is not routed through the image optimiser. */}
        {/* biome-ignore lint/performance/noImgElement: arbitrary owner-supplied logo URL */}
        <img
          src={brand.logoUrl}
          alt={name || 'Logo'}
          className="h-7 w-auto max-w-[140px] object-contain"
        />
        <span className="border-line border-l pl-2 text-[11px] font-semibold text-ink-2 leading-tight">
          Dashboard
        </span>
      </span>
    );
  }
  if (!DEFAULT_NAMES.has(name.toLowerCase())) {
    return (
      <span className="flex items-center gap-2">
        <span className="max-w-[150px] truncate font-extrabold text-[16px] text-ink tracking-[-0.02em]">
          {name}
        </span>
        <span className="border-line border-l pl-2 text-[11px] font-semibold text-ink-2 leading-tight">
          Dashboard
        </span>
      </span>
    );
  }
  return <Wordmark />;
}
