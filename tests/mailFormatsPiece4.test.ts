// famcircle#229, pieces 4 and 5: pictures in the tag mail and the reminder, the logo's one open
// path, the preview command, one log line per send and no address in it. Made-up data only.
process.env.VERCEL = '1';
process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET = 'bucket.example.test';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { NextRequest } from 'next/server.js';
import { checkMail, renderMail } from 'agents-mail';
import { everyMail, PREVIEW_LOCALES, PREVIEW_ORIGIN } from '../scripts/lib/mailPreviews';
import { toAgentsMailInput } from '../src/services/AgentsMailRenderer';
import { footerWithPlatform, inDayMailInput, tagMailInput } from '../src/services/FamilyMailTemplates';
import { planInDaySends } from '../src/services/InDayReminderService';
import { MailPictureService, mailPictureService, type StoredFile } from '../src/services/MailPictureService';
import { TagNotificationService } from '../src/services/TagNotificationService';
import { EmailService, emailService, type EmailSendRequest } from '../src/services/EmailService';
import { MemberRepository } from '../src/repositories/MemberRepository';
import { SiteRepository } from '../src/repositories/SiteRepository';
import { BlessingPageRepository } from '../src/repositories/BlessingPageRepository';
import { BlessingMagicLinkRepository } from '../src/repositories/BlessingMagicLinkRepository';
import { notificationPreferencesRepository } from '../src/repositories/NotificationPreferencesRepository';
import { resolveDigestRecipients } from '../src/services/DigestSendPlanService';
import { notifyAdminsOfPendingBlogReview } from '../src/services/BlogReviewNotificationService';
import { sendHonoreeBlessingLink } from '../src/services/HonoreeInviteService';
import { makeFakeFirestore } from './helpers/fakeFirestore';
import { mailErrorText } from '../src/utils/mailLog';

// Keys made for this run only; the proxy reads one when it loads.
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.JWT_PRIVATE_KEY = keys.privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
process.env.JWT_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();

const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'https://family.example.test';
const file = { url: 'https://store.example.test/a_400x400.jpg', width: 400, height: 300 };
const base = { to: 'member@example.test', siteName: 'Example Family', siteBaseUrl: ORIGIN };

function templatesHoldTheirPicture() {
  for (const locale of ['he', 'en', 'tr', 'ar']) {
    const tag = { ...base, locale, firstName: 'Dana', taggedByName: 'Tom', contentType: 'photo' as const, contentLink: `${ORIGIN}/app/photos` };
    const tagInput = tagMailInput({ ...tag, picture: file });
    assert.deepEqual(checkMail(toAgentsMailInput(tagInput)), []);
    const [picture] = tagInput.content.pictures!;
    assert.deepEqual([picture.url, picture.link], [file.url, `${ORIGIN}/app/photos`]);
    assert.ok(picture.alt.trim());
    assert.equal(tagMailInput(tag).content.pictures, undefined);

    const reminder = inDayMailInput({
      ...base, locale, date: new Date(2027, 0, 5), calendarUrl: `${ORIGIN}/app/calendar`, manageLink: `${ORIGIN}/manage/x`,
      events: [{ eventId: 'a', type: 'birthday', eventName: 'Moshe', picture: file }, { eventId: 'b', type: 'wedding', eventName: 'Dan' }],
    });
    assert.deepEqual(checkMail(toAgentsMailInput(reminder)), []);
    assert.equal(reminder.content.items![0].picture?.alt, reminder.content.items![0].title);
    assert.equal(reminder.content.items![1].picture, undefined);
  }
}

