// Admin-triggered digest preview (Agla, 2026-07-24 - the "Arabic digest" incident): shows
// exactly who WOULD receive the digest and in which language, plus a rendered sample of the
// actual content, before the real cron sends anything. Sent to the invoking admin's own
// email, never to real recipients. Purely informational - never marks anyone as sent
// (DigestSendRepository is untouched here), so it can be re-run any number of times.
import { withAdminGuard } from '@/lib/withAdminGuard';
import { GuardContext } from '@/app/api/types';
import { mailErrorText } from '@/utils/mailLog';
import { nextCadenceToFire } from '@/services/DigestScheduleService';
import { buildDigestPreview, sendDigestPreviewEmails, SiteDefaultLocaleMissingError, type DigestPreview } from '@/services/DigestPreviewRenderer';

export const dynamic = 'force-dynamic';

const postHandler = async (request: Request, context: GuardContext) => {
  const params = await context.params;
  const siteId = params?.siteId as string;
  if (!siteId || context.member?.siteId !== siteId) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }
  const adminEmail = context.member?.email as string | undefined;
  if (!adminEmail) {
    return Response.json({ error: 'Admin has no email on file' }, { status: 400 });
  }

  // Two distinct questions an admin can ask, so two distinct anchors (Agla 2026-07-24):
  // 'scheduled' (default) = "what will actually be sent at the next real fire" - a dress
  // rehearsal, must use the future fireDate so edit -> re-fire -> next-day-send all agree.
  // 'now' = "what would go out if I sent this cadence right this second" - useful when
  // today's own scheduled window already passed but this period is still unsent (or you
  // just want to sanity-check current content without waiting for the schedule).
  const asOf = new URL(request.url).searchParams.get('asOf') === 'now' ? 'now' : 'scheduled';

  const now = new Date();
  const { cadence, fireDate } = nextCadenceToFire(now);
  const referenceDate = asOf === 'now' ? now : fireDate;
  let preview: DigestPreview;

  try {
    preview = await buildDigestPreview(siteId, cadence, referenceDate, asOf === 'now' ? null : fireDate);
  } catch (error) {
    if (error instanceof SiteDefaultLocaleMissingError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error('[digest-preview-send] failed to build preview', error);
    return Response.json({ error: 'Failed to build preview' }, { status: 500 });
  }

  const name = (context.member?.firstName || context.member?.displayName) as string | undefined;
  const { failed, errors } = await sendDigestPreviewEmails([{ email: adminEmail, name }], preview, siteId);
  if (failed > 0) {
    console.error(`[digest-preview-send] send failed: ${mailErrorText(errors[0]?.error)}`);
    return Response.json({ error: 'Failed to send preview' }, { status: 500 });
  }

  return Response.json({ ok: true, sentTo: adminEmail });
};

export const POST = withAdminGuard(postHandler);
