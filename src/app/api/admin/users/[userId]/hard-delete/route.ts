import { NextRequest, NextResponse } from 'next/server';
import { withAdminGuard } from '@/lib/withAdminGuard';
import { GuardContext } from '@/app/api/types';
import { adminAuth, initAdmin } from '@/firebase/admin';
import { MemberRepository } from '@/repositories/MemberRepository';
import { hardDeleteMember } from '../hardDeleteMember';

export const dynamic = 'force-dynamic';

/**
 * Hard delete a user - for testing and GDPR compliance
 * Minimum implementation: Delete Firebase auth + member document
 */
async function deleteHandler(
  request: NextRequest,
  context: GuardContext
): Promise<NextResponse> {
  const { member, params } = context;
  const resolvedParams = await params;
  const userId = resolvedParams?.userId as string;

  if (!userId || typeof userId !== 'string') {
    return NextResponse.json({ error: 'Invalid userId' }, { status: 400 });
  }

  // Prevent self-deletion
  if (userId === member.uid) {
    return NextResponse.json({ error: 'Cannot delete yourself' }, { status: 400 });
  }

  try {
    const memberRepo = new MemberRepository();
    const result = await hardDeleteMember({
      memberRepo,
      siteId: member.siteId,
      userId,
      deleteAuthUser: async (uid) => {
        initAdmin();
        const auth = adminAuth();
        try {
          await auth.deleteUser(uid);
        } catch (authError: any) {
          if (authError.code !== 'auth/user-not-found') throw authError;
        }
      },
    });

    if (result.kind === 'not_found') {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      deleted: {
        firebaseAuth: result.firebaseAuth,
        documents: [`member/${result.memberId}`],
      },
      message: 'User hard deleted successfully',
    });
  } catch (error) {
    console.error('Hard delete failed:', error);
    return NextResponse.json(
      {
        error: 'Failed to delete user',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

export const DELETE = withAdminGuard(deleteHandler);
