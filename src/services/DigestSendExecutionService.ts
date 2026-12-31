// The one real "compile + build + translate + send + markSent" path for a digest cadence -
// extracted from /api/cron/digest so the scheduled cron AND the admin-triggered publish-now
// action (Agla, 2026-07-24) share the exact same send logic. Two callers hand-rolling their
// own copy is exactly the drift that caused the "Arabic digest" incident at the
// recipient/locale-resolution layer - not repeating that mistake at the send layer too.
import type { ISite } from '@/entities/Site';
import type { DigestCadence } from '@/repositories/DigestSendRepository';
import { digestSendRepository } from '@/repositories/DigestSendRepository';
import type { DigestRecipientPlan } from '@/services/DigestSendPlanService';
import { prepareDigestMail } from '@/services/DigestMailService';
import { buildDigestEmail } from '@/services/DigestMailTemplates';
import { generateReadToken } from '@/services/ReadTokenService';
import { signEmailTrackingToken } from '@/services/EmailTrackingService';
import { emailService } from '@/services/EmailService';

export interface DigestSendExecutionResult {
  sent: number;
  /** Sends Resend never received (no RESEND_API_KEY) - not counted as sent (famcircle#182). */
  skipped: number;
  failed: number;
  errors: Array<{ memberId: string; error: unknown }>;
}

/**
 * Sends the given cadence's digest to the given (already-resolved) recipients and marks
 * each successful send in DigestSendRepository. Caller decides who's in `recipients` -
 * this function doesn't dedup or filter, it just sends and records. `referenceDate` drives
 * the compiled content's past/coming windows (see DigestCompilerService).
 */
export async function executeDigestSend(
  siteId: string,
  cadence: DigestCadence,
  period: string,
  referenceDate: Date,
  site: ISite,
  recipients: DigestRecipientPlan[],
): Promise<DigestSendExecutionResult> {
  if (recipients.length === 0) {
    return { sent: 0, skipped: 0, failed: 0, errors: [] };
  }

  const optionsFor = await prepareDigestMail(siteId, cadence, referenceDate, site);

  // Built per-member (not once per site): the greeting names the actual recipient, and
  // each member may read in a different locale. Parallel, not sequential (Agla,
  // 2026-07-24): a serial loop over many recipients widens the window a deploy cutover or
  // timeout can cut it off in - Promise.allSettled sends everyone concurrently.
  const results = await Promise.allSettled(
    recipients.map(async ({ member, locale: recipientLocale }) => {
      const recipientName = member.firstName || member.displayName || member.email;
      // Grants THIS member read-only access to their own site with no login prompt when
      // they click a link from the email (famcircle#127) - never accepted by write routes.
      // ReadTokenService's memberId claim resolves via MemberRepository.getByUid on
      // verification (src/utils/serverAuth.ts:getMemberFromReadToken) - it must be the
      // Firebase Auth uid, not the Firestore doc id (member.id); those are two distinct
      // fields on IMember and can differ.
      const readOnlyToken = generateReadToken({ memberId: member.uid, siteId });
      // Same identity the open pixel below is signed with - reused here (not re-derived) so
      // a click and an open on the same copy are provably the same (siteId, recipientMemberId,
      // sendType, sendId) tuple, one token per concern rather than one shared token doing both.
      const emailTrackingClickToken = signEmailTrackingToken({
        siteId,
        recipientMemberId: member.id,
        sendType: 'digest',
        sendId: `${cadence}:${period}`,
      });
      const options = await optionsFor({
        to: member.email, locale: recipientLocale, recipientName, readOnlyToken, emailTrackingClickToken,
      });
      const { subject, html, text } = buildDigestEmail(options);

      const delivered = await emailService.send({
        kind: 'digest',
        carrier: 'resend',
        to: member.email,
        subject,
        html,
        text,
        lang: options.locale,
        tracking: {
          origin: options.siteBaseUrl,
          siteId,
          recipientMemberId: member.id,
          sendType: 'digest',
          sendId: `${cadence}:${period}`,
        },
      });
      await digestSendRepository.markSent(siteId, member.id, cadence, period);
      return delivered;
    }),
  );

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const errors: Array<{ memberId: string; error: unknown }> = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      if (result.value) sent++;
      else skipped++;
    } else {
      failed++;
      errors.push({ memberId: recipients[i].member.id, error: result.reason });
    }
  }

  return { sent, skipped, failed, errors };
}
