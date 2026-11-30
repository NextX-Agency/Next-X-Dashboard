'use server';

import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  type BusinessSetupValues,
  businessSetupValuesSchema,
  describeSetupChanges,
  isToolDisabled,
  nextStoredSetup,
  parseBusinessSetup,
  type SetupChange,
  setupValues,
  type ToolId,
  toolDefinition,
} from '@/lib/business-setup';
import { db } from '../db/client';
import { settings } from '../db/schema';
import { logActivity, type Tx } from '../services/posting';
import { ActionError, ownerAction } from './client';

/**
 * Save, preview and undo the Business setup.
 *
 * The setup and its activity-log entry are written in one transaction, against the revision the
 * owner was looking at: if another owner saved in between, the save is refused and the preview has
 * to be refreshed, so two owners can never silently overwrite each other. Undo restores the
 * previous setup through the same validation and the same open-work check, so an old setup cannot
 * switch a tool off over work that has since been started.
 */

export type OpenWork = { tool: string; detail: string };

/** Work that would be stranded by turning a tool off: shown before saving, never silently ignored. */
async function openWorkFor(tx: Tx, turningOff: ToolId[]): Promise<OpenWork[]> {
  const found: OpenWork[] = [];
  for (const id of turningOff) {
    const label = toolDefinition(id).label;
    if (id === 'quotes') {
      const [row] = await tx.execute<{ n: string }>(
        sql`SELECT COUNT(*)::text AS n FROM quote_requests WHERE status IN ('new', 'contacted')`,
      );
      const n = Number(row?.n ?? 0);
      if (n > 0) {
        found.push({
          tool: label,
          detail: `${n} open quote ${n === 1 ? 'request stays' : 'requests stay'} readable and can still be closed, but no quote can be started from ${n === 1 ? 'it' : 'them'}.`,
        });
      }
    }
    if (id === 'recurringExpenses') {
      const [row] = await tx.execute<{ n: string }>(
        sql`SELECT COUNT(*)::text AS n FROM recurring_expenses WHERE is_active AND auto_post`,
      );
      const n = Number(row?.n ?? 0);
      if (n > 0) {
        found.push({
          tool: label,
          detail: `${n} active ${n === 1 ? 'schedule' : 'schedules'} will stop posting until the tool is turned back on.`,
        });
      }
    }
    if (id === 'commissions') {
      const [row] = await tx.execute<{ n: string }>(
        sql`SELECT COUNT(*)::text AS n FROM commissions WHERE status = 'open'`,
      );
      const n = Number(row?.n ?? 0);
      if (n > 0) {
        found.push({
          tool: label,
          detail: `${n} unpaid ${n === 1 ? 'commission' : 'commissions'} can still be paid out.`,
        });
      }
    }
  }
  return found;
}

function turnedOff(before: BusinessSetupValues, after: BusinessSetupValues): ToolId[] {
  return (Object.keys(after.tools) as ToolId[]).filter(
    (id) => isToolDisabled(after, id) && !isToolDisabled(before, id),
  );
}

async function lockSetup(tx: Tx) {
  const [row] = await tx
    .select({ id: settings.id, businessSetup: settings.businessSetup })
    .from(settings)
    .limit(1)
    .for('update');
  if (!row) throw new ActionError('Business settings are missing. Save Settings first.');
  return { id: row.id, setup: parseBusinessSetup(row.businessSetup) };
}

export type SetupPreview = {
  revision: number;
  changes: SetupChange[];
  openWork: OpenWork[];
};

/** What applying `values` would change, and what open work it touches. Writes nothing. */
export const previewBusinessSetup = ownerAction
  .metadata({ action: 'previewed', entity: 'business setup' })
  .inputSchema(z.object({ values: businessSetupValuesSchema }))
  .action(async ({ parsedInput: input }): Promise<SetupPreview> => {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ businessSetup: settings.businessSetup })
        .from(settings)
        .limit(1);
      const current = parseBusinessSetup(row?.businessSetup ?? {});
      const before = setupValues(current);
      return {
        revision: current.revision,
        changes: describeSetupChanges(before, input.values),
        openWork: await openWorkFor(tx, turnedOff(before, input.values)),
      };
    });
  });

const saveInput = z.object({
  values: businessSetupValuesSchema,
  /** The revision the preview was made against. */
  revision: z.number().int().min(0),
  /** The owner has seen the open work listed in the preview. */
  acknowledgeOpenWork: z.boolean().default(false),
});

async function applySetup(
  tx: Tx,
  input: { values: BusinessSetupValues; revision: number; acknowledgeOpenWork: boolean },
  member: { id: string; fullName: string },
  mode: 'save' | 'undo',
) {
  const { id, setup: current } = await lockSetup(tx);
  if (current.revision !== input.revision) {
    throw new ActionError(
      'Another owner changed the Business setup while you were editing. Review the refreshed setup and apply your change again.',
    );
  }
  const before = setupValues(current);
  const changes = describeSetupChanges(before, input.values);
  if (changes.length === 0) {
    throw new ActionError('Nothing would change. The setup already looks like this.');
  }
  const openWork = await openWorkFor(tx, turnedOff(before, input.values));
  if (openWork.length > 0 && !input.acknowledgeOpenWork) {
    throw new ActionError(
      `Review the open work first: ${openWork.map((item) => `${item.tool}: ${item.detail}`).join(' ')}`,
    );
  }

  const next = nextStoredSetup(
    current,
    input.values,
    member.fullName,
    new Date().toISOString(),
    {
      dropLatestHistory: mode === 'undo',
    },
  );
  await tx
    .update(settings)
    .set({ businessSetup: next as unknown as Record<string, unknown>, updatedAt: new Date() })
    .where(eq(settings.id, id));

  await logActivity(tx, {
    memberId: member.id,
    action: mode === 'undo' ? 'undid business setup change' : 'changed business setup',
    entityType: 'settings',
    entityId: id,
    entityLabel: 'Business setup',
    diff: Object.fromEntries(
      changes.map((change) => [change.label, { from: change.from, to: change.to }]),
    ),
  });
  return { revision: next.revision, changes };
}

export const saveBusinessSetup = ownerAction
  .metadata({ action: 'saved', entity: 'business setup' })
  .inputSchema(saveInput)
  .action(async ({ parsedInput: input, ctx }) =>
    db.transaction((tx) => applySetup(tx, input, ctx.member, 'save')),
  );

/** Put back the setup the last save replaced, checked exactly like a save. */
export const undoBusinessSetup = ownerAction
  .metadata({ action: 'undid', entity: 'business setup' })
  .inputSchema(
    z.object({
      revision: z.number().int().min(0),
      acknowledgeOpenWork: z.boolean().default(false),
    }),
  )
  .action(async ({ parsedInput: input, ctx }) =>
    db.transaction(async (tx) => {
      const { setup } = await lockSetup(tx);
      const previous = setup.history[0];
      if (!previous) throw new ActionError('There is no earlier setup to go back to.');
      return applySetup(
        tx,
        {
          values: previous.values,
          revision: input.revision,
          acknowledgeOpenWork: input.acknowledgeOpenWork,
        },
        ctx.member,
        'undo',
      );
    }),
  );
