import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isServerEnvironmentValid } from '@/lib/env';
import { logServerError, requestIdFrom, withRequestId } from '@/lib/observability';
import { startOfReorderWeek } from '@/lib/reorder';
import { db } from '@/server/db/client';
import { getReorderRecommendations } from '@/server/queries/reorder';
import { persistReorderSnapshot, recordReorderFailure } from '@/server/services/reorder';
import { isToolTurnedOff } from '@/server/services/tool-guard';

function matchesSecret(request: Request, expected: string): boolean {
  const authorization = request.headers.get('authorization') ?? '';
  const supplied = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';
  const left = Buffer.from(supplied);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Coolify calls this endpoint on the configured schedule. It only writes a
 * recommendation snapshot; ordering remains an explicit human action in the
 * review queue.
 */
export async function GET(request: Request) {
  const requestId = requestIdFrom(request);
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) {
    return withRequestId(
      NextResponse.json({ error: 'Cron is not configured' }, { status: 503 }),
      requestId,
    );
  }
  if (!matchesSecret(request, secret)) {
    return withRequestId(
      NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      requestId,
    );
  }
  if (!process.env.DATABASE_URL || !isServerEnvironmentValid()) {
    return withRequestId(
      NextResponse.json({ ok: false, error: 'Database is not configured' }, { status: 503 }),
      requestId,
    );
  }

  const runDate = startOfReorderWeek();
  try {
    // Turned off in Business setup: the job creates no new work, and says so.
    if (await isToolTurnedOff('reorder')) {
      return withRequestId(
        NextResponse.json({ ok: true, skipped: 'turned off in Business setup' }),
        requestId,
      );
    }
    const recommendations = await getReorderRecommendations();
    const result = await db.transaction((tx) =>
      persistReorderSnapshot(tx, {
        runDate,
        recommendations,
        mode: 'idempotent',
      }),
    );
    return withRequestId(
      NextResponse.json({
        ok: true,
        runId: result.id,
        duplicate: !result.created && !result.replaced,
        count: recommendations.length,
      }),
      requestId,
    );
  } catch (error) {
    logServerError('api.cron-reorder', requestId, error);
    try {
      await db.transaction((tx) =>
        recordReorderFailure(
          tx,
          runDate,
          error instanceof Error ? error.message : 'Unknown error',
        ),
      );
    } catch (failureError) {
      logServerError('api.cron-reorder.record-failure', requestId, failureError);
    }
    return withRequestId(
      NextResponse.json({ ok: false, error: 'Recommendation run failed' }, { status: 500 }),
      requestId,
    );
  }
}
