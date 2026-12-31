import { NextResponse } from 'next/server';
import { initAdmin, adminAuth } from '@/firebase/admin';
import { FamilyRepository } from '@/repositories/FamilyRepository';
import { buildInviteVerificationEmail, mailSenderAddress, resolveAccountMailLocale } from '@/services/AccountMailTemplates';
import { SiteRepository } from '@/repositories/SiteRepository';
import { resolveDigestSiteName } from '@/services/DigestTemplateService';
import { CONFIRMATION_LINK_HOURS } from '@/constants/confirmationLink';
import { readOutsiderInput } from '@/lib/outsiderInput';
import { emailService } from '@/services/EmailService';
import { randomUUID } from 'crypto';
import { getBaseUrlForSite, getUrl, AppRoute } from '@/utils/serverUrls';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!token) {
      return NextResponse.json({ error: 'Missing invite token' }, { status: 400 });
    }

    const { name: typedName, email: typedEmail, language } = await request.json().catch(() => ({}));
    const input = readOutsiderInput({ name: typedName, email: typedEmail });
    if (!input.values) {
      return NextResponse.json({ error: input.error }, { status: 400 });
    }
    const { name, email } = input.values;

    initAdmin();
    const repo = new FamilyRepository();
    const invite = await repo.getInviteByToken(token);
    if (!invite) {
      return NextResponse.json({ error: 'Invite not found', code: 'invite/not-found' }, { status: 404 });
    }

    if (invite.status === 'expired') {
      return NextResponse.json({ error: 'Invite expired', code: 'invite/expired' }, { status: 410 });
    }

    if (invite.status === 'revoked') {
      return NextResponse.json({ error: 'Invite revoked', code: 'invite/revoked' }, { status: 410 });
    }

    const normalizedEmail = email.toLowerCase();
    let userRecord;
    try {
      userRecord = await adminAuth().getUserByEmail(normalizedEmail);
      if (name && userRecord.displayName !== name) {
        await adminAuth().updateUser(userRecord.uid, { displayName: name });
        userRecord = await adminAuth().getUser(userRecord.uid);
      }
    } catch (err: any) {
      if (err?.code === 'auth/user-not-found') {
        userRecord = await adminAuth().createUser({
          email: normalizedEmail,
          displayName: name,
        });
      } else {
        console.error('[invite][register] failed to load user', err);
        throw err;
      }
    }

    // Check if user is already a member of this site
    const existingMember = await repo.getMemberByUserId(userRecord.uid, invite.siteId);
    if (existingMember) {
      return NextResponse.json({
        error: 'You are already a member of this site',
        code: 'invite/already-member'
      }, { status: 409 });
    }

    const firstName = name;
    const verificationToken = randomUUID();
    const expiresAt = new Date(Date.now() + CONFIRMATION_LINK_HOURS * 60 * 60 * 1000);

    const site = await new SiteRepository().get(invite.siteId);
    if (!site) throw new Error('Site missing');
    const locale = resolveAccountMailLocale(language, site.defaultLocale);

    const signupRequest = await repo.createSignupRequest({
      firstName,
      email: normalizedEmail,
      siteId: invite.siteId,
      status: 'pending_verification',
      userId: userRecord.uid,
      source: 'invite',
      inviteToken: invite.token,
      invitationId: invite.id,
      invitedBy: invite.inviterId,
      email_verified: false,
      verificationToken,
      expiresAt,
      language: locale,
    });

    const verificationUrl = await getUrl(
      AppRoute.AUTH_INVITE_VERIFY,
      invite.siteId,
      { token: invite.token },
      { code: verificationToken }
    );

    try {
      const message = buildInviteVerificationEmail({
        to: normalizedEmail, locale, verificationUrl, fromAddress: mailSenderAddress(process.env.GMAIL_FROM_EMAIL),
        siteName: resolveDigestSiteName(site, locale, invite.siteId), siteBaseUrl: await getBaseUrlForSite(invite.siteId),
      });
      await emailService.send({ ...message, kind: 'invite-verification', carrier: 'gmail', siteId: invite.siteId, to: normalizedEmail, lang: locale });
    } catch (emailError) {
      console.error(`[mail] kind=invite-verification siteId=${invite.siteId} error=${emailError instanceof Error ? emailError.name : 'UnknownError'}`);
      return NextResponse.json({ error: 'Failed to send verification email' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      signupRequestId: signupRequest.id,
      status: signupRequest.status,
    });
  } catch (error) {
    console.error('[invite][register] failed', error);
    return NextResponse.json({ error: 'Failed to prepare invite signup' }, { status: 500 });
  }
}
