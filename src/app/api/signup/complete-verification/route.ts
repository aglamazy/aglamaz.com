import { NextRequest, NextResponse } from 'next/server';
import { ConfirmationLinkTooOldError, FamilyRepository } from '@/repositories/FamilyRepository';
import { adminNotificationService } from '@/services/AdminNotificationService';
import { sentMessageRepository } from '@/repositories/SentMessageRepository';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token, userId } = body;

    if (!token || !userId) {
      return NextResponse.json(
        { error: 'Missing token or user ID' },
        { status: 400 }
      );
    }

    // Complete the verification with user ID
    const familyRepository = new FamilyRepository();
    const signupRequest = await familyRepository.verifySignupRequest(token, userId);

    await adminNotificationService.notify('pending_member', {
      userId,
      siteId: signupRequest.siteId,
      firstName: signupRequest.firstName,
      email: signupRequest.email,
    });

    // Mark as sent so the login API side-effect won't send a duplicate
    const email = signupRequest.email.toLowerCase().trim();
    const key = `${signupRequest.siteId}_${email}`;
    await sentMessageRepository.markSent('pending_member_reminder', key);

    return NextResponse.json({
      success: true,
      message: 'Verification completed successfully',
      data: {
        userId,
        status: 'pending'
      }
    });

  } catch (error) {
    if (error instanceof ConfirmationLinkTooOldError) {
      return NextResponse.json({ error: error.message, code: 'signup/link-too-old' }, { status: 410 });
    }
    console.error('Complete verification error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to complete verification' },
      { status: 400 }
    );
  }
} 