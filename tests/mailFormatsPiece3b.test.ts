// famcircle#229, piece 3b: the family digest and the admin's check of it. Made-up data only;
// the real services run with their repositories, storage and mail replaced.
process.env.VERCEL = '1';
process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET = 'bucket.example.test';

import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { getApps } from 'firebase-admin/app';
import { checkMail } from 'agents-mail';
import { toAgentsMailInput, type FamCircleMailInput } from '../src/services/AgentsMailRenderer';
import { buildDigestEmail, buildDigestRehearsalEmail, digestMailInput, digestRehearsalMailInput } from '../src/services/DigestMailTemplates';
import { buildPixelTrackingUrl } from '../src/services/EmailTrackingService';
import { injectTrackingPixel } from '../src/services/emailTemplates';
import { MailPictureService, mailPictureService, type StoredFile } from '../src/services/MailPictureService';
import { DigestCompilerService } from '../src/services/DigestCompilerService';
import { TranslationService } from '../src/services/TranslationService';
import { emailService, type EmailSendRequest } from '../src/services/EmailService';
import { executeDigestSend } from '../src/services/DigestSendExecutionService';
import { buildDigestPreview, sendDigestPreviewEmails } from '../src/services/DigestPreviewRenderer';
import { resolveDigestRecipients, SiteDefaultLocaleMissingError } from '../src/services/DigestSendPlanService';
import { digestSendRepository } from '../src/repositories/DigestSendRepository';
import { notificationPreferencesRepository } from '../src/repositories/NotificationPreferencesRepository';
import { SiteRepository } from '../src/repositories/SiteRepository';
import { MemberRepository } from '../src/repositories/MemberRepository';
import { digestEvent, digestOptions, digestPayload, digestPhoto, EMPTY, ORIGIN, picturesOf } from './helpers/digestFixture';

// A key made for this run only, for the entry and counting links.
process.env.JWT_PRIVATE_KEY = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const CADENCES = ['weekly', 'monthly'] as const;
const LOCALES = ['he', 'en', 'tr', 'ar'];
const unsafe = '<b>x</b>';
const visible = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]*>/g, '');
const passes = (input: FamCircleMailInput) => assert.deepEqual(checkMail(toAgentsMailInput(input)), []);

function everyLanguageAndCadence() {
  const subjects = new Set<string>();
  for (const cadence of CADENCES) for (const locale of LOCALES) {
    const shapes = {
      both: {},
      events: { pictures: picturesOf() },
      photos: { digest: digestPayload({ pastEvents: [], comingEvents: [] }) },
      none: { digest: digestPayload(EMPTY) },
    };
    const previews = new Set<string>();
    for (const rest of Object.values(shapes)) {
      const o = digestOptions(cadence, locale, rest);
      const input = digestMailInput(o);
      passes(input);
      passes(digestRehearsalMailInput({ ...o, sendsAt: new Date(0), recipients: [{ email: 'a@example.test', locale, choseLanguage: true }] }));
      passes(digestRehearsalMailInput({ ...o, sendsAt: null, recipients: [] }));
      const { html, text } = buildDigestEmail(o);
      assert.doesNotMatch(visible(html) + text + input.subject, /FamCircle|undefined|null/i);
      assert.ok(input.subject.includes('Example Family') && !input.content.headline.includes('Dana') && input.content.body[0].includes('Dana'));
      assert.match(html, new RegExp(`dir="${locale === 'he' || locale === 'ar' ? 'rtl' : 'ltr'}"`));
      previews.add(input.content.preview);
      subjects.add(input.subject);
    }
    assert.equal(previews.size, 4, 'the preview line says what the mail holds');
  }
  assert.equal(subjects.size, 8);
}

function emptyWeekStillReads() {
  const input = digestMailInput(digestOptions('weekly', 'en', { digest: digestPayload(EMPTY) }));
  assert.equal(input.content.sections, undefined);
  assert.equal(input.content.lead, 'There are no occasions on the family calendar for this period.');
  assert.ok(input.content.button && input.content.unsubscribe);
}

