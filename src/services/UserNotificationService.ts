import { emailService } from '@/services/EmailService';
import type { IMember } from '@/entities/Member';
import { SiteRepository } from '@/repositories/SiteRepository';
import { getBaseUrlForSite, getUrl, AppRoute } from '@/utils/serverUrls';
import { resolveDigestSiteName } from './DigestTemplateService';
import { buildWelcomeEmail, resolveAccountMailLocale } from './AccountMailTemplates';

export class UserNotificationService {
  async sendWelcomeEmail(member: Pick<IMember, 'firstName' | 'email' | 'siteId'> & { locale?: string }) {
    if (!member.email) {
      console.warn('Member email missing, skipping welcome email');
      return;
    }
    const site = await new SiteRepository().get(member.siteId);
    if (!site) throw new Error('Site missing');
    const locale = resolveAccountMailLocale(member.locale, site.defaultLocale);
    const message = buildWelcomeEmail({
      to: member.email, locale, firstName: member.firstName,
      siteName: resolveDigestSiteName(site, locale, member.siteId),
      siteBaseUrl: await getBaseUrlForSite(member.siteId),
      appUrl: await getUrl(AppRoute.APP_DASHBOARD, member.siteId),
    });
    await emailService.send({ ...message, kind: 'welcome', carrier: 'gmail', siteId: member.siteId, to: member.email, lang: locale });
  }
}
export const userNotificationService = new UserNotificationService();