function reminderPlanPassesThePicture() {
  const today = new Date(2027, 0, 5);
  const event = (id: string) => ({ id, siteId: 's', name: id, type: 'birthday', day: 5, month: 0, year: 2027, isAnnual: true }) as any;
  const [plan] = planInDaySends({
    events: [event('with'), event('without')], today, siteName: base.siteName, siteBaseUrl: ORIGIN, pictureByEventId: { with: file },
    members: [{ memberId: 'm', email: base.to, inDayRemindersEnabled: true, defaultLocale: 'en' }],
    calendarUrlFor: () => `${ORIGIN}/app/calendar`, manageLinkFor: () => `${ORIGIN}/manage/x`,
  });
  assert.ok('html' in plan);
  assert.equal(plan.html.split(file.url).length - 1, 1);
}

async function freshPhotoIsWaitedForWithALimit() {
  const bytes = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#888' } }).jpeg().toBuffer();
  const own = 'https://firebasestorage.googleapis.com/v0/b/bucket.example.test/o/gallery%2Fu%2Fa.jpg?alt=media&token=t';
  const service = (readyAt: number) => {
    const waits: number[] = [];
    let looks = 0;
    const store = (): StoredFile => ({
      exists: async () => [++looks >= readyAt], download: async () => [bytes],
      getMetadata: async () => [{ metadata: { firebaseStorageDownloadTokens: 'lasting' } }],
    });
    return { waits, pictures: new MailPictureService(store, async (ms) => { waits.push(ms); }) };
  };
  const soon = service(3);
  assert.equal((await soon.pictures.findSoon(own))?.width, 400);
  assert.deepEqual(soon.waits, [1000, 2000]);
  const never = service(Infinity);
  assert.equal(await never.pictures.findSoon(own), null);
  assert.equal(never.waits.reduce((sum, ms) => sum + ms, 0), 10_000, 'the limit');
  const foreign = service(1);
  assert.equal(await foreign.pictures.findSoon('https://other.example.test/a.jpg'), null);
  const once = service(Infinity);
  assert.equal(await once.pictures.find(own), null);
  assert.deepEqual([...foreign.waits, ...once.waits], [], 'nothing to wait for');
}

async function tagMailsGoOnlyToTheirOwnSite() {
  const sent: EmailSendRequest[] = [];
  const looked: string[] = [];
  const members: Record<string, any> = {
    a: { id: 'a', siteId: 'site-a', email: 'a@example.test', firstName: 'Dana', defaultLocale: 'en' },
    b: { id: 'b', siteId: 'site-b', email: 'b@example.test', firstName: 'Eve', defaultLocale: 'en' },
    me: { id: 'me', siteId: 'site-a', email: 'me@example.test' },
  };
  const stubs: Array<[any, string, unknown]> = [
    [MemberRepository.prototype, 'getById', async (id: string) => members[id] ?? null],
    [SiteRepository.prototype, 'get', async () => ({ id: 'site-a', name: 'Example Family' })],
    [SiteRepository.prototype, 'getDomainBySiteId', async () => 'family.example.test'],
    [mailPictureService, 'findSoon', async (url: string) => { looked.push(url); return file; }],
    [emailService, 'send', async (request: EmailSendRequest) => { sent.push(request); return true; }],
  ];
  const before = stubs.map(([target, name]) => Object.getOwnPropertyDescriptor(target, name));
  for (const [target, name, value] of stubs) target[name] = value;
  try {
    const params = { siteId: 'site-a', taggedByMemberId: 'me', taggedByName: 'Tom', contentType: 'photo' as const, contentLink: `${ORIGIN}/app/photos`, imageUrl: 'stored' };
    await TagNotificationService.notifyTaggedMembers({ ...params, taggedMemberIds: ['a', 'b', 'me'] });
    assert.deepEqual(sent.map((mail) => mail.to), ['a@example.test']);
    assert.ok(sent[0].html.includes(file.url));
    assert.deepEqual(looked, ['stored'], 'one wait for all readers');
    await TagNotificationService.notifyTaggedMembers({ ...params, taggedMemberIds: ['me'] });
    assert.equal(looked.length, 1, 'nobody to write to: no wait');
  } finally {
    stubs.forEach(([target, name], i) => { if (before[i]) Object.defineProperty(target, name, before[i]!); else delete target[name]; });
  }
}

