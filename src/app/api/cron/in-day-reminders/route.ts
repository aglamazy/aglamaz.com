// Daily cron: same-day nudge for members whose family calendar has an occurrence TODAY
// (birthday, death/yahrzeit, or wedding anniversary) - silent on every other day.
// Schedule: 10 6 * * * (06:10 UTC) — configured in vercel.json.
// Auth: Vercel Cron sends Authorization: Bearer {CRON_SECRET}; same secret used for manual curl tests.
// Per docs/family-digest-formats-spec.md §2 - unified single toggle (inDayRemindersEnabled),
// no per-topic granularity. This is a NEW mechanism, not an extension of the lead-time
// src/app/api/cron/reminders/route.ts (which §5 of the spec retires).

import { NextRequest, NextResponse } from 'next/server';
import { withServiceCall } from 'agents-observe/next';
import { AnniversaryRepository } from '@/repositories/AnniversaryRepository';
import { MemberRepository } from '@/repositories/MemberRepository';
import { SiteRepository } from '@/repositories/SiteRepository';
import { BlessingPageRepository } from '@/repositories/BlessingPageRepository';
import { notificationPreferencesRepository } from '@/repositories/NotificationPreferencesRepository';
import { emailService } from '@/services/EmailService';
import { pingSendFlow } from '@/services/DeadmanPing';
import { reportCronSchedulerRejected } from '@/services/CronAuthReport';
import { mailPictureService, type MailPictureFile } from '@/services/MailPictureService';
import { planInDaySends, filterTodaysOccurrences } from '@/services/InDayReminderService';
import {
  buildReminderPreferenceLink,
  signReminderPreferenceToken,
} from '@/services/ReminderPreferenceLinkService';
import { signEmailTrackingToken, buildClickTrackingUrl } from '@/services/EmailTrackingService';
import { AppRoute } from '@/utils/urls';
import { getBaseUrlForSite, getUrl } from '@/utils/serverUrls';
import type { ISite } from '@/entities/Site';

export const dynamic = 'force-dynamic';

function getSiteName(site: ISite): string {
  if (site.name) return site.name;
  for (const locale of ['he', 'en', 'tr']) {
    const n = site.locales?.[locale]?.name;
    if (n) return n;
  }
  return '';
}

