'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAction } from 'next-safe-action/hooks';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Surface, SurfaceHeader } from '@/components/ui/surface';
import {
  type BusinessSetupValues,
  MAX_SHORTCUTS,
  PRESETS,
  SHORTCUTS,
  type ShortcutId,
  shortcutDefinition,
  TOOLS,
  type ToolId,
  type ToolState,
  toolState,
} from '@/lib/business-setup';
import { formatRelative } from '@/lib/format';
import {
  previewBusinessSetup,
  type SetupPreview,
  saveBusinessSetup,
  undoBusinessSetup,
} from '@/server/actions/business-setup';

export type SetupEditorProps = {
  values: BusinessSetupValues;
  revision: number;
  savedAt: string | null;
  savedBy: string | null;
  previous: { values: BusinessSetupValues; savedAt: string; savedBy: string | null } | null;
  canEdit: boolean;
};

const STATE_OPTIONS: { value: ToolState; label: string }[] = [
  { value: 'shown', label: 'Shown' },
  { value: 'hidden', label: 'Hidden from menus' },
  { value: 'disabled', label: 'Turned off' },
];

/**
 * The owner's Business setup: start from a preset, adjust each tool and the Overview, then review
 * exactly what changes (and what open work it touches) before anything is saved. The last change
 * can be undone through the same review.
 */
