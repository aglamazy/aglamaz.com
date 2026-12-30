// Shared by BlogAutogenService (monthly cron drafts) and the request-review API route
// (both the in-app "submit for review" button and, per Agla 2026-08-12, Shofar's headless
// CLI submissions) - one place that emails site admins a review-page link whenever a post
// enters 'in_review'. Previously only BlogAutogenService did this; the API route just
// returned the token/URL and relied on a human being redirected there in-browser, which
// doesn't work for a headless caller.
import { SiteRepository } from '@/repositories/SiteRepository';
import { MemberRepository, type LocalizedMemberRecord } from '@/repositories/MemberRepository';
import { resolveDigestSiteName } from '@/services/DigestTemplateService';
import { emailService } from '@/services/EmailService';
import { buildBlogReviewEmail, resolveFamilyMailLocale } from './FamilyMailTemplates';
import { getBaseUrlForSite } from '@/utils/serverUrls';
import type { EmailTrackingSendType } from '@/services/EmailTrackingService';

export async function notifyAdminsOfPendingBlogReview(params: {
  siteId: string;
  postId: string;
  postTitle: string;
  reviewToken: string;
  /** 'blog-autogen-admin' for the monthly-cron path (BlogAutogenService), so its own
   * usage-data tracking stays distinct from manual/CLI-triggered review requests. */
  sendType?: EmailTrackingSendType;
}): Promise<{ reviewUrl: string }> {
  const { siteId, postId, postTitle, reviewToken, sendType = 'blog-review-request' } = params;
  const siteRepository = new SiteRepository();
  const memberRepository = new MemberRepository();

  const baseUrl = await getBaseUrlForSite(siteId);
  const reviewUrl = `${baseUrl}/review/${reviewToken}`;

  const site = await siteRepository.get(siteId);
  const locale = resolveFamilyMailLocale(site?.defaultLocale);

  const admins = await memberRepository.listBySite(siteId, { roles: ['admin'] });
  const recipients = admins.filter((admin): admin is LocalizedMemberRecord & { email: string } => !!admin.email);

  // The review link itself must come back reliably even if a recipient's email send
  // fails - a caller (e.g. the in-app "submit for review" button) redirects the browser
  // to reviewUrl regardless of notification success, so per-recipient send failures are
  // swallowed here rather than propagated.
  await Promise.all(
    recipients.map(async (admin) => {
      try {
        if (!site) throw new Error('Site missing');
        const siteName = resolveDigestSiteName(site, locale, siteId);
        const { subject, html, text } = buildBlogReviewEmail({
          to: admin.email, locale, siteName, siteBaseUrl: baseUrl,
          postTitle, reviewUrl, monthly: sendType === 'blog-autogen-admin',
        });
        await emailService.send({
          kind: sendType,
          carrier: 'resend',
          to: admin.email,
          subject,
          html,
          text,
          lang: locale,
          tracking: { origin: baseUrl, siteId, recipientMemberId: admin.id, sendType, sendId: postId },
        });
      } catch (err) {
        console.error(`[mail] kind=${sendType} siteId=${siteId} error=${err instanceof Error ? err.name : 'UnknownError'}`);
      }
    }),
  );

  return { reviewUrl };
}
