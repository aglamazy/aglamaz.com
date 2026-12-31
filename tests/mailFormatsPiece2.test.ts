import assert from 'node:assert/strict';
import { checkMail } from 'agents-mail';
import { toAgentsMailInput, type FamCircleMailInput } from '../src/services/AgentsMailRenderer';
import {
  honoreeInviteMailInput, buildHonoreeInviteEmail, blogReviewMailInput, buildBlogReviewEmail,
  blogDecisionMailInput, buildBlogDecisionEmail, tagMailInput, buildTagNotificationEmail,
  inDayMailInput, buildInDayReminderEmail, resolveFamilyMailLocale,
} from '../src/services/FamilyMailTemplates';
import { planInDaySends } from '../src/services/InDayReminderService';
import { EmailService } from '../src/services/EmailService';
import { ResendService } from '../src/services/ResendService';

const base = { to: 'member@example.test', siteName: 'Example Family', siteBaseUrl: 'https://family.example.test' };
const unsafe = '<b>x</b>';
const date = new Date(2026, 11, 29);
let cases = 0;
function verify(input: FamCircleMailInput, rendered: { subject: string; html: string; text: string }, hasQuote: boolean) {
  assert.deepEqual(checkMail(toAgentsMailInput(input)), []);
  assert.ok(rendered.subject.trim());
  assert.ok(input.content.headline.trim());
  assert.ok(input.content.button?.label.trim());
  assert.match(rendered.html, new RegExp(`dir="${input.locale === 'he' || input.locale === 'ar' ? 'rtl' : 'ltr'}"`));
  assert.ok(!rendered.html.includes(unsafe), 'typed markup must never become a tag');
  assert.ok(rendered.html.replace(/<[^>]*>/g, '').includes('&lt;b&gt;x&lt;/b&gt;'), 'typed markup remains visible text');
  assert.ok(rendered.text.includes(unsafe));
  assert.equal((input.content.quoted?.length ?? 0) > 0, hasQuote, 'only review feedback belongs in quoted');
  assert.ok(!JSON.stringify(input.content).includes('FamCircle'));
  assert.ok(input.content.footer.includes(input.siteName));
  // Check the words readers see; the unchanged logo filename is famcircle-tree.png.
  for (const value of [rendered.subject, rendered.html.replace(/<[^>]*>/g, ''), rendered.text]) {
    assert.doesNotMatch(value, /FamCircle|\btoday\b|היום|اليوم|bugün/iu);
    assert.doesNotMatch(value, /name supplied by|שנמסר על ידי|הסוקר|verdiği ad|كما قدم/iu);
  }
  for (const link of [input.content.button, input.content.unsubscribe, ...(input.content.items?.map((i) => i.button) ?? [])]) {
    if (!link) continue;
    assert.equal(new URL(link.url).host, 'family.example.test');
    assert.ok(rendered.text.includes(link.url), 'text part retains the full link');
  }
  cases++;
}

