import { unsupportedLocaleResponse } from '@/utils/storedLocale';
import { mailErrorText } from '@/utils/mailLog';
import { withMemberGuard } from '@/lib/withMemberGuard';
import { withReadableGuard } from '@/lib/withReadableGuard';
import { AnniversaryRepository } from '@/repositories/AnniversaryRepository';
import { AnniversaryOccurrenceRepository } from '@/repositories/AnniversaryOccurrenceRepository';
import { sendHonoreeBlessingLink } from '@/services/HonoreeInviteService';
import { GuardContext } from '@/app/api/types';
import { isCalendarSystem, type CalendarSystem } from '@/utils/calendarSystems';

export const dynamic = 'force-dynamic';

const getHandler = async (request: Request, context: GuardContext) => {
  try {
    const params = await context.params;
    const siteId = params?.siteId as string;

    if (!siteId) {
      return Response.json({ error: 'Site ID is required' }, { status: 400 });
    }

    // Verify member has access to this site
    if (context.member?.siteId !== siteId) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const url = new URL(request.url);
    const monthParam = url.searchParams.get('month');
    const yearParam = url.searchParams.get('year');
    const now = new Date();
    const month = monthParam ? parseInt(monthParam, 10) : now.getMonth();
    const year = yearParam ? parseInt(yearParam, 10) : now.getFullYear();

    // Get locale from header (injected by proxy from query param)
    const locale = request.headers.get('x-locale') || undefined;

    const repo = new AnniversaryRepository();
    // Push site-specific horizon forward and compute occurrences if needed
    await repo.ensureHebrewHorizonForYear(siteId, year);
    const events = await repo.getEventsForMonth(siteId, month, year, locale);
    return Response.json({ events });
  } catch (error) {
    console.error(error);
    return Response.json({ error: 'Failed to fetch events' }, { status: 500 });
  }
};

const postHandler = async (request: Request, context: GuardContext) => {
  try {
    const params = await context.params;
    const siteId = params?.siteId as string;

    if (!siteId) {
      return Response.json({ error: 'Site ID is required' }, { status: 400 });
    }

    // Verify member has access to this site
    if (context.member?.siteId !== siteId) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const user = context.user!;
    const member = context.member!;
    const body = await request.json();
    const { name, description, type, date, isAnnual, imageUrl, useHebrew, calendarSystem, honoreeMemberId, honoreeEmail, sendInviteNow } = body;
    if (!name || !date || !type) {
      return Response.json({ error: 'Missing fields' }, { status: 400 });
    }

    const resolvedCalendarSystem: CalendarSystem | undefined = isCalendarSystem(calendarSystem)
      ? calendarSystem
      : useHebrew === true
        ? 'jewish'
        : useHebrew === false
          ? 'gregorian'
          : undefined;

    // Get locale from header (injected by proxy from query param)
    const locale = request.headers.get('x-locale') || 'he';

    const repo = new AnniversaryRepository();
    const event = await repo.create({
      siteId,
      ownerId: user.userId,
      name,
      description,
      type,
      date: new Date(date),
      isAnnual: type !== 'other' && Boolean(isAnnual ?? true),
      createdBy: user.userId,
      imageUrl,
      calendarSystem: resolvedCalendarSystem,
      useHebrew: resolvedCalendarSystem === 'jewish' || (!isCalendarSystem(calendarSystem) && useHebrew === true),
      locale,
      honoreeMemberId: honoreeMemberId || undefined,
      honoreeEmail: honoreeMemberId ? undefined : honoreeEmail || undefined,
    });

    const occRepo = new AnniversaryOccurrenceRepository();
    const originalOccurrence = await occRepo.ensureOriginalOccurrence(event, user.userId);

    // Best-effort - a failed link send must not fail the event save itself.
    if ((honoreeMemberId || honoreeEmail) && sendInviteNow) {
      try {
        await sendHonoreeBlessingLink({
          siteId,
          event,
          honoreeMemberId: honoreeMemberId || undefined,
          honoreeEmail: honoreeMemberId ? undefined : honoreeEmail,
          authorName: (member as any).firstName || (member as any).displayName || user.email || '',
        });
      } catch (inviteError) {
        console.error(`[anniversaries] failed to send honoree blessing link: ${mailErrorText(inviteError)}`);
      }
    }

    return Response.json({ event: { ...event, originalOccurrenceId: originalOccurrence.id } }, { status: 201 });
  } catch (error) {
    const unsupported = unsupportedLocaleResponse(error);
    if (unsupported) return unsupported;
    console.error(error);
    return Response.json({ error: 'Failed to create event' }, { status: 500 });
  }
};

export const GET = withReadableGuard(getHandler);
export const POST = withMemberGuard(postHandler);
