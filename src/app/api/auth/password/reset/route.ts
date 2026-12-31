import { NextRequest, NextResponse } from 'next/server';
import type { ActionCodeSettings } from 'firebase-admin/auth';
import { initAdmin, adminAuth } from '@/firebase/admin';
import { buildPasswordResetEmail, mailSenderAddress } from '@/services/AccountMailTemplates';
import { resolveFamilyMailLocale } from '@/services/FamilyMailTemplates';
import { emailService } from '@/services/EmailService';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { email, locale } = body as { email?: string; locale?: string };
    if (!email || typeof email !== 'string' || !email.trim()) {
      return NextResponse.json({ error: 'Missing email' }, { status: 400 });
    }
    const normalizedEmail = email.trim().toLowerCase();
    initAdmin();
    const auth = adminAuth();
    await auth.getUserByEmail(normalizedEmail);

    // Only configured return addresses; never trust the request URL or headers here.
    const continueBase = process.env.NEXT_PUBLIC_APP_URL || process.env.SITE_URL;
    let actionSettings: ActionCodeSettings | undefined;
    if (continueBase) {
      const url = new URL(continueBase);
      url.pathname = '/auth/login';
      actionSettings = { url: url.toString(), handleCodeInApp: true };
    }
    const resetLink = await auth.generatePasswordResetLink(normalizedEmail, actionSettings);
    const lang = resolveFamilyMailLocale(typeof locale === 'string' ? locale : undefined);
    const message = buildPasswordResetEmail({
      to: normalizedEmail, locale: lang, resetUrl: resetLink,
      fromAddress: mailSenderAddress(process.env.GMAIL_FROM_EMAIL),
    });
    await emailService.send({ ...message, kind: 'password-reset', carrier: 'gmail', to: normalizedEmail, lang });
  } catch (error) {
    // Unknown address, build failure and send failure are indistinguishable to the caller.
    console.error(`[mail] kind=password-reset error=${error instanceof Error ? error.name : 'UnknownError'}`);
  }
  return NextResponse.json({ success: true });
}
