import { NextRequest, NextResponse } from 'next/server';
import { FamilyRepository } from '../../../../repositories/FamilyRepository';
import { buildSignupVerificationEmail, mailSenderAddress, resolveAccountMailLocale } from '@/services/AccountMailTemplates';
import { SiteRepository } from '@/repositories/SiteRepository';
import { resolveDigestSiteName } from '@/services/DigestTemplateService';
import { CONFIRMATION_LINK_HOURS } from '@/constants/confirmationLink';
import { readOutsiderInput } from '@/lib/outsiderInput';
import { emailService } from '@/services/EmailService';
import { getBaseUrlForSite, getUrl, AppRoute } from '@/utils/serverUrls';
import { shouldAutoApprove } from '@/utils/siteUtils';

export async function POST(request: NextRequest) {
  try {
    // No NEXT_SITE_ID or body siteId: only the address that received this request selects the site.
    const sites = new SiteRepository();
    const siteId = await sites.getIdByDomain(request.nextUrl.hostname.toLowerCase());
    if (!siteId) return NextResponse.json({ error: 'Site not found' }, { status: 404 });
    const site = await sites.get(siteId);
    if (!site) return NextResponse.json({ error: 'Site not found' }, { status: 404 });
    const { firstName: typedName, email: typedEmail, language } = await request.json();
    const input = readOutsiderInput({ name: typedName, email: typedEmail });
    if (!input.values) {
      return NextResponse.json({ error: input.error }, { status: 400 });
    }
    const { name: firstName, email } = input.values;

    const locale = resolveAccountMailLocale(language, site.defaultLocale);
    const familyRepository = new FamilyRepository();

    // Check if this is a demo site — if so, auto-verify and auto-approve with no email step
    if (shouldAutoApprove(site)) {
      const signupRequest = await familyRepository.createSignupRequest(
        { firstName, email, siteId, language: locale, status: 'pending_verification' },
        undefined,
        { skipNotification: true }
      );
      await familyRepository.processSignupRequest(signupRequest.id, 'system', true);
      return NextResponse.json({ success: false, autoApproved: true });
    }

    // Standard flow: create verification token and send email
    const verificationToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + CONFIRMATION_LINK_HOURS * 60 * 60 * 1000);

    await familyRepository.createSignupRequest({
      firstName,
      email,
      siteId,
      verificationToken,
      language: locale,
      expiresAt,
      status: 'pending_verification'
    });

    // Send verification email
    const verificationUrl = await getUrl(
      AppRoute.AUTH_SIGNUP_VERIFY,
      siteId,
      undefined,
      { token: verificationToken }
    );

    try {
      const message = buildSignupVerificationEmail({
        to: email, locale, verificationUrl, fromAddress: mailSenderAddress(process.env.GMAIL_FROM_EMAIL),
        siteName: resolveDigestSiteName(site, locale, siteId), siteBaseUrl: await getBaseUrlForSite(siteId),
      });
      await emailService.send({ ...message, kind: 'signup-verification', carrier: 'gmail', siteId, to: email, lang: locale });

      // Mark email_verified flag on the signup request doc
      const emailKey = email.toLowerCase().trim();
      const documentKey = `${emailKey}_${siteId}`;
      const crypto = require('crypto');
      const documentId = crypto.createHash('sha256').update(documentKey).digest('hex');

      await familyRepository.updateSignupRequestEmailVerified(documentId);

    } catch (emailError) {
      console.error(`[mail] kind=signup-verification siteId=${siteId} error=${emailError instanceof Error ? emailError.name : 'UnknownError'}`);
      return NextResponse.json(
        { error: 'Failed to send verification email' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Verification email sent successfully',
      data: {
        email
      }
    });

  } catch (error) {
    console.error(`[mail] kind=signup-verification error=${error instanceof Error ? error.name : 'UnknownError'}`);
    return NextResponse.json(
      { error: 'Failed to send verification email' },
      { status: 500 }
    );
  }
}
