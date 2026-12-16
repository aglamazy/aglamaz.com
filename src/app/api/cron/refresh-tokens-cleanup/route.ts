// Daily cron (famcircle#207 item 5): delete refreshTokens entries past their expiresAt.
// Used entries stay until they expire so reuse stays detectable; this is what removes them.
// Schedule: 30 3 * * * (03:30 UTC) - configured in vercel.json.
// Auth: Vercel Cron sends Authorization: Bearer {CRON_SECRET}. dryRun=true counts without
// deleting, for the cron-auth dead-man probe (scripts/lib/cronAuthCheck.ts).

import { NextRequest, NextResponse } from 'next/server';
import { withServiceCall } from 'agents-observe/next';
import { reportCronSchedulerRejected } from '@/services/CronAuthReport';
import { RefreshTokenRepository } from '@/repositories/RefreshTokenRepository';

export const dynamic = 'force-dynamic';

async function getHandler(request: NextRequest) {
  if (!process.env.CRON_SECRET) {
    console.error('[cron/refresh-tokens-cleanup] CRON_SECRET environment variable is not set');
    return NextResponse.json({ error: 'Server misconfiguration: CRON_SECRET not set' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    reportCronSchedulerRejected('/api/cron/refresh-tokens-cleanup');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (request.nextUrl.searchParams.get('dryRun') === 'true') {
    return NextResponse.json({ ok: true, dryRun: true });
  }

  const deleted = await new RefreshTokenRepository().deleteExpired(new Date());
  console.log(`[cron/refresh-tokens-cleanup] deleted=${deleted}`);
  return NextResponse.json({ ok: true, deleted });
}

export const GET = withServiceCall(getHandler);
