import { unsupportedLocaleResponse } from '@/utils/storedLocale';
import { getBaseUrlForSite } from '@/utils/serverUrls';
import { withMemberGuard } from '@/lib/withMemberGuard';
import { BlessingPageRepository } from '@/repositories/BlessingPageRepository';
import { BlessingRepository } from '@/repositories/BlessingRepository';
import { AnniversaryRepository } from '@/repositories/AnniversaryRepository';
import { MemberRepository } from '@/repositories/MemberRepository';
import { GuardContext } from '@/app/api/types';
import { TagNotificationService } from '@/services/TagNotificationService';

export const dynamic = 'force-dynamic';

const putHandler = async (request: Request, context: GuardContext & { params: Promise<{ siteId: string; blessingPageId: string; blessingId: string }> }) => {
  try {
    const params = await context.params;
    const siteId = params?.siteId;
    const blessingPageId = params?.blessingPageId;
    const blessingId = params?.blessingId;

    if (!siteId || !blessingPageId || !blessingId) {
      return Response.json({ error: 'Invalid parameters' }, { status: 400 });
    }

    // Verify member has access to this site
    if (context.member?.siteId !== siteId) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const user = context.user!;
    const member = context.member!;
    const body = await request.json();
    const { content, taggedMemberIds, visibleToPublic } = body;

    if (!content || !content.trim()) {
      return Response.json({ error: 'Content is required' }, { status: 400 });
    }

    if (visibleToPublic !== undefined && typeof visibleToPublic !== 'boolean') {
      return Response.json({ error: 'visibleToPublic must be a boolean' }, { status: 400 });
    }

    // Verify blessing exists
    const blessingRepo = new BlessingRepository();
    const existing = await blessingRepo.getById(blessingId);
    if (!existing || existing.siteId !== siteId) {
      return Response.json({ error: 'Blessing not found' }, { status: 404 });
    }

    // Only author or admin can edit
    if (existing.authorId !== user.userId && member.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Get locale from header
    const locale = request.headers.get('x-locale') || 'he';

    const hasTaggedMemberIds = Array.isArray(taggedMemberIds);
    const validTaggedMemberIds = hasTaggedMemberIds
      ? await TagNotificationService.filterSiteMemberIds(taggedMemberIds, siteId)
      : undefined;

    // Update blessing
    await blessingRepo.update(blessingId, {
      content,
      locale,
      taggedMemberIds: validTaggedMemberIds,
      visibleToPublic: typeof visibleToPublic === 'boolean' ? visibleToPublic : undefined,
    });

    if (validTaggedMemberIds) {
      const previouslyTagged = new Set(existing.taggedMemberIds || []);
      const newlyTagged = validTaggedMemberIds.filter((id) => !previouslyTagged.has(id));
      if (newlyTagged.length) {
        const bpRepo = new BlessingPageRepository();
        const blessingPage = await bpRepo.getById(blessingPageId);
        const memberRepo = new MemberRepository();
        const editor = await memberRepo.getById(user.userId);
        const taggedByName = editor?.displayName || user.email || 'Someone';
        try {
          const appUrl = await getBaseUrlForSite(existing.siteId);
          const event = blessingPage ? await new AnniversaryRepository().getById(blessingPage.eventId) : null;
          TagNotificationService.notifyAfterResponse({
            siteId: existing.siteId,
            taggedMemberIds: newlyTagged,
            taggedByMemberId: user.userId,
            taggedByName,
            contentType: 'blessing',
            contentLink: `${appUrl}/app/blessing/${blessingPage?.slug ?? ''}`,
            imageUrl: event?.imageUrl,
          });
        } catch {
          console.error(`[mail] kind=tag-blessing siteId=${existing.siteId} notification failed`);
        }
      }
    }

    return Response.json({ success: true });
  } catch (error) {
    const unsupported = unsupportedLocaleResponse(error);
    if (unsupported) return unsupported;
    console.error(error);
    return Response.json({ error: 'Failed to update blessing' }, { status: 500 });
  }
};

const deleteHandler = async (request: Request, context: GuardContext & { params: Promise<{ siteId: string; blessingPageId: string; blessingId: string }> }) => {
  try {
    const params = await context.params;
    const siteId = params?.siteId;
    const blessingPageId = params?.blessingPageId;
    const blessingId = params?.blessingId;

    if (!siteId || !blessingPageId || !blessingId) {
      return Response.json({ error: 'Invalid parameters' }, { status: 400 });
    }

    // Verify member has access to this site
    if (context.member?.siteId !== siteId) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const user = context.user!;
    const member = context.member!;

    // Verify blessing exists
    const blessingRepo = new BlessingRepository();
    const existing = await blessingRepo.getById(blessingId);
    if (!existing || existing.siteId !== siteId) {
      return Response.json({ error: 'Blessing not found' }, { status: 404 });
    }

    // Only author or admin can delete
    if (existing.authorId !== user.userId && member.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Soft delete
    await blessingRepo.softDelete(blessingId);

    return Response.json({ success: true });
  } catch (error) {
    console.error(error);
    return Response.json({ error: 'Failed to delete blessing' }, { status: 500 });
  }
};

export const PUT = withMemberGuard(putHandler);
export const DELETE = withMemberGuard(deleteHandler);