function atMostSixPhotos() {
  const ids = Array.from({ length: 9 }, (_, i) => `p${i}`);
  // p0 has no picture a mail can hold: the six are the next ones.
  const input = digestMailInput(digestOptions('monthly', 'en', {
    digest: digestPayload({ photos: ids.map((id) => digestPhoto(id, id)) }), pictures: picturesOf(...ids.slice(1)),
  }));
  const pictures = input.content.sections!.at(-1)!.pictures!;
  assert.deepEqual(pictures.map((picture) => picture.alt), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  for (const picture of pictures) assert.equal(picture.link, `${ORIGIN}/app/photos?rt=entry`);
}

function picturesBlockedNamesEveryEvent() {
  for (const locale of LOCALES) for (const pictures of [undefined, picturesOf()]) {
    const { html, text } = buildDigestEmail(digestOptions('weekly', locale, pictures ? { pictures } : {}));
    const words = visible(html.replace(/<img[^>]*>/g, ''));
    for (const name of ['Sarah', 'Moshe', 'Dan &amp; Mira']) assert.ok(words.includes(name), `${locale}: ${name}`);
    for (const name of ['Sarah', 'Moshe', 'Dan & Mira']) assert.ok(text.includes(name));
  }
}

function typedWordsStayText() {
  for (const cadence of CADENCES) for (const locale of LOCALES) {
    const o = digestOptions(cadence, locale, {
      recipientName: unsafe,
      digest: digestPayload({
        pastEvents: [],
        comingEvents: [digestEvent('x', 'other', unsafe, [2027, 0, 5], { description: unsafe, photoUrls: ['stored:sea'] })],
        photos: [digestPhoto('garden', `"${unsafe}`)],
      }),
    });
    const { subject, html, text } = buildDigestEmail(o);
    assert.ok(!html.includes(unsafe), 'typed markup never becomes a tag');
    assert.ok(visible(html).includes('&lt;b&gt;x&lt;/b&gt;') && text.includes(unsafe));
    assert.ok(!subject.includes('x</b>'));
  }
}

async function pictureRules() {
  const image = (format: 'png' | 'jpeg' | 'webp' | 'gif', width = 400, height = 240) =>
    sharp({ create: { width, height, channels: 3, background: '#888' } }).toFormat(format).toBuffer();
  const own = (name: string) => `https://firebasestorage.googleapis.com/v0/b/bucket.example.test/o/${encodeURIComponent(`gallery/u/${name}`)}?alt=media&token=original`;
  const files: Record<string, { bytes: Buffer; token?: string }> = {
    'gallery/u/good_400x400.jpg': { bytes: await image('jpeg'), token: 'lasting,second' },
    'gallery/u/good_400x400.png': { bytes: await image('png'), token: 'lasting' },
    'gallery/u/photo_400x400.webp': { bytes: await image('webp'), token: 'lasting' },
    'gallery/u/moving_400x400.gif': { bytes: await image('gif'), token: 'lasting' },
    'gallery/u/liar_400x400.jpg': { bytes: await image('gif'), token: 'lasting' },
    'gallery/u/thin_400x400.jpg': { bytes: await image('jpeg', 400, 15), token: 'lasting' },
    'gallery/u/huge_400x400.jpg': { bytes: await image('jpeg', 4001, 20), token: 'lasting' },
    'gallery/u/closed_400x400.jpg': { bytes: await image('jpeg') },
    'gallery/u/broken_400x400.jpg': { bytes: Buffer.from('no picture'), token: 'lasting' },
    'gallery/u/alone.jpg': { bytes: await image('jpeg'), token: 'original' },
  };
  const opened: string[] = [];
  const service = new MailPictureService((_bucket, name): StoredFile => {
    opened.push(name);
    return {
      exists: async () => [name in files],
      getMetadata: async () => [{ metadata: { firebaseStorageDownloadTokens: files[name].token } }],
      download: async () => [files[name].bytes],
    };
  });
  const good = await service.find(own('good.jpg'));
  assert.deepEqual(good, {
    url: 'https://firebasestorage.googleapis.com/v0/b/bucket.example.test/o/gallery%2Fu%2Fgood_400x400.jpg?alt=media&token=lasting',
    width: 400, height: 240,
  }, 'the preview, by its own lasting address, with its own size');
  assert.doesNotMatch(good!.url, /expires|signature|GoogleAccessId/i);
  assert.ok(await service.find(own('good.png')));
  assert.ok(await service.find(own('photo.webp')), 'a photo may be WebP (rule 4.8)');

  const errors = console.error;
  console.error = () => {};
  try {
    for (const [reason, address] of Object.entries({
      'no preview': own('alone.jpg'), 'another type': own('moving.gif'), 'another type under a JPEG name': own('liar.jpg'),
      'too thin': own('thin.jpg'), 'too wide': own('huge.jpg'), 'no lasting address': own('closed.jpg'), 'not a picture': own('broken.jpg'),
    })) assert.equal(await service.find(address), null, reason);
    opened.length = 0;
    for (const foreign of ['https://evil.example.test/a.jpg', own('good.jpg').replace('bucket.example.test', 'other-bucket'),
      own('good.jpg').replace('https:', 'http:'), own('good.jpg').replace('firebasestorage', 'x.firebasestorage'), 'no address', '']) {
      assert.equal(await service.find(foreign), null, 'an address outside our own storage');
    }
    assert.deepEqual(opened, [], 'a foreign address is never opened');
  } finally {
    console.error = errors;
  }
}

/** Hebrew, long descriptions, tokens and picture addresses as long as real ones. */
function largeFamily(past: number, coming: number) {
  const token = 't'.repeat(745);
  const words = 'סיפור ארוך על המסיבה ועל כל מי שהגיעו אליה. '.repeat(12);
  const events = (count: number, month: number, name: string) => Array.from({ length: count }, (_, i) =>
    digestEvent(`${name}-${i}`, 'birthday', `${name} ${i}.`, [2027, month, i + 1], { description: words, photoUrls: ['stored:sea'] }));
  const ids = ['1', '2', '3', '4', '5', '6'];
  const pictures = new Map([...picturesOf('sea', ...ids)].map(([key, file]) => [key, { ...file, url: `https://store.example.test/${'g'.repeat(190)}` }]));
  return digestOptions('monthly', 'he', {
    readOnlyToken: token, emailTrackingClickToken: token, pictures,
    digest: digestPayload({ pastEvents: events(past, 0, 'עבר'), comingEvents: events(coming, 1, 'עתיד'), photos: ids.map((id) => digestPhoto(id)) }),
  });
}

function staysUnderTheLimit() {
  const line = 'יש עוד אירועים בלוח השנה.';
  const readers = Array.from({ length: 300 }, (_, i) => ({ email: `reader-number-${i}@example.test`, locale: 'he', choseLanguage: false }));
  const pixel = buildPixelTrackingUrl(ORIGIN, 't'.repeat(745));
  for (const [past, coming] of [[5, 10], [7, 13], [20, 40], [60, 0]]) {
    const o = largeFamily(past, coming);
    const { html } = buildDigestEmail(o);
    const size = Buffer.byteLength(injectTrackingPixel(html, pixel));
    assert.ok(size < 100_000, `${past}+${coming}: ${size} bytes`);

    const { sections, body } = digestMailInput(o).content;
    const names = sections!.flatMap((section) => section.items ?? []).map((item) => /(עבר|עתיד) (\d+)/.exec(item.title)!);
    const pastLeft = names.filter(([, name]) => name === 'עבר').map(([, , n]) => Number(n));
    const comingLeft = names.filter(([, name]) => name === 'עתיד').map(([, , n]) => Number(n));
    const lost = past + coming - names.length;
    assert.equal(body.includes(line), lost > 0, 'no event is lost without the line, and no line without a lost event');
    assert.deepEqual(comingLeft, comingLeft.map((_, i) => i), 'the first coming ones stay');
    assert.deepEqual(pastLeft, pastLeft.map((_, i) => past - pastLeft.length + i), 'the latest past ones stay');
    if (pastLeft.length < past) assert.equal(comingLeft.length, 0, 'the past goes only after the coming ones');
    assert.equal(sections!.at(-1)!.pictures!.length, 6, 'the photos stay');
    if (lost > 0) assert.ok(size > 90_000, `no more is left out than needed: ${size}`);
    console.log(`  ${past} past, ${coming} coming: ${names.length} shown, ${size} bytes`);

    const check = digestRehearsalMailInput({ ...o, readOnlyToken: undefined, emailTrackingClickToken: undefined, sendsAt: null, recipients: readers.slice(0, 10) });
    assert.deepEqual(check.content.sections!.slice(0, -1).map((s) => s.items?.map((i) => i.title)), sections!.map((s) => s.items?.map((i) => i.title)), 'the admin sees the events the readers see');
    assert.equal(check.content.body.includes(line), lost > 0);
    const long = buildDigestRehearsalEmail({ ...o, sendsAt: null, recipients: readers });
    assert.ok(Buffer.byteLength(long.html) < 100_000 && long.text.includes('reader-number-299'));
  }
  for (const locale of LOCALES) {
    const o = { ...largeFamily(20, 40), locale };
    passes(digestMailInput(o));
    assert.equal(digestMailInput(o).content.body.length, 3);
    assert.equal(digestMailInput(digestOptions('monthly', locale)).content.body.length, 2, 'a mail that fits has no such line');
  }
}

/** Replaces methods for one test, then puts them back. */
async function withStubs(stubs: Array<[object, string, unknown]>, test: () => Promise<void>) {
  const before = stubs.map(([target, name]) => [target, name, Object.getOwnPropertyDescriptor(target, name)] as const);
  for (const [target, name, value] of stubs) (target as any)[name] = value;
  try {
    await test();
  } finally {
    for (const [target, name, descriptor] of before) {
      if (descriptor) Object.defineProperty(target, name, descriptor);
      else delete (target as any)[name];
    }
  }
}

const site = { id: 'site-a', name: 'Example Family', defaultLocale: 'he' } as any;
const members = [
  { id: 'm1', uid: 'u1', email: 'dana@example.test', firstName: 'Dana', role: 'admin', defaultLocale: 'he' },
  { id: 'm2', uid: 'u2', email: 'tom@example.test', firstName: 'Tom', role: 'member', defaultLocale: 'en' },
  { id: 'm3', uid: 'u3', email: 'eve@example.test', firstName: 'Eve', role: 'member', defaultLocale: 'en' },
] as any[];

/** Takes the counting and the entry out of a mail; everything else must be equal. */
function withoutEntries(mail: string): string {
  return mail.replace(/&amp;/g, '&')
    .replace(/https:\/\/[^\s"<]*\/api\/track\/click\/[^\s"<]*?[?&]u=([^\s"<&]+)/g, (_all, target: string) => decodeURIComponent(target))
    .replace(/[?&]rt=[^\s"<&]+/g, '');
}

async function sentAndPreviewed() {
  const sent: EmailSendRequest[] = [];
  const marked: string[] = [];
  const translations: string[] = [];
  await withStubs([
    [DigestCompilerService.prototype, 'compileWeeklyDigest', async () => digestPayload()],
    [DigestCompilerService.prototype, 'compileMonthlyDigest', async () => digestPayload()],
    [SiteRepository.prototype, 'getDomainBySiteId', async (id: string) => { assert.equal(id, 'site-a'); return 'family.example.test'; }],
    [SiteRepository.prototype, 'get', async () => site],
    [MemberRepository.prototype, 'listActiveMembers', async () => members],
    [notificationPreferencesRepository, 'get', async () => ({ magazineCadence: 'weekly', inDayRemindersEnabled: true })],
    [mailPictureService, 'find', async (url: string) => picturesOf('sarah', 'moshe', 'sea', 'garden').get(url) ?? null],
    [TranslationService, 'isEnabled', () => true],
    [TranslationService, 'translateText', async ({ text, from, to }: { text: string; from: string; to: string }) => {
      translations.push(`${from}>${to}:${text}`);
      return `${to}-${text}`;
    }],
    [emailService, 'send', async (request: EmailSendRequest) => { sent.push(request); return true; }],
    [digestSendRepository, 'markSent', async (_site: string, id: string) => { marked.push(id); }],
  ], async () => {
    const { recipients } = await resolveDigestRecipients('site-a', 'weekly', 'w', { onlyUnsent: false });

    // Building sends nothing.
    const preview = await buildDigestPreview('site-a', 'weekly', new Date(2027, 0, 1), new Date(Date.UTC(2027, 0, 1, 6)));
    const check = await preview.mailFor({ email: 'dana@example.test', name: 'Dana' });
    assert.equal(sent.length, 0, 'building a preview calls no send function');
    assert.equal(translations.length, 0, 'a Hebrew digest is not translated');

    const result = await executeDigestSend('site-a', 'weekly', 'w', new Date(2027, 0, 1), site, recipients);
    assert.deepEqual([result.sent, result.failed, marked.sort().join()], [3, 0, 'm1,m2,m3']);
    const [dana, tom, eve] = ['dana', 'tom', 'eve'].map((name) => sent.find((mail) => mail.to.startsWith(name))!);
    assert.deepEqual([dana.lang, tom.lang, eve.lang], ['he', 'en', 'en']);
    for (const mail of sent) {
      assert.equal(mail.kind, 'digest');
      assert.equal(mail.tracking?.origin, ORIGIN);
      assert.ok(mail.text && mail.html.includes('/api/track/click/') && mail.html.includes('rt='));
    }
    // Our own words are in the reader's language; the family's words are translated, once per language.
    assert.ok(tom.subject.startsWith('This week at Example Family') && tom.text!.includes('en-Moshe’s birthday'));
    assert.ok(dana.text!.includes('יום ההולדת של Moshe'));
    assert.equal(translations.length, new Set(translations).size, 'two readers of one language share a translation');
    assert.ok(translations.every((entry) => entry.startsWith('he>en:')));

    // The check mail holds the sent mail whole; only its own words come on top.
    const contactLine = /\n[^\n]*https:\/\/family\.example\.test\/he\/contact/;
    assert.match(dana.text!, contactLine);
    const sentMail = withoutEntries(dana.text!.replace(contactLine, '')), checkMailText = withoutEntries(check.text);
    const blocks = checkMailText.split('\n\n');
    let at = -1;
    for (const block of sentMail.split('\n\n')) {
      const next = blocks.indexOf(block, at + 1);
      assert.ok(next > at, `the check mail misses: ${block}`);
      at = next;
    }
    const added = blocks.filter((block) => !sentMail.split('\n\n').includes(block));
    assert.equal(added.length, 4, 'the heading, two language groups and the note');
    assert.equal(check.subject, `לבדיקה: ${dana.subject}`);
    assert.ok(check.text.includes('tom@example.test\neve@example.test'));
    assert.doesNotMatch(check.html + check.text, /api\/track|rt=/, 'a check mail counts nothing and opens no door');

    const before = sent.length;
    const outcome = await sendDigestPreviewEmails([{ email: 'dana@example.test' }, { email: 'a@example.test,b@example.test' }], preview, 'site-a');
    assert.deepEqual([outcome.sent, outcome.failed], [1, 1], 'one odd address does not stop the other admin');
    assert.equal(sent.length, before + 1);
    assert.equal(sent.at(-1)!.kind, 'digest-preview');
  });

  // The dev page shows the same builder's output, from the site's stored address.
  const page = fs.readFileSync(path.join(__dirname, '../src/app/api/site/[siteId]/dev/digest-preview/route.ts'), 'utf8');
  assert.ok(page.includes('prepareDigestMail(') && page.includes('buildDigestEmail('));
  assert.doesNotMatch(page, /url\.origin|emailService/);
}

function rehearsalLeavesTheDigestAlone() {
  for (const cadence of CADENCES) for (const locale of LOCALES) {
    const o = digestOptions(cadence, locale);
    const digest = digestMailInput(o);
    const check = digestRehearsalMailInput({ ...o, sendsAt: null, recipients: [] });
    const { notice, sections, footer, ...rest } = check.content;
    assert.ok(notice);
    // The admin is the site's contact, so only that line of the footer is not theirs.
    assert.equal(footer, digest.content.footer.split('\n')[0]);
    assert.deepEqual({ ...rest, footer: digest.content.footer, sections: sections!.slice(0, -1) }, digest.content);
  }
}

async function noTranslationOrLanguageFailsAsBefore() {
  const lines: string[] = [];
  const recipients = [{ member: members[1], locale: 'en', localeSource: 'member' as const }];
  await withStubs([
    [DigestCompilerService.prototype, 'compileWeeklyDigest', async () => digestPayload()],
    [SiteRepository.prototype, 'getDomainBySiteId', async () => 'family.example.test'],
    [SiteRepository.prototype, 'get', async () => ({ id: 'site-a', name: 'x' })],
    [mailPictureService, 'find', async () => null],
    [TranslationService, 'isEnabled', () => false],
    [emailService, 'send', async () => assert.fail('nothing may be sent')],
    [console, 'error', (...args: unknown[]) => { lines.push(args.join(' ')); }],
  ], async () => {
    const result = await executeDigestSend('site-a', 'weekly', 'w', new Date(2027, 0, 1), site, recipients);
    assert.deepEqual([result.sent, result.failed], [0, 1]);
    await assert.rejects(resolveDigestRecipients('site-a', 'weekly', 'w', { onlyUnsent: false }), SiteDefaultLocaleMissingError);
  });
  assert.ok(lines.includes('[mail] kind=digest siteId=site-a error=SiteDefaultLocaleMissingError'));
}

async function main() {
  globalThis.fetch = (async () => assert.fail('no network in this test')) as typeof fetch;
  for (const test of [
    everyLanguageAndCadence, emptyWeekStillReads, atMostSixPhotos, picturesBlockedNamesEveryEvent, typedWordsStayText,
    pictureRules, staysUnderTheLimit, sentAndPreviewed, rehearsalLeavesTheDigestAlone, noTranslationOrLanguageFailsAsBefore,
  ]) {
    await test();
    console.log(`mailFormatsPiece3b.test: ${test.name} ok`);
  }
  assert.equal(getApps().length, 0, 'no Firebase app was started');
}
main().catch((error) => { console.error(error); process.exit(1); });
