// Event-triggered notification path (parallel to the date-computed cron/reminders pipeline):
// fires immediately at content-write time instead of waiting for a poll pass.

import { after } from 'next/server';
import { MemberRepository } from '@/repositories/MemberRepository';
import { buildTagNotificationEmail, resolveFamilyMailLocale, type TaggedContentType } from './FamilyMailTemplates';
import { SiteRepository } from '@/repositories/SiteRepository';
import { resolveDigestSiteName } from './DigestTemplateService';
import { getBaseUrlForSite } from '@/utils/serverUrls';
import { emailService } from '@/services/EmailService';
import { mailPictureService } from '@/services/MailPictureService';

export interface NotifyTaggedMembersParams {
  siteId: string;
  siteName?: string;
  taggedMemberIds: string[];
  /** Member doc id of whoever added the tags — excluded from notification if self-tagged */
  taggedByMemberId: string;
  taggedByName: string;
  contentType: TaggedContentType;
  contentLink: string;
  /** Representative photo for the tagged content, resolved by the caller per contentType - omitted when none exists. */
  imageUrl?: string;
}

export class TagNotificationService {
  /**
   * Resolves memberIds to real members of the given site, deduped.
   * Callers should persist only this filtered list, so a stray/foreign id
   * never lands in taggedMemberIds.
   */
  static async filterSiteMemberIds(memberIds: string[] | undefined, siteId: string): Promise<string[]> {
    if (!memberIds || !memberIds.length) return [];
    const memberRepo = new MemberRepository();
    const unique = Array.from(new Set(memberIds.filter((id) => typeof id === 'string' && id.trim())));
    const members = await Promise.all(unique.map((id) => memberRepo.getById(id)));
    return unique.filter((id, i) => members[i]?.siteId === siteId);
  }

  /**
   * For a route: the answer goes out at once, the mails after it. A photo tagged while it is
   * uploaded has no preview yet, and the wait for it must not hold the request.
   */
  static notifyAfterResponse(params: NotifyTaggedMembersParams): void {
    after(() => TagNotificationService.notifyTaggedMembers(params));
  }

  /** Sends a "you were tagged" email to each member, skipping the tagger and members without an email. */
  static async notifyTaggedMembers(params: NotifyTaggedMembersParams): Promise<void> {
    const { siteId, taggedMemberIds, taggedByMemberId, taggedByName, contentType, contentLink } = params;
    if (!taggedMemberIds.some((memberId) => memberId !== taggedByMemberId)) return;

    const picture = params.imageUrl ? await mailPictureService.findSoon(params.imageUrl) : null;
    const memberRepo = new MemberRepository();

    for (const memberId of taggedMemberIds) {
      if (memberId === taggedByMemberId) continue;

      try {
        const member = await memberRepo.getById(memberId);
        if (!member || member.siteId !== siteId || !member.email) continue;

        const lang = resolveFamilyMailLocale(member.defaultLocale);
        const origin = await getBaseUrlForSite(siteId);
        const site = await new SiteRepository().get(siteId);
        if (!site) throw new Error('Site missing');
        if (new URL(contentLink).origin !== origin) throw new Error('Content host mismatch');
        const { subject, html, text } = buildTagNotificationEmail({
          to: member.email, locale: lang, siteBaseUrl: origin,
          siteName: resolveDigestSiteName(site, lang, siteId),
          firstName: member.firstName || member.displayName || member.email,
          taggedByName, contentType, contentLink, ...(picture ? { picture } : {}),
        });

        await emailService.send({
          kind: 'tag-notification',
          carrier: 'resend',
          siteId,
          to: member.email,
          subject,
          html,
          text,
          lang,
          tracking: origin
            ? {
                origin,
                siteId,
                recipientMemberId: member.id,
                sendType: 'tag-notification',
                sendId: contentLink,
              }
            : undefined,
        });
      } catch (error) {
        console.error(`[mail] kind=tag-notification siteId=${siteId} error=${error instanceof Error ? error.name : 'UnknownError'}`);
      }
    }
  }
}
