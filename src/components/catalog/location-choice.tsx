'use client';

import { Field, Select } from '@/components/ui/field';
import type { LocationOption } from '@/server/queries/pickers';

/**
 * Where a stock change is posted, shared by every manual stock entry point (both Adjust sheets, the
 * inline count and the Count stock page) so they cannot disagree about the place again.
 *
 * Every active location is offered, including one where the item has nothing yet. With one active
 * location its name is shown; with several the person has to choose, unless the screen they came
 * from already named one (Inventory filtered to a location).
 */
export function initialStockLocation(
  locations: LocationOption[],
  preferred?: string | null,
): string | null {
  if (preferred && locations.some((location) => location.id === preferred)) return preferred;
  if (locations.length === 1) return locations[0]?.id ?? null;
  return null;
}

/** Units at one location, from a variant's per-location figures (zero where nothing is held). */
export function onHandAt(
  held: { id: string; onHand: number }[],
  locationId: string | null,
): number | null {
  if (!locationId) return null;
  return held.find((location) => location.id === locationId)?.onHand ?? 0;
}

/** A removal larger than what the chosen location holds, said before the server has to. */
export function locationShortfall(
  quantity: number | null,
  atLocation: number | null,
  locationName: string | null,
): string | null {
  if (quantity === null || quantity >= 0 || atLocation === null) return null;
  if (atLocation + quantity >= 0) return null;
  return `Only ${Math.max(atLocation, 0)} at ${locationName ?? 'that location'}, so ${-quantity} cannot be removed there.`;
}

export function StockLocationField({
  id,
  locations,
  value,
  onChange,
  held,
  label = 'Location',
}: {
  id: string;
  locations: LocationOption[];
  value: string | null;
  onChange: (locationId: string) => void;
  /** The item's units per location, to show next to each choice. */
  held?: { id: string; onHand: number }[];
  label?: string;
}) {
  if (locations.length === 0) return null;
  if (locations.length === 1) {
    const only = locations[0];
    return (
      <p className="text-[13px] text-ink-3">
        {label}: <span className="text-ink">{only?.name}</span>
      </p>
    );
  }
  return (
    <Field label={label} htmlFor={id} required hint="Every active location is listed.">
      <Select
        id={id}
        value={value ?? ''}
        required
        aria-invalid={value ? undefined : true}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled>
          Choose a location
        </option>
        {locations.map((location) => {
          const units = held ? onHandAt(held, location.id) : null;
          return (
            <option key={location.id} value={location.id}>
              {location.name}
              {units === null ? '' : ` · ${units} on hand`}
            </option>
          );
        })}
      </Select>
    </Field>
  );
}
