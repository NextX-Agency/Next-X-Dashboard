/**
 * Sidebar groups the user opened or closed by hand, keyed by group id, remembered per device.
 * A group with no entry is open when it holds the current page or is one of the daily groups.
 */
export type NavToggles = Record<string, boolean>;

/** The everyday groups start open, as in the old dashboard, so their links are one click away. */
export const DEFAULT_OPEN_GROUPS = new Set(['sell', 'products', 'stock', 'money']);

export const NAV_TOGGLES_STORAGE_KEY = 'nextx.sidebar.groups';

export function isGroupOpen(
  toggles: NavToggles,
  groupId: string,
  currentGroup: string | undefined,
): boolean {
  return toggles[groupId] ?? (groupId === currentGroup || DEFAULT_OPEN_GROUPS.has(groupId));
}

/** Read the saved toggles, ignoring anything that is not a plain map of booleans. */
export function parseNavToggles(raw: string | null): NavToggles {
  try {
    const value: unknown = JSON.parse(raw ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
      ),
    );
  } catch {
    return {};
  }
}

/**
 * After navigating, drop any manual choice for the group that now holds the current page,
 * so the active link is never hidden inside a group closed earlier. Other groups keep the
 * state the user gave them. Returns the same object when nothing changes.
 */
export function revealCurrentGroup(
  toggles: NavToggles,
  currentGroup: string | undefined,
): NavToggles {
  if (!currentGroup || !(currentGroup in toggles)) return toggles;
  const { [currentGroup]: _dropped, ...rest } = toggles;
  return rest;
}