async function main() {
  for (const locale of ['he', 'en', 'tr', 'ar']) {
    const o = { ...base, locale };
    for (const eventType of ['birthday', 'wedding', 'death', 'other'] as const) {
      const invite = { ...o, honoreeName: unsafe, authorName: unsafe, eventType, blessingLinkUrl: `${base.siteBaseUrl}/public/blessing-view/test-token` };
      const inviteInput = honoreeInviteMailInput(invite);
      verify(inviteInput, buildHonoreeInviteEmail(invite), false);
      assert.ok(inviteInput.subject.includes(base.siteName));
      assert.ok(!inviteInput.content.headline.includes(unsafe), 'a typed name never stands in a headline');
      assert.ok(inviteInput.content.lead.includes(unsafe));
    }
    for (const monthly of [false, true]) {
      const review = { ...o, postTitle: unsafe, monthly, reviewUrl: `${base.siteBaseUrl}/review/test-token` };
      verify(blogReviewMailInput(review), buildBlogReviewEmail(review), false);
      assert.ok(blogReviewMailInput(review).content.lead.includes(unsafe));
      assert.ok(blogReviewMailInput(review).subject.includes(base.siteName));
    }
    for (const decision of ['approved', 'changes_requested', 'denied'] as const) {
      const decisionOptions = { ...o, authorName: unsafe, postTitle: unsafe, decision, feedback: unsafe, postUrl: `${base.siteBaseUrl}/app/blog/post/edit` };
      const input = blogDecisionMailInput(decisionOptions);
      verify(input, buildBlogDecisionEmail(decisionOptions), decision !== 'approved');
      assert.ok(!input.content.headline.includes(unsafe));
      assert.ok(input.content.lead.includes(unsafe));
      assert.equal(input.kind, decision === 'approved' ? 'done' : 'request');
      assert.equal(input.content.quoted?.[0].text, decision === 'approved' ? undefined : unsafe);
    }
    const noFeedback = { ...o, authorName: unsafe, postTitle: unsafe, decision: 'denied' as const, postUrl: `${base.siteBaseUrl}/app/blog/post/edit` };
    verify(blogDecisionMailInput(noFeedback), buildBlogDecisionEmail(noFeedback), false);
    for (const contentType of ['blessing', 'photo', 'post'] as const) {
      const tag = { ...o, firstName: unsafe, taggedByName: unsafe, contentType, contentLink: `${base.siteBaseUrl}/app/photos` };
      verify(tagMailInput(tag), buildTagNotificationEmail(tag), false);
      assert.ok(tagMailInput(tag).subject.includes(unsafe));
      assert.ok(!tagMailInput(tag).content.headline.includes(unsafe));
      assert.equal(tagMailInput(tag).content.lead, `${tagMailInput(tag).subject}.`);
      assert.equal(tagMailInput(tag).content.pictures, undefined);
    }
    const reminder = { ...o, date, calendarUrl: `${base.siteBaseUrl}/api/track/click/test-token?url=%2Fapp%2Fcalendar`, manageLink: `${base.siteBaseUrl}/manage/test-token`, events: [
      { eventId: 'e1', eventName: unsafe, type: 'birthday' as const },
      { eventId: 'e2', eventName: unsafe, type: 'wedding' as const, yearsMarried: 25 },
      { eventId: 'e3', eventName: unsafe, type: 'death' as const, memorialUrl: `${base.siteBaseUrl}/public/memorial/grandma` },
    ] };
    verify(inDayMailInput(reminder), buildInDayReminderEmail(reminder), false);
    const reminderInput = inDayMailInput(reminder);
    assert.ok(reminderInput.subject.includes('3'));
    assert.ok(!reminderInput.subject.includes(unsafe), 'multiple-event subject uses a count');
    assert.equal(reminderInput.content.facts, undefined);
    for (const item of reminderInput.content.items!) {
      assert.ok(item.title.includes(unsafe));
      assert.doesNotMatch(item.title, /^\d+\./);
      assert.equal(item.text, undefined, 'no repeated name or date below the event title');
    }
    const single = { ...reminder, events: [reminder.events[0]] };
    verify(inDayMailInput(single), buildInDayReminderEmail(single), false);
    assert.ok(inDayMailInput(single).subject.includes(unsafe));
    assert.equal(inDayMailInput(reminder).content.pictures, undefined);
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date);
    assert.ok(reminderInput.content.lead.includes(weekday));
    assert.equal(buildInDayReminderEmail(reminder).text.split(weekday).length - 1, 1, 'weekday/date appears once in the mail');
    assert.ok(buildInDayReminderEmail(reminder).text.includes('25'));
  }
  // A brand-name regression in visible copy is still rejected (the logo URL is allowed).
  const brandedTag = { ...base, locale: 'en', firstName: unsafe, taggedByName: unsafe, contentType: 'photo' as const, contentLink: `${base.siteBaseUrl}/app/photos` };
  const tagInput = tagMailInput(brandedTag), tagRendered = buildTagNotificationEmail(brandedTag);
  assert.throws(() => verify(tagInput, { ...tagRendered, text: `${tagRendered.text}\nFamCircle` }, false), /FamCircle/);
  assert.throws(() => verify(tagInput, { ...tagRendered, html: `${tagRendered.html}<p>FamCircle</p>` }, false), /FamCircle/);
  // Full event lines, including Hebrew's irregular year counts, remain in item titles.
  const reminderBase = { ...base, date, calendarUrl: `${base.siteBaseUrl}/app/calendar`, manageLink: `${base.siteBaseUrl}/manage/test-token` };
  for (const [years, phrase] of [[1, 'שנה אחת'], [2, 'שנתיים'], [12, '12 שנים']] as const) {
    const wedding = inDayMailInput({ ...reminderBase, locale: 'he', events: [{ eventId: 'w', type: 'wedding', eventName: 'דן ומירה', yearsMarried: years }] });
    assert.equal(wedding.content.items?.[0].title, `דן ומירה: ${phrase} לנישואים`);
    assert.deepEqual(checkMail(toAgentsMailInput(wedding)), []);
  }
  const englishEvents = inDayMailInput({ ...reminderBase, locale: 'en', events: [
    { eventId: 'b', type: 'birthday', eventName: 'Dana' },
    { eventId: 'd', type: 'death', eventName: 'Moshe' },
    { eventId: 'w', type: 'wedding', eventName: 'Dan & Mira', yearsMarried: 12 },
  ] });
  assert.deepEqual(englishEvents.content.items?.map((item) => item.title), ['Dana’s birthday', 'Memorial day of Moshe', 'Dan & Mira: 12 years of marriage']);
  assert.equal(resolveFamilyMailLocale(undefined), 'he');
  assert.equal(resolveFamilyMailLocale('unknown'), 'he');
  assert.equal(resolveFamilyMailLocale('ar-SA'), 'ar');
  assert.equal(resolveFamilyMailLocale('EN-us'), 'en');

  // A refusal preserves the other recipient's plan and can be counted as failed by cron.
  const plans = planInDaySends({
    events: [{ id: 'e', siteId: 'site', name: 'Birthday', type: 'birthday', day: date.getDate(), month: date.getMonth(), isAnnual: true } as any],
    today: date, siteName: base.siteName, siteBaseUrl: base.siteBaseUrl,
    members: [
      { memberId: 'bad', email: 'bad@example.test', inDayRemindersEnabled: true },
      { memberId: 'good', email: 'good@example.test', inDayRemindersEnabled: true },
    ],
    calendarUrlFor: (id) => id === 'bad' ? 'http://family.example.test/calendar' : `${base.siteBaseUrl}/app/calendar`,
    manageLinkFor: () => `${base.siteBaseUrl}/manage/test-token`,
  });
  assert.equal(plans.length, 2);
  assert.ok('errorName' in plans[0] && plans[0].errorName === 'MailRefused');
  assert.ok(!('errorName' in plans[1]));
  assert.equal(plans[1].memberId, 'good');

  // Exercise the real Resend transport through EmailService with an isolated HTTP stub.
  const previousFetch = global.fetch;
  const previousKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 'test-placeholder';
  let payload: any;
  global.fetch = (async (_url, init) => {
    payload = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ id: 'test-mail' }), { status: 200 });
  }) as typeof fetch;
  try {
    const service = new EmailService({ carriers: {
      resend: (req) => ResendService.deliver(req),
      gmail: async () => { throw new Error('Unexpected carrier'); },
    }, record: async () => {} });
    await service.send({ kind: 'tag-notification', carrier: 'resend', to: base.to, subject: 'Test mail', html: '<p>Test</p>', text: 'Test plain text' });
    assert.equal(payload.text, 'Test plain text');
    assert.equal(payload.html, '<p>Test</p>');
  } finally {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  }
  console.log(`mailFormatsPiece2.test.ts: PASS (${cases} localized variants; refusal isolation; carrier text)`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