/** Real member queries over two families: a mail of site A reaches nobody who is only in site B. */
async function noMailCrossesToAnotherFamily() {
  const db = makeFakeFirestore() as unknown as FirebaseFirestore.Firestore;
  const members = new MemberRepository(db);
  const by = { kind: 'human', id: 'x' } as const;
  for (const site of ['site-a', 'site-b']) for (const role of ['admin', 'member'] as const) {
    await members.create({ siteId: site, uid: `${site}-${role}`, role, email: `${role}@${site}.example.test`, firstName: role, defaultLocale: 'en' }, by, { id: `${site}-${role}` });
  }
  const sent: EmailSendRequest[] = [];
  let links = 0;
  const event = (type: string) => ({ id: 'e', siteId: 'site-a', ownerId: 'o', name: 'Noa', type, year: 2027, month: 0, day: 5, isAnnual: true }) as any;
  const stubs: Array<[any, string, unknown]> = [
    [MemberRepository.prototype, 'getDb', () => db],
    [SiteRepository.prototype, 'get', async () => ({ id: 'site-a', name: 'Example Family', defaultLocale: 'en' })],
    [SiteRepository.prototype, 'getDomainBySiteId', async () => 'family.example.test'],
    [notificationPreferencesRepository, 'get', async () => ({ magazineCadence: 'weekly', inDayRemindersEnabled: true })],
    [BlessingPageRepository.prototype, 'create', async () => ({ id: 'page', slug: 'page' })],
    [BlessingMagicLinkRepository.prototype, 'create', async () => { links += 1; return { token: 'invented' }; }],
    [emailService, 'send', async (request: EmailSendRequest) => { sent.push(request); return true; }],
  ];
  const before = stubs.map(([target, name]) => Object.getOwnPropertyDescriptor(target, name));
  for (const [target, name, value] of stubs) target[name] = value;
  try {
    const { recipients } = await resolveDigestRecipients('site-a', 'weekly', 'w', { onlyUnsent: false });
    assert.deepEqual(recipients.map(({ member }) => member.id).sort(), ['site-a-admin', 'site-a-member']);
    // The reminder run reads its readers with the same query.
    assert.match(fs.readFileSync(path.join(ROOT, 'src/app/api/cron/in-day-reminders/route.ts'), 'utf8'), /memberRepo\.listActiveMembers\(siteId\)/);

    await notifyAdminsOfPendingBlogReview({ siteId: 'site-a', postId: 'p', postTitle: 'A post', reviewToken: 'invented' });
    assert.deepEqual(sent.map((mail) => mail.to), ['admin@site-a.example.test']);

    sent.length = 0;
    await sendHonoreeBlessingLink({ event: event('birthday'), honoreeMemberId: 'site-a-member', authorName: 'Tom' });
    assert.deepEqual([sent.map((mail) => mail.to), links], [['member@site-a.example.test'], 1]);
    await assert.rejects(sendHonoreeBlessingLink({ event: event('birthday'), honoreeMemberId: 'site-b-member', authorName: 'Tom' }), /not a member of its site/);
    assert.deepEqual([sent.length, links], [1, 1], 'no mail, and no private link was made');
  } finally {
    stubs.forEach(([target, name], i) => { if (before[i]) Object.defineProperty(target, name, before[i]!); else delete target[name]; });
  }
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
}

function noRequestWaitsForATagMail() {
  const callers = walk(path.join(ROOT, 'src/app')).filter((name) => /\.tsx?$/.test(name))
    .map((name) => fs.readFileSync(name, 'utf8')).filter((source) => source.includes('TagNotificationService.notify'));
  assert.equal(callers.length, 5);
  for (const source of callers) assert.ok(!source.includes('notifyTaggedMembers'), 'a route answers first');
}

async function oneLinePerSendWithoutAddress() {
  const lines: string[] = [];
  const log = console.log, error = console.error;
  console.log = console.error = (...args: unknown[]) => { lines.push(args.join(' ')); };
  try {
    const send = async (carrier: () => Promise<{ accepted: boolean; messageId?: string }>, record = async () => {}) => {
      lines.length = 0;
      await new EmailService({ carriers: { resend: carrier, gmail: carrier }, record })
        .send({ kind: 'welcome', carrier: 'gmail', to: 'member@example.test', subject: 'Hello Dana', html: '<p>x</p>' }).catch(() => {});
      return [...lines];
    };
    const [accepted, ...more] = await send(async () => ({ accepted: true, messageId: 'id-1' }));
    assert.match(accepted, /^\[mail\] kind=welcome at=\d{4}-\d\d-\d\dT[\d:.]+Z carrier=gmail outcome=accepted id=id-1$/);
    assert.equal(more.length, 0);
    assert.match((await send(async () => ({ accepted: false })))[0], /outcome=skipped id=-$/);
    const failed = await send(async () => { throw new Error('no mailbox member@example.test'); });
    assert.match(failed.join(), /outcome=failed id=-$/);
    const unrecorded = await send(async () => ({ accepted: true }), async () => { throw new Error('refused member@example.test'); });
    assert.equal(unrecorded.length, 2);
    for (const line of [...failed, ...unrecorded]) assert.ok(!line.includes('@') && !line.includes('Dana'));
  } finally {
    console.log = log;
    console.error = error;
  }
  assert.equal(mailErrorText(new Error('to <a.b+c@example.test>, "x@y.example.test"')), 'Error: to <[address]>, "[address]"');
  // No log line in the app names an address by its usual variable.
  const named = walk(path.join(ROOT, 'src')).filter((name) => /\.ts$/.test(name)).flatMap((name) =>
    (fs.readFileSync(name, 'utf8').match(/console\.\w+\([^;]*;/g) ?? [])
      .filter((call) => /\$\{(to|email|[\w.]+\.(to|email))\}|[{,]\s*(email|to)\s*[,}]|,\s*[\w.]+\.(to|email)\b/.test(call))
      .map((call) => `${path.relative(ROOT, name)}: ${call}`));
  assert.deepEqual(named, []);
}

async function onlyTheLogoIsOpen() {
  const { proxy } = await import('../src/proxy');
  const passes = async (name: string) => (await proxy(new NextRequest(`${ORIGIN}${name}`))).headers.get('x-middleware-next') === '1';
  assert.ok(await passes('/mail/famcircle-tree.png'));
  for (const name of ['/mail/other.png', '/mail', '/mail/famcircle-tree.png/x', '/mail/famcircle-tree.png.txt']) assert.ok(!await passes(name), name);
  const { format, width, height } = await sharp(path.join(ROOT, 'public/mail/famcircle-tree.png')).metadata();
  assert.deepEqual([format, width, height], ['png', 144, 144]);
}

/** Beth's reading of the previews (247033), for every kind in every language. */
function wordingOfEveryKind() {
  const admin = /^(admin-|blog-review|digest-check)/, login = /-verification$|^password-reset$/;
  for (const locale of PREVIEW_LOCALES) {
    const mails = everyMail(locale);
    const names = new Set(['נועה', 'Noa', 'Elif', 'ليلى', 'דוד לוי', 'David Levi', 'Deniz Levi', 'داود ليفي']);
    for (const { name, input: given } of mails) {
      const { subject, content } = toAgentsMailInput(given);
      for (const typed of names) assert.ok(!content.headline.includes(typed), `${name}.${locale}: a typed name in the headline`);
      for (const text of [subject, content.preview, content.headline, content.lead, content.footer, ...content.body]) {
        assert.doesNotMatch(text, /^the /, `${name}.${locale}: a sentence begins small: ${text}`);
      }
      // How to reach a person: members by the site's page; a login mail names it without a second link.
      const page = `${PREVIEW_ORIGIN}/${locale}/contact`;
      assert.equal(content.footer.includes(page), !admin.test(name) && !login.test(name), `${name}.${locale}`);
      if (login.test(name)) {
        assert.doesNotMatch(content.footer + content.body.join(), /https?:/);
        assert.equal(content.footer.includes('\n'), name !== 'password-reset');
        assert.equal(/24/.test(content.body[0]), name !== 'password-reset', 'only a time that our code sets');
        assert.ok(renderMail(toAgentsMailInput(given)).text.includes(content.body[0]));
      }
    }
    const reminder = mails.find(({ name }) => name === 'reminder-three')!.input.content.items!;
    assert.equal(new Set(reminder.map((item) => item.button!.label)).size, 3);
  }
  const english = everyMail('en');
  const of = (kind: string) => english.find(({ name }) => name === kind)!.input;
  assert.deepEqual(of('reminder-three').content.items!.map((item) => item.button!.label), ['Open the birthday', 'Open the wedding anniversary', 'Open the memorial day']);
  assert.match(of('admin-contact-form').content.contact!.label, /nobody checked/);
  assert.equal(footerWithPlatform('Why.', 'en', 'a@b.example.test'), 'Why.\nQuestions? Write to a@b.example.test.');
  assert.equal(footerWithPlatform('Why.', 'en', ''), 'Why.');
}

function previewCommand() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mail-previews-'));
  try {
    // No mail key, no database setting, no mail module: nothing it could send with.
    const run = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/mail-previews.ts', '--out', folder], {
      cwd: ROOT, encoding: 'utf8', env: { PATH: process.env.PATH, NODE_ENV: 'test' },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /checkMail: no finding/);
    const names = fs.readdirSync(folder);
    const html = names.filter((name) => name.endsWith('.html')), text = names.filter((name) => name.endsWith('.txt'));
    assert.equal(html.length, 27 * 4);
    assert.deepEqual(text.map((name) => name.replace('.txt', '')).sort(), html.map((name) => name.replace('.html', '')).sort());
    assert.match(fs.readFileSync(path.join(folder, 'OWNER'), 'utf8'), /famcircle#229[\s\S]*expires: \d{4}-\d\d-\d\d/);
    for (const name of names.filter((n) => /\.(html|txt)$/.test(n))) {
      const content = fs.readFileSync(path.join(folder, name), 'utf8');
      for (const [, host] of content.matchAll(/https:\/\/([^/"\s<]+)/g)) assert.match(host, /\.example\.test$/, `${name}: ${host}`);
      for (const [, src] of content.matchAll(/<img src="([^"]*)"/g)) assert.ok(fs.existsSync(path.join(folder, src)), `${name}: ${src}`);
    }
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
  for (const name of ['scripts/mail-previews.ts', 'scripts/lib/mailPreviews.ts']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, name), 'utf8'), /EmailService|ResendService|GmailService|repositories\//);
  }
}

function libraryIsPinnedToOneCommit() {
  const pinned = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).dependencies['agents-mail'].split('#')[1];
  const locked = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/agents-mail'].resolved.split('#')[1];
  assert.match(locked, /^[0-9a-f]{40}$/);
  assert.equal(pinned, locked);
  const install = fs.readFileSync(path.join(ROOT, 'scripts/vercel-install.sh'), 'utf8');
  assert.match(install, /^npm ci$/m);
  assert.doesNotMatch(install, /^npm install/m);
}

async function main() {
  for (const test of [
    templatesHoldTheirPicture, reminderPlanPassesThePicture, freshPhotoIsWaitedForWithALimit, tagMailsGoOnlyToTheirOwnSite, noMailCrossesToAnotherFamily,
    noRequestWaitsForATagMail, oneLinePerSendWithoutAddress, onlyTheLogoIsOpen, wordingOfEveryKind, previewCommand, libraryIsPinnedToOneCommit,
  ]) {
    await test();
    console.log(`mailFormatsPiece4.test: ${test.name} ok`);
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
