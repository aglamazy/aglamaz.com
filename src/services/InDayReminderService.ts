// Pure logic for the in-day reminder cron (docs/family-digest-formats-spec.md §2).
// Kept free of Firestore/network I/O so it can be unit-tested directly, mirroring
// the ReminderComputationService pattern used by the lead-time cron.

import type { AnniversaryEvent, AnniversaryType } from '@/entities/Anniversary';
import type { MailPictureFile } from './MailPictureService';
import { buildInDayReminderEmail, resolveFamilyMailLocale } from './FamilyMailTemplates';

const IN_DAY_EVENT_TYPES: readonly AnniversaryType[] = ['birthday', 'death', 'wedding'];

/**
 * Events for the queried month/year whose (already display-resolved) day matches today.
 * Trusts ev.month/day/year as returned by AnniversaryRepository.getEventsForMonth, which
 * for Hebrew-tracked events are already overwritten to the occurrence being shown for the
 * queried month (see AnniversaryEvent's originalDate/... doc comment) - exactly the
 * "today" occurrence we want, not the event's original creation date.
 */
export function filterTodaysOccurrences(events: AnniversaryEvent[], today: Date): AnniversaryEvent[] {
  return events.filter((ev) => {
    if (!IN_DAY_EVENT_TYPES.includes(ev.type)) return false;
    if (ev.day !== today.getDate()) return false;
    return ev.isAnnual || ev.year === today.getFullYear();
  });
}

/**
 * Years since the wedding, for "N years of marriage" in-day copy. Must use originalYear over
 * year - for Hebrew-tracked events, getEventsForMonth overwrites year to the display occurrence
 * being shown, not the year the couple actually married (see AnniversaryEvent's doc comment).
 */
function computeYearsMarried(event: AnniversaryEvent, today: Date): number | undefined {
  const marriageYear = event.originalYear ?? event.year;
  if (typeof marriageYear !== 'number') return undefined;
  const years = today.getFullYear() - marriageYear;
  return years > 0 ? years : undefined;
}

export interface InDayCandidateMember {
  memberId: string;
  email?: string | null;
  inDayRemindersEnabled: boolean;
  defaultLocale?: string;
  firstName?: string;
  displayName?: string;
}

export interface InDayRenderedPlan {
  memberId: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  lang: string;
}

export type InDayEmailPlan = InDayRenderedPlan | { memberId: string; to: string; lang: string; errorName: string };

export function planInDaySends(params: {
  events: AnniversaryEvent[];
  today: Date;
  members: InDayCandidateMember[];
  siteName: string;
  siteBaseUrl: string;
  /** Per-member calendar link - lets the caller wrap it in a click-tracking redirect unique to each recipient (still the same real calendar destination for everyone). */
  calendarUrlFor: (memberId: string) => string;
  manageLinkFor: (memberId: string) => string;
  /** Public memorial page URL per event id, pre-resolved by the caller (isPublic lookup requires Firestore I/O, kept out of this pure function). */
  memorialUrlByEventId?: Record<string, string>;
  /** The picture a mail may show per event id, found by the caller for the same reason. */
  pictureByEventId?: Record<string, MailPictureFile>;
}): InDayEmailPlan[] {
  const { events, today, members, siteName, siteBaseUrl, calendarUrlFor, manageLinkFor, memorialUrlByEventId, pictureByEventId } = params;
  const todaysEvents = filterTodaysOccurrences(events, today);
  if (todaysEvents.length === 0) return [];

  const plans: InDayEmailPlan[] = [];
  for (const member of members) {
    if (!member.email) continue;
    if (!member.inDayRemindersEnabled) continue;

    // The honoree of an event never gets notified about their own birthday/anniversary -
    // exclude only the event(s) about them, not the member entirely, since a member can be
    // the honoree of one today-event while still opted in for another today-event.
    const eventsForMember = todaysEvents.filter((ev) => ev.honoreeMemberId !== member.memberId);
    if (eventsForMember.length === 0) continue;

    const lang = resolveFamilyMailLocale(member.defaultLocale);
    try {
      const calendarUrl = calendarUrlFor(member.memberId);
      const { subject, html, text } = buildInDayReminderEmail({
        to: member.email, locale: lang, siteName, siteBaseUrl, date: today,
        events: eventsForMember.map((ev) => ({
          eventId: ev.id, type: ev.type, eventName: ev.name,
          yearsMarried: ev.type === 'wedding' ? computeYearsMarried(ev, today) : undefined,
          memorialUrl: memorialUrlByEventId?.[ev.id],
          picture: pictureByEventId?.[ev.id],
        })),
        calendarUrl, manageLink: manageLinkFor(member.memberId),
      });
      plans.push({ memberId: member.memberId, to: member.email, subject, html, text, lang });
    } catch (error) {
      plans.push({ memberId: member.memberId, to: member.email, lang,
        errorName: error instanceof Error ? error.name : 'UnknownError' });
    }
  }

  return plans;
}
