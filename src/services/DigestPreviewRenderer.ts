// The admin's check of the digest - used by BOTH the button (digest-preview-send/route.ts) and
// the daily run the day before a send (cron/digest-preview/route.ts), so the two can never
// drift apart, and built by the same builder as the real send (Agla 2026-07-27).
import type { DigestCadence } from '@/repositories/DigestSendRepository';
import { periodKeyFor } from '@/repositories/DigestSendRepository';
import { prepareDigestMail } from '@/services/DigestMailService';
import { buildDigestRehearsalEmail } from '@/services/DigestMailTemplates';
import { resolveDigestRecipients, SiteDefaultLocaleMissingError } from '@/services/DigestSendPlanService';
import { emailService } from '@/services/EmailService';

export { SiteDefaultLocaleMissingError };

export interface PreviewAdmin {
  email: string;
  name?: string;
}

export interface DigestPreview {
  recipientCount: number;
  /** The mail as this admin gets it: in the site's language, with the admin's own name. */
  mailFor(admin: PreviewAdmin): Promise<{ subject: string; html: string; text: string; lang: string }>;
}

export async function buildDigestPreview(
  siteId: string,
  cadence: DigestCadence,
  referenceDate: Date,
  sendsAt: Date | null,
): Promise<DigestPreview> {
  const { site, recipients } = await resolveDigestRecipients(
    siteId, cadence, periodKeyFor(cadence, referenceDate), { onlyUnsent: false },
  );
  const optionsFor = await prepareDigestMail(siteId, cadence, referenceDate, site);
  return {
    recipientCount: recipients.length,
    async mailFor(admin) {
      const options = await optionsFor({ to: admin.email, locale: site.defaultLocale!, recipientName: admin.name });
      const { subject, html, text } = buildDigestRehearsalEmail({
        ...options,
        sendsAt,
        recipients: recipients.map(({ member, locale, localeSource }) => ({
          email: member.email, locale, choseLanguage: localeSource === 'member',
        })),
      });
      return { subject, html, text, lang: options.locale! };
    },
  };
}

export interface SendDigestPreviewResult {
  sent: number;
  failed: number;
  errors: Array<{ to: string; error: unknown }>;
}

/**
 * The one place that decides what a failed check mail means, for the button and for the daily
 * run (Agla 2026-08-20): "preview receiving = cron will be received."
 */
export async function sendDigestPreviewEmails(
  admins: PreviewAdmin[],
  preview: DigestPreview,
  siteId: string,
): Promise<SendDigestPreviewResult> {
  const results = await Promise.allSettled(admins.map(async (admin) => {
    const mail = await preview.mailFor(admin);
    return emailService.send({ kind: 'digest-preview', carrier: 'resend', to: admin.email, siteId, ...mail });
  }));
  const errors = results.flatMap((result, i) =>
    result.status === 'rejected' ? [{ to: admins[i].email, error: result.reason as unknown }] : []);
  return { sent: results.length - errors.length, failed: errors.length, errors };
}
