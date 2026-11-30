import { isToolDisabled, type ToolId, toolDefinition } from '@/lib/business-setup';
import { ActionError } from '../errors';
import { getBusinessSetup } from '../queries/business-setup';

/**
 * Refuse new work for a tool the owner has turned off in Business setup.
 *
 * Called at the top of every action, public entry point and scheduled job that CREATES work for a
 * tool that can be disabled. Reading history, exporting and finishing what is already open (paying
 * out earned commissions, closing a request) do not call it. Hidden tools are never refused: hiding
 * only changes what the menus show.
 */
export async function assertToolEnabled(id: ToolId): Promise<void> {
  if (await isToolTurnedOff(id)) {
    throw new ActionError(
      `${toolDefinition(id).label} is turned off in Business setup, so nothing new can be started there. An owner can turn it back on in Settings → Business setup.`,
    );
  }
}

export async function isToolTurnedOff(id: ToolId): Promise<boolean> {
  return isToolDisabled(await getBusinessSetup(), id);
}
