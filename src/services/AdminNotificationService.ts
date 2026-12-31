import { emailService } from '@/services/EmailService';
import { notificationRepository, type AdminNotification } from '../repositories/NotificationRepository';
import { adminAuth } from '../firebase/admin';
import { SiteRepository } from '@/repositories/SiteRepository';
import { resolveDigestSiteName } from './DigestTemplateService';
import { getBaseUrlForSite, getUrl, AppRoute } from '@/utils/serverUrls';
import { resolveAccountMailLocale, buildContactFormEmail, buildPendingMemberEmail, buildNewMemberEmail, buildGuestBlessingEmail, type AdminMailType, type AdminMailOptions } from './AccountMailTemplates';

export type NotificationEventType = AdminMailType;

export class AdminNotificationService {
  private async queueNotification(eventType: NotificationEventType, payload: any, siteUrl?: string) {
    const payloadWithUrl = siteUrl ? { ...payload, siteUrl } : payload;
    return notificationRepository.addNotification({ eventType, payload: payloadWithUrl });
  }

  private async sendImmediate(notification: AdminNotification) {
    const payload = notification.payload;
    const siteId = payload?.siteId;
    if (!siteId) throw new Error('Site ID missing');
    const site = await new SiteRepository().get(siteId);
    if (!site?.ownerUid) throw new Error('Site owner missing');
    const owner = await adminAuth().getUser(site.ownerUid);
    if (!owner.email) throw new Error('Site owner email missing');
    const locale = resolveAccountMailLocale(undefined, site.defaultLocale);
    const siteBaseUrl = await getBaseUrlForSite(siteId);
    const options: AdminMailOptions = {
      to: owner.email, locale, siteName: resolveDigestSiteName(site, locale, siteId), siteBaseUrl,
    };
    let message;
    switch (notification.eventType) {
      case 'contact_form':
        message = buildContactFormEmail({ ...options, name: payload.name, email: payload.email, message: payload.message });
        break;
      case 'pending_member':
        message = buildPendingMemberEmail({ ...options, name: payload.firstName, email: payload.email,
          actionUrl: await getUrl(AppRoute.ADMIN_PENDING_MEMBERS, siteId) });
        break;
      case 'new_member':
        message = buildNewMemberEmail({ ...options, name: payload.firstName, email: payload.email, role: payload.role,
          actionUrl: await getUrl(AppRoute.ADMIN_SITE_MEMBERS, siteId) });
        break;
      case 'guest_blessing':
        message = buildGuestBlessingEmail({ ...options, name: payload.authorName, email: payload.guestEmail, message: payload.content,
          actionUrl: await getUrl(AppRoute.ADMIN_DASHBOARD, siteId) });
        break;
      default:
        throw new Error('Unknown admin notification type');
    }
    await emailService.send({ ...message, kind: 'admin-notification', carrier: 'gmail', siteId, to: owner.email, lang: locale });
  }

  async notify(eventType: NotificationEventType, payload: any, siteUrl?: string) {
    // Notification failures must not undo a contact submission or a completed sign-up.
    try {
      const notification = await this.queueNotification(eventType, payload, siteUrl);
      await this.sendImmediate(notification);
      return notification;
    } catch (error) {
      console.error(`[mail] kind=${eventType} siteId=${payload?.siteId} error=${error instanceof Error ? error.name : 'UnknownError'}`);
    }
  }
}
export const adminNotificationService = new AdminNotificationService();
