import { getBaseUrlForSite } from '@/utils/serverUrls';
import { NextRequest } from 'next/server';
import { blogRepository } from '@/repositories/BlogRepository';
import { FamilyRepository } from '@/repositories/FamilyRepository';
import { emailService } from '@/services/EmailService';
import { buildBlogDecisionEmail, resolveFamilyMailLocale } from '@/services/FamilyMailTemplates';
import { SiteRepository } from '@/repositories/SiteRepository';
import { resolveDigestSiteName } from '@/services/DigestTemplateService';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const post = await blogRepository.getByReviewToken(token);
  if (!post) {
    return Response.json({ error: 'Review link not found or expired' }, { status: 404 });
  }
  return Response.json({ post });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;

  let body: { decision?: string; feedback?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { decision, feedback } = body;
  if (decision !== 'approved' && decision !== 'changes_requested' && decision !== 'denied') {
    return Response.json({ error: 'decision must be "approved", "changes_requested", or "denied"' }, { status: 400 });
  }
  // Fix requires feedback (a targeted correction needs to say what to fix). Deny's
  // feedback is optional (Agla, 2026-09-04) - a structural "not publishing this one"
  // signal is meaningful on its own.
  if (decision === 'changes_requested' && !feedback?.trim()) {
    return Response.json({ error: 'feedback is required when requesting changes' }, { status: 400 });
  }

  // Read post before deciding so we have siteId / authorId for the notification email
  const prePost = await blogRepository.getByReviewToken(token);
  if (!prePost) {
    return Response.json({ error: 'Review link not found or expired' }, { status: 404 });
  }

  const updated = await blogRepository.decideReview(token, decision, feedback);
  if (!updated) {
    return Response.json({ error: 'Review link not found or expired' }, { status: 404 });
  }

  // Send decision notification to the post's author
  try {
    const fam = new FamilyRepository();
    const author = await fam.getMemberByUserId(prePost.authorId, prePost.siteId);
    const authorEmail = (author as any)?.email as string | undefined;
    if (authorEmail) {
      const appUrl = await getBaseUrlForSite(prePost.siteId);
      // A published post is read among the others; one that needs work opens in the editor.
      const postUrl = decision === 'approved' ? `${appUrl}/app/blog` : `${appUrl}/app/blog/${prePost.id}/edit`;
      const locale = resolveFamilyMailLocale(author?.defaultLocale);
      const site = await new SiteRepository().get(prePost.siteId);
      if (!site) throw new Error('Site missing');
      const authorName = author?.firstName?.trim() || author?.displayName?.trim() || undefined;
      const postTitle = blogRepository.getReviewMailTitle(prePost);
      const { subject, html, text } = buildBlogDecisionEmail({
        to: authorEmail, locale, siteName: resolveDigestSiteName(site, locale, prePost.siteId),
        siteBaseUrl: appUrl, authorName, postTitle, decision, feedback, postUrl,
      });

      const authorId = (author as any)?.id as string | undefined;
      await emailService.send({
        kind: 'blog-review-decision',
        carrier: 'resend',
        siteId: prePost.siteId,
        to: authorEmail,
        subject,
        html,
        text,
        lang: locale,
        tracking: authorId && appUrl
          ? { origin: appUrl, siteId: prePost.siteId, recipientMemberId: authorId, sendType: 'blog-review-decision', sendId: prePost.id }
          : undefined,
      });
    }
  } catch (error) {
    console.error(`[mail] kind=blog-review-decision siteId=${prePost.siteId} error=${error instanceof Error ? error.name : 'UnknownError'}`);
    // Don't fail the request — the decision was already committed
  }

  // Shofar notification is NOT synchronous with this request - scripts/
  // relay-blog-feedback-to-shofar.ts relays changes_requested/denied decisions to
  // Shofar's inbox on its own periodic tick (Vercel serverless can't shell out to
  // the fleet's coordination DB directly - see that script's header for why).

  return Response.json({ success: true, post: updated });
}
