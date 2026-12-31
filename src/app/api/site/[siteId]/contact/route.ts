import { NextRequest, NextResponse } from 'next/server';
import { contactRepository } from '@/repositories/ContactRepository';
import { readOutsiderInput } from '@/lib/outsiderInput';
import { adminNotificationService } from '@/services/AdminNotificationService';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  try {
    const params = await context.params;
    const siteId = params?.siteId as string;

    if (!siteId) {
      return NextResponse.json({ error: 'Site ID is required' }, { status: 400 });
    }

    const { name: typedName, email: typedEmail, message: typedMessage, honeyputValue, timeToSubmitMs } = await req.json();
    const input = readOutsiderInput({ name: typedName, email: typedEmail, message: typedMessage });
    if (!input.values) {
      return NextResponse.json({ error: input.error }, { status: 400 });
    }
    const { name, email, message } = input.values;
    let spamProbability = 0;
    if (typeof honeyputValue === 'string' && honeyputValue.trim().length > 0) {
      spamProbability += 50;
    }
    if (typeof timeToSubmitMs === 'number') {
      if (timeToSubmitMs <= 2000) {
        spamProbability += 25;
      }
      if (timeToSubmitMs <= 1000) {
        spamProbability += 25;
      }
    }

    if (spamProbability >= 50) {
      console.log('Blocked spam submission', {
        honeyputValue,
        timeToSubmitMs,
        spamProbability,
      });
      return NextResponse.json({ success: true });
    }
    const saved = await contactRepository.addContactMessage({ name, email, message, siteId });
    await adminNotificationService.notify('contact_form', { name, email, message, siteId });
    return NextResponse.json({ success: true, data: saved });
  } catch (err) {
    console.error('Contact form error:', err);
    return NextResponse.json({ error: 'Failed to submit' }, { status: 500 });
  }
}
