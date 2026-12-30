// Uses plain fetch — no Resend SDK dependency needed.
// Sending is gated on RESEND_API_KEY; missing key → log + no-op, never throws.

import { injectTrackingPixel } from './emailTemplates';
import { signEmailTrackingToken, buildPixelTrackingUrl, type EmailTrackingIdentity } from './EmailTrackingService';

export type { TaggedContentType } from './FamilyMailTemplates';

export interface TransactionalEmailTracking extends EmailTrackingIdentity {
  /** The site's own canonical origin (e.g. "https://aglamaz.com") - the pixel/click routes are served from it, same as every other link already baked into this email. */
  origin: string;
}

export interface TransactionalEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
  lang?: string;
  /** When set, a unique per-copy open-tracking pixel is minted and appended to `html` right before sending - the single Resend choke point every Resend send funnels through, so translation (which runs before this call) never sees or mangles the pixel tag. */
  tracking?: TransactionalEmailTracking;
}


export class ResendService {
  static isEnabled(): boolean {
    return !!process.env.RESEND_API_KEY;
  }

  /**
   * Carrier only: hand one email to the Resend REST API. Call EmailService.send, never this -
   * EmailService records every send (famcircle#201) and tests/emailSinglePath.test.ts fails
   * when this is reached from anywhere else.
   * No-ops when RESEND_API_KEY is absent — safe for local dev.
   * accepted is true only when Resend answered 2xx, false when it was skipped for the missing
   * key, so a send flow can tell "delivered" from "nothing happened".
   * From address: RESEND_FROM_EMAIL env var, defaulting to reminders@mail.famcircle.org
   * (the verified sending domain provisioned for this project).
   */
  static async deliver(params: TransactionalEmailParams): Promise<{ accepted: boolean; messageId?: string }> {
    if (!ResendService.isEnabled()) {
      console.log('[ResendService] RESEND_API_KEY not configured — skipping email to', params.to);
      return { accepted: false };
    }

    const apiKey = process.env.RESEND_API_KEY!;
    const from =
      process.env.RESEND_FROM_EMAIL ?? 'FamCircle <reminders@mail.famcircle.org>';

    let html = params.html;
    if (params.tracking) {
      const { origin, ...identity } = params.tracking;
      const token = signEmailTrackingToken(identity);
      html = injectTrackingPixel(html, buildPixelTrackingUrl(origin, token));
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html,
        text: params.text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`[ResendService] Resend API error ${response.status}: ${errorText}`);
    }
    const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
    return { accepted: true, messageId: typeof body?.id === 'string' ? body.id : undefined };
  }
}

export const resendService = ResendService;