export function BusinessSetupEditor(props: SetupEditorProps) {
  const router = useRouter();
  const formId = useId();
  const [draft, setDraft] = useState<BusinessSetupValues>(props.values);
  const [preview, setPreview] = useState<(SetupPreview & { mode: 'save' | 'undo' }) | null>(
    null,
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const [attributesText, setAttributesText] = useState(
    props.values.catalog.optionAttributes.join(', '),
  );
  const [error, setError] = useState<string | null>(null);

  const fail = (message: string | undefined) => {
    const text = message ?? 'The setup could not be saved. Try again.';
    setError(text);
    toast.error(text);
  };

  const review = useAction(previewBusinessSetup, {
    onError: ({ error: actionError }) => fail(actionError.serverError),
  });
  const done = (message: string) => {
    toast.success(message);
    setPreview(null);
    setAcknowledged(false);
    setError(null);
    router.refresh();
  };
  const save = useAction(saveBusinessSetup, {
    onSuccess: () => done('Business setup saved'),
    onError: ({ error: actionError }) => {
      fail(actionError.serverError);
      router.refresh();
    },
  });
  const undo = useAction(undoBusinessSetup, {
    onSuccess: () => done('Previous setup restored'),
    onError: ({ error: actionError }) => {
      fail(actionError.serverError);
      router.refresh();
    },
  });

  const startReview = async (mode: 'save' | 'undo') => {
    setError(null);
    setAcknowledged(false);
    const values = mode === 'undo' && props.previous ? props.previous.values : draft;
    const result = await review.executeAsync({ values });
    if (result?.data) setPreview({ ...result.data, mode });
  };

  const setTool = (id: ToolId, state: ToolState) =>
    setDraft((current) => ({
      ...current,
      preset: null,
      tools: { ...current.tools, [id]: state },
    }));

  const move = (index: number, by: -1 | 1) =>
    setDraft((current) => {
      const next = [...current.shortcuts];
      const target = index + by;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target] as ShortcutId, next[index] as ShortcutId];
      return { ...current, preset: null, shortcuts: next };
    });

  const toggleShortcut = (id: ShortcutId, on: boolean) =>
    setDraft((current) => ({
      ...current,
      preset: null,
      shortcuts: on
        ? [...current.shortcuts, id].slice(0, MAX_SHORTCUTS)
        : current.shortcuts.filter((item) => item !== id),
    }));

  const dirty = JSON.stringify(draft) !== JSON.stringify(props.values);
  const busy = review.isPending || save.isPending || undo.isPending;
  const disabled = !props.canEdit || busy;

  return (
    <div className="space-y-4">
      <Surface>
        <SurfaceHeader
          title="Start from a preset"
          hint="A preset fills in the choices below. Nothing changes until you review and apply."
        />
        <div className="grid gap-3 p-4 md:grid-cols-2">
          {PRESETS.map((preset) => (
            <div
              key={preset.id}
              className="flex flex-col gap-2 rounded-card border border-line p-3"
            >
              <p className="font-semibold text-[14px] text-ink">
                {preset.label}{' '}
                {props.values.preset === preset.id ? <Badge tone="accent">In use</Badge> : null}
              </p>
              <p className="flex-1 text-[13px] text-ink-3">{preset.description}</p>
              <div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => {
                    setDraft(preset.values);
                    setAttributesText(preset.values.catalog.optionAttributes.join(', '));
                  }}
                >
                  Use as starting point
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Surface>

      <Surface className="overflow-clip">
        <SurfaceHeader
          title="Tools"
          hint="Hidden tools leave the menus, phone tabs and search but keep working. Turned-off tools stop new work and keep their history."
        />
        <ul className="divide-y divide-line-subtle">
          {TOOLS.map((tool) => {
            const state = toolState(draft, tool.id);
            const id = `${formId}-tool-${tool.id}`;
            return (
              <li
                key={tool.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
              >
                <label htmlFor={id} className="min-w-0 text-[13.5px] text-ink">
                  {tool.label}
                  <span className="block text-[12px] text-ink-4">{tool.routes[0]}</span>
                </label>
                {'core' in tool && tool.core ? (
                  <span className="text-[12px] text-ink-4">Always shown</span>
                ) : (
                  <Select
                    id={id}
                    className="w-auto min-w-[190px]"
                    value={state}
                    disabled={disabled}
                    onChange={(event) => setTool(tool.id, event.target.value as ToolState)}
                  >
                    {STATE_OPTIONS.filter(
                      (option) =>
                        option.value !== 'disabled' ||
                        ('canDisable' in tool && tool.canDisable),
                    ).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                )}
              </li>
            );
          })}
        </ul>
        <p className="border-line-subtle border-t px-4 py-2 text-[12px] text-ink-4">
          Only tools whose every way of starting new work is checked can be turned off. Others
          can be hidden.
        </p>
      </Surface>

      <Surface>
        <SurfaceHeader
          title="Product entry"
          hint="How Add product asks for details. Records keep every field either way."
        />
        <div className="space-y-2 p-4 text-[13px] text-ink-2">
          <label className="flex min-h-11 items-start gap-2 sm:min-h-0">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-accent"
              checked={draft.catalog.skuRequired}
              disabled={disabled}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  preset: null,
                  catalog: { ...current.catalog, skuRequired: event.target.checked },
                }))
              }
            />
            <span>
              Staff must type a SKU for every option
              <span className="block text-[12px] text-ink-4">
                When off, a blank SKU is made from the product code and option, and never
                changes afterwards.
              </span>
            </span>
          </label>
          <label className="flex min-h-11 items-start gap-2 sm:min-h-0">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-accent"
              checked={draft.catalog.srdPrices}
              disabled={disabled}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  preset: null,
                  catalog: { ...current.catalog, srdPrices: event.target.checked },
                }))
              }
            />
            <span>
              Sell prices can be typed in SRD as well as USD
              <span className="block text-[12px] text-ink-4">
                An SRD price stays fixed in SRD; its USD equivalent follows the exchange rate.
                Fixed shop price lists are not changed.
              </span>
            </span>
          </label>
          <Field
            label="Option fields"
            htmlFor={`${formId}-option-attributes`}
            hint="Comma separated, up to 8. Shown on every product option and searched at the counter."
          >
            <Input
              id={`${formId}-option-attributes`}
              value={attributesText}
              disabled={disabled}
              placeholder="Connector, Tuning, Microphone"
              onChange={(event) => {
                setAttributesText(event.target.value);
                const names = event.target.value
                  .split(',')
                  .map((name) => name.trim())
                  .filter(Boolean)
                  .slice(0, 8);
                setDraft((current) => ({
                  ...current,
                  preset: null,
                  catalog: { ...current.catalog, optionAttributes: names },
                }));
              }}
            />
          </Field>
          <label className="flex min-h-11 items-start gap-2 sm:min-h-0">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-accent"
              checked={draft.catalog.quickEntry}
              disabled={disabled}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  preset: null,
                  catalog: { ...current.catalog, quickEntry: event.target.checked },
                }))
              }
            />
            <span>
              Quick entry
              <span className="block text-[12px] text-ink-4">
                Name, category and sell price first. Code, supplier, cost, weight and shop copy
                move under Advanced.
              </span>
            </span>
          </label>
        </div>
      </Surface>

      <Surface>
        <SurfaceHeader
          title="Overview"
          hint="The main action and the shortcut tiles, in order."
        />
        <div className="space-y-4 p-4">
          <Field label="Main action" htmlFor={`${formId}-primary`}>
            <Select
              id={`${formId}-primary`}
              value={draft.primaryAction}
              disabled={disabled}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  preset: null,
                  primaryAction: event.target.value as ShortcutId,
                }))
              }
            >
              {SHORTCUTS.map((shortcut) => (
                <option key={shortcut.id} value={shortcut.id}>
                  {shortcut.title}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset>
            <legend className="mb-2 text-[13px] text-ink-2">
              Shortcuts ({draft.shortcuts.length} of {MAX_SHORTCUTS}, the first is highlighted)
            </legend>
            <ol className="mb-3 space-y-1">
              {draft.shortcuts.map((id, index) => (
                <li
                  key={id}
                  className="flex items-center gap-2 rounded-control border border-line px-2 py-1"
                >
                  <span className="tabular w-5 text-[12px] text-ink-4">{index + 1}</span>
                  <span className="flex-1 text-[13px] text-ink">
                    {shortcutDefinition(id).title}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move ${shortcutDefinition(id).title} up`}
                    disabled={disabled || index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move ${shortcutDefinition(id).title} down`}
                    disabled={disabled || index === draft.shortcuts.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown aria-hidden="true" className="size-4" />
                  </Button>
                </li>
              ))}
            </ol>
            <div className="grid gap-1 sm:grid-cols-2">
              {SHORTCUTS.map((shortcut) => {
                const on = draft.shortcuts.includes(shortcut.id);
                return (
                  <label
                    key={shortcut.id}
                    className="flex min-h-11 items-center gap-2 text-[13px] text-ink-2 sm:min-h-8"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-accent"
                      checked={on}
                      disabled={disabled || (!on && draft.shortcuts.length >= MAX_SHORTCUTS)}
                      onChange={(event) => toggleShortcut(shortcut.id, event.target.checked)}
                    />
                    {shortcut.title}
                    <span className="text-ink-4">· {shortcut.hint}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
      </Surface>

      {error ? (
        <p
          role="alert"
          className="rounded-control bg-negative-muted px-3 py-2 text-[13px] text-negative"
        >
          {error}
        </p>
      ) : null}

      {preview ? (
        <Surface>
          <SurfaceHeader
            title={preview.mode === 'undo' ? 'Undo the last change' : 'Review before applying'}
            hint="Only what changes is listed. Transactions and history are never touched."
          />
          <div className="space-y-3 p-4" aria-live="polite">
            {preview.changes.length === 0 ? (
              <p className="text-[13px] text-ink-3">Nothing would change.</p>
            ) : (
              <ul className="space-y-2">
                {preview.changes.map((change) => (
                  <li key={change.label} className="text-[13px]">
                    <span className="font-semibold text-ink">{change.label}</span>
                    <span className="text-ink-3">
                      : {change.from} → <span className="text-ink">{change.to}</span>
                    </span>
                    {change.note ? (
                      <span className="block text-[12px] text-ink-4">{change.note}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {preview.openWork.length > 0 ? (
              <div className="rounded-control border border-warning/40 bg-warning-muted p-3 text-[13px] text-ink-2">
                <p className="font-semibold text-ink">Open work</p>
                <ul className="mt-1 list-disc pl-5">
                  {preview.openWork.map((item) => (
                    <li key={item.tool}>
                      {item.tool}: {item.detail}
                    </li>
                  ))}
                </ul>
                <label className="mt-2 flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-accent"
                    checked={acknowledged}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                  />
                  I have reviewed the open work above.
                </label>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={
                  busy ||
                  preview.changes.length === 0 ||
                  (preview.openWork.length > 0 && !acknowledged)
                }
                onClick={() => {
                  const common = {
                    revision: preview.revision,
                    acknowledgeOpenWork: acknowledged,
                  };
                  if (preview.mode === 'undo') undo.execute(common);
                  else save.execute({ ...common, values: draft });
                }}
              >
                {preview.mode === 'undo' ? 'Restore previous setup' : 'Apply setup'}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setPreview(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </Surface>
      ) : null}

      {props.canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            disabled={busy || !dirty}
            onClick={() => startReview('save')}
          >
            Review changes
          </Button>
          <Button
            variant="ghost"
            disabled={busy || !dirty}
            onClick={() => setDraft(props.values)}
          >
            Discard edits
          </Button>
          {props.previous ? (
            <Button variant="secondary" disabled={busy} onClick={() => startReview('undo')}>
              Undo last change
            </Button>
          ) : null}
          <span className="text-[12px] text-ink-4">
            {props.savedAt
              ? `Last saved ${formatRelative(props.savedAt)}${props.savedBy ? ` by ${props.savedBy}` : ''}.`
              : 'Using the application defaults.'}
          </span>
        </div>
      ) : (
        <p className="text-[13px] text-ink-3">Only an owner can change the Business setup.</p>
      )}
    </div>
  );
}