async function getHandler(request: NextRequest) {
  if (!process.env.CRON_SECRET) {
    console.error('[cron/in-day-reminders] CRON_SECRET environment variable is not set');
    return NextResponse.json({ error: 'Server misconfiguration: CRON_SECRET not set' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    reportCronSchedulerRejected('/api/cron/in-day-reminders');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const annivRepo = new AnniversaryRepository();
  const memberRepo = new MemberRepository();
  const siteRepo = new SiteRepository();
  const blessingPageRepo = new BlessingPageRepository();

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Optional single-recipient scope for manual real-path verification (avoids emailing the whole site).
  const memberIdFilter = request.nextUrl.searchParams.get('memberId');

  let totalSent = 0;
  let totalSkipped = 0;
  let totalFailed = 0;
  let sites: ISite[] = [];

  try {
    sites = await siteRepo.listAll();
  } catch (err) {
    console.error('[cron/in-day-reminders] failed to list sites:', err);
    return NextResponse.json({ error: 'Failed to list sites' }, { status: 500 });
  }

  for (const site of sites) {
    const siteId = site.id;
    try {
      // F7-A (famcircle#119): the admin send-settings table is the ONE thing every send
      // route checks before firing.
      if (!siteRepo.resolveSendSettings(site).inDayReminders) {
        console.log(`[cron/in-day-reminders] skipped (send-settings off): site=${siteId}`);
        continue;
      }

      await annivRepo.ensureHebrewHorizonForYear(siteId, today.getFullYear());
      const events = await annivRepo.getEventsForMonth(siteId, today.getMonth(), today.getFullYear());
      const todaysEvents = filterTodaysOccurrences(events, today);

      if (todaysEvents.length === 0) {
        // Silent day for this site - skip member/prefs reads entirely.
        continue;
      }

      const siteName = getSiteName(site);
      let members = await memberRepo.listActiveMembers(siteId);
      if (memberIdFilter) {
        members = members.filter((m) => m.id === memberIdFilter);
      }
      const prefs = await Promise.all(members.map((m) => notificationPreferencesRepository.get(m.id, siteId)));

      // Per-site canonical domain, not the cron request's runtime host - a request against
      // localhost or a Vercel preview deployment must never bake that host into a sent link.
      const calendarUrl = await getUrl(AppRoute.APP_CALENDAR, siteId);
      const siteBaseUrl = await getBaseUrlForSite(siteId);

      // Death events may already have a standing memorial page - link straight to it when
      // it's public, instead of the generic calendar (famcircle#67). Single, non-year-pinned
      // page per src/app/app/calendar/page.tsx's blessingPages[0] precedent for death events.
      const memorialUrlByEventId: Record<string, string> = {};
      for (const ev of todaysEvents) {
        if (ev.type !== 'death') continue;
        const slug = ev.blessingPages?.[0]?.slug;
        if (!slug) continue;
        try {
          const page = await blessingPageRepo.getBySlug(slug);
          if (page?.isPublic) {
            memorialUrlByEventId[ev.id] = new URL(`/public/memorial/${slug}`, siteBaseUrl).toString();
          }
        } catch (err) {
          console.error(`[cron/in-day-reminders] error resolving memorial page for event=${ev.id}:`, err);
        }
      }

      const pictureByEventId: Record<string, MailPictureFile> = {};
      await Promise.all(todaysEvents.map(async (ev) => {
        const picture = ev.imageUrl ? await mailPictureService.find(ev.imageUrl) : null;
        if (picture) pictureByEventId[ev.id] = picture;
      }));

      // Groups this batch's tracking events (one per site per day) - per-copy uniqueness
      // still comes from recipientMemberId in the signed token, not from this id.
      const sendId = today.toISOString().slice(0, 10);

      const plans = planInDaySends({
        events,
        today,
        siteName,
        siteBaseUrl,
        calendarUrlFor: (memberId) =>
          buildClickTrackingUrl(
            siteBaseUrl,
            signEmailTrackingToken({ siteId, recipientMemberId: memberId, sendType: 'in-day-reminder', sendId }),
            calendarUrl,
          ),
        members: members.map((m, i) => ({
          memberId: m.id,
          email: m.email,
          inDayRemindersEnabled: prefs[i].inDayRemindersEnabled,
          defaultLocale: m.defaultLocale,
          firstName: m.firstName,
          displayName: m.displayName,
        })),
        manageLinkFor: (memberId) =>
          buildReminderPreferenceLink(
            siteBaseUrl,
            signReminderPreferenceToken({ memberId, siteId, topic: 'birthday' }),
          ),
        memorialUrlByEventId,
        pictureByEventId,
      });

      for (const plan of plans) {
        if ('errorName' in plan) {
          totalFailed++;
          console.error(`[mail] kind=in-day-reminder siteId=${siteId} error=${plan.errorName}`);
          continue;
        }
        try {
          const delivered = await emailService.send({
            kind: 'in-day-reminder',
            carrier: 'resend',
            to: plan.to,
            subject: plan.subject,
            html: plan.html,
            text: plan.text,
            lang: plan.lang,
            tracking: {
              origin: siteBaseUrl,
              siteId,
              recipientMemberId: plan.memberId,
              sendType: 'in-day-reminder',
              sendId,
            },
          });
          if (delivered) totalSent++;
          else totalSkipped++;
        } catch (memberErr) {
          totalFailed++;
          console.error(`[mail] kind=in-day-reminder siteId=${siteId} error=${memberErr instanceof Error ? memberErr.name : 'UnknownError'}`);
        }
      }
    } catch (err) {
      totalFailed++;
      console.error(`[cron/in-day-reminders] error processing site ${siteId}:`, err);
    }
  }

  console.log(
    `[cron/in-day-reminders] complete: sites=${sites.length} sent=${totalSent} skipped=${totalSkipped} failed=${totalFailed}`,
  );
  // famcircle#182: the dead-man ping means "every send this run was accepted by Resend". A failure or a
  // skipped send (no key) withholds it, so the check goes late. A day with nothing to send is a healthy run.
  // A single-member manual run (memberId filter) says nothing about the whole flow, so it never pings.
  if (totalFailed === 0 && totalSkipped === 0 && !memberIdFilter) {
    await pingSendFlow('in-day-reminders');
  }
  return NextResponse.json({
    ok: true,
    sites: sites.length,
    sent: totalSent,
    skipped: totalSkipped,
    failed: totalFailed,
  });
}

// famcircle#160 (2026-08-16): report any non-2xx response (default: only 5xx) - a cron
// route rejecting its own scheduler's call (e.g. a 401 from a stale CRON_SECRET, the
// famcircle#156 incident) is never a normal "expected client error", unlike most 4xx
// traffic elsewhere in the app. Requires AGENTS_OBSERVE_INGEST_URL/TOKEN/PROJECT_ID to
// actually deliver - no-ops safely if unset (see docs/monitoring-runbook.md).

export const GET = withServiceCall(getHandler);
