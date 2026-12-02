'use client';

import { createContext, type ReactNode, use } from 'react';
import {
  type BusinessSetupValues,
  DEFAULT_CATALOG_SETUP,
  DEFAULT_PRIMARY_ACTION,
  isToolShown,
  toolForPath,
  toolState,
} from '@/lib/business-setup';
import type { RateMicros } from '@/lib/fx';

/**
 * The business's saved setup, for the shell's client components: sidebar, phone tabs, command
 * palette and the tool notice. Read once in `(app)/layout.tsx`. It only decides what is shown;
 * the server refuses new work for a turned-off tool on its own (`assertToolEnabled`).
 */
const SetupContext = createContext<BusinessSetupValues | null>(null);

export function SetupProvider({
  setup,
  children,
}: {
  setup: BusinessSetupValues;
  children: ReactNode;
}) {
  return <SetupContext value={setup}>{children}</SetupContext>;
}

const FALLBACK: BusinessSetupValues = {
  preset: null,
  tools: {},
  catalog: DEFAULT_CATALOG_SETUP,
  primaryAction: DEFAULT_PRIMARY_ACTION,
  shortcuts: [],
};

export function useBusinessSetup(): BusinessSetupValues {
  return use(SetupContext) ?? FALLBACK;
}

/** True when a link belongs in everyday menus: its tool is shown (or it belongs to no tool). */
export function useShowsHref(): (href: string) => boolean {
  const setup = useBusinessSetup();
  return (href: string) => {
    const tool = toolForPath(href.split('?')[0] ?? href);
    return tool === null || isToolShown(setup, tool);
  };
}

export function useToolStateForPath(pathname: string) {
  const setup = useBusinessSetup();
  const tool = toolForPath(pathname);
  return tool ? { tool, state: toolState(setup, tool) } : null;
}

/** The business's own name and logo for the dashboard shell (Settings → Business). */
export type Brand = { name: string; logoUrl: string | null };
const BrandContext = createContext<Brand | null>(null);

export function BrandProvider({ brand, children }: { brand: Brand; children: ReactNode }) {
  return <BrandContext value={brand}>{children}</BrandContext>;
}

export function useBrand(): Brand | null {
  return use(BrandContext);
}

/** The USD → SRD rate in effect now (the one the top bar shows), or null when none is recorded. */
const RateContext = createContext<RateMicros | null>(null);

export function RateProvider({
  rate,
  children,
}: {
  rate: RateMicros | null;
  children: ReactNode;
}) {
  return <RateContext value={rate}>{children}</RateContext>;
}

export function useLiveRate(): RateMicros | null {
  return use(RateContext);
}
