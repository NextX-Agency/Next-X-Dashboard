import { sql } from 'drizzle-orm';
import { cache } from 'react';
import { parseBusinessSetup, type StoredBusinessSetup } from '@/lib/business-setup';
import { isDatabaseConfigured } from '@/lib/env';
import { db } from '../db/client';

/**
 * The business's saved setup, read once per request. Never cached across requests: a tool an
 * owner turns off must stop accepting work on the very next action.
 *
 * An unreadable or missing value is the application default (every tool shown), so a database
 * that has not had the column added yet keeps the dashboard working exactly as before.
 */
export const getBusinessSetup = cache(async (): Promise<StoredBusinessSetup> => {
  if (!isDatabaseConfigured()) return parseBusinessSetup({});
  try {
    const [row] = await db.execute<{ business_setup: unknown }>(
      sql`SELECT business_setup FROM settings LIMIT 1`,
    );
    return parseBusinessSetup(row?.business_setup ?? {});
  } catch (error) {
    // Column not there yet (app deployed before its additive migration): default setup.
    if (isUndefinedColumn(error)) return parseBusinessSetup({});
    throw error;
  }
});

function isUndefinedColumn(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if (typeof current === 'object' && current && 'code' in current) {
      if ((current as { code?: unknown }).code === '42703') return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
