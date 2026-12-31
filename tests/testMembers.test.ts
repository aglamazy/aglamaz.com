// famcircle#228: the script for the two test members, on made-up data only. The real
// repositories run on the in-memory fake; no Firebase app is ever started here.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { getApps } from 'firebase-admin/app';
import { makeFakeFirestore } from './helpers/fakeFirestore';
import { MemberRepository } from '../src/repositories/MemberRepository';
import { SiteRepository } from '../src/repositories/SiteRepository';
import {
  NotificationPreferencesRepository, notificationPreferencesRepository,
} from '../src/repositories/NotificationPreferencesRepository';
import { GalleryPhotoRepository } from '../src/repositories/GalleryPhotoRepository';
import { EmailService } from '../src/services/EmailService';
import { AdminNotificationService } from '../src/services/AdminNotificationService';
import { UserNotificationService } from '../src/services/UserNotificationService';
import { TagNotificationService } from '../src/services/TagNotificationService';
import { resolveDigestRecipients } from '../src/services/DigestSendPlanService';
import { planInDaySends } from '../src/services/InDayReminderService';
import {
  addTestMembers, removeTestMembers, SAMPLE_SITE_ID, TEST_MEMBERS, type LoginData, type TestMemberDeps,
} from '../scripts/lib/testMembers';

const [ONE, TWO] = TEST_MEMBERS;
const env = {
  DEV_TEST_USER: ONE.email,
  DEV_TEST_PASSWORD: 'made-up-password-one',
  DEV_TEST_2_USER: TWO.email,
  DEV_TEST_2_PASSWORD: 'made-up-password-two',
};
const run = { siteId: SAMPLE_SITE_ID, apply: true };

/** A world with one real-looking neighbour on the sample site, who must never be touched. */
async function makeWorld() {
  const db = makeFakeFirestore() as unknown as FirebaseFirestore.Firestore;
  const logins = new Map<string, Partial<LoginData>>([['neighbour', { email: 'neighbour@example.com' }]]);
  const files = new Set(['gallery/neighbour/a.webp', `gallery/${ONE.uid}0/b.webp`]);
  const writes: string[] = [];
  const lines: string[] = [];
  const members = new MemberRepository(db);
  const preferences = new NotificationPreferencesRepository(db);
  const photos = new GalleryPhotoRepository(db);

  await members.create({
    siteId: SAMPLE_SITE_ID, uid: 'neighbour', role: 'member', email: 'neighbour@example.com', firstName: 'N',
  }, { kind: 'human', id: 'neighbour' }, { id: 'neighbour-member' });
  await preferences.update('neighbour-member', SAMPLE_SITE_ID, { magazineCadence: 'weekly' });
  const addPhoto = (uid: string) => photos.create({
    siteId: SAMPLE_SITE_ID, createdBy: uid, date: new Date(0), description: '', locale: 'en',
    imagesWithDimensions: [{ url: 'https://example.com/a.webp', width: 10, height: 10 }],
  });
  await addPhoto('neighbour');

  const noted = <A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>) => (...args: A) => {
    writes.push(`${name} ${typeof args[0] === 'string' ? args[0] : ''}`.trim());
    return fn(...args);
  };
  const deps: TestMemberDeps = {
    logins: {
      byEmail: async (email) => {
        const hit = [...logins].find(([, login]) => login.email === email);
        return hit ? { uid: hit[0] } : null;
      },
      byUid: async (uid) => (logins.has(uid) ? { uid, email: logins.get(uid)!.email } : null),
      create: noted('login.create', async (uid: string, data: LoginData) => {
        assert.ok(!logins.has(uid), 'a login is made once');
        logins.set(uid, data);
      }),
      update: noted('login.update', async (uid: string, data: LoginData) => { logins.set(uid, data); }),
      delete: noted('login.delete', async (uid: string) => { logins.delete(uid); }),
    },
    members: {
      getById: members.getById.bind(members),
      getByEmail: members.getByEmail.bind(members),
      getAllByUid: members.getAllByUid.bind(members),
      create: noted('member.create', members.create.bind(members)),
      delete: noted('member.delete', members.delete.bind(members)),
    },
    preferences: {
      get: preferences.get.bind(preferences),
      update: noted('preference.update', preferences.update.bind(preferences)),
      delete: noted('preference.delete', preferences.delete.bind(preferences)),
    },
    photos: {
      listAllByCreator: photos.listAllByCreator.bind(photos),
      hardDelete: noted('photo.delete', photos.hardDelete.bind(photos)),
    },
    files: {
      list: async (folder) => [...files].filter((file) => file.startsWith(folder)),
      delete: noted('file.delete', async (file: string) => { files.delete(file); }),
    },
    log: (line) => { lines.push(line); },
  };
  return { deps, logins, files, writes, lines, members, preferences, photos, addPhoto };
}

async function refusesAnotherSite() {
  const { deps, writes } = await makeWorld();
  for (const siteId of ['XFptrxZIKXV6P2TjtGCL', '', `${SAMPLE_SITE_ID} `]) {
    await assert.rejects(addTestMembers(deps, { siteId, apply: true, env }), /only on the sample site/);
    await assert.rejects(removeTestMembers(deps, { siteId, apply: true }), /only on the sample site/);
  }
  assert.deepEqual(writes, []);
}

async function addsBothQuietly() {
  const { deps, logins, writes, lines, members, preferences } = await makeWorld();
  await addTestMembers(deps, { ...run, env });

  for (const person of TEST_MEMBERS) {
    assert.deepEqual(logins.get(person.uid), {
      email: person.email, password: env[person.passwordSetting as keyof typeof env],
      displayName: person.displayName, emailVerified: true,
    });
    const record = await members.getById(person.memberId);
    assert.equal(record?.role, 'member');
    assert.equal(record?.siteId, SAMPLE_SITE_ID);
    assert.equal(record?.uid, person.uid);
    assert.equal(record?.createdByKind, 'agent');
    const preference = await preferences.get(person.memberId, SAMPLE_SITE_ID);
    assert.equal(preference.magazineCadence, 'none');
    assert.equal(preference.inDayRemindersEnabled, false);
    assert.ok(writes.indexOf(`preference.update ${person.memberId}`) < writes.indexOf('member.create',
      writes.indexOf(`login.create ${person.uid}`)), 'the preference is written before the member record');
  }
  assert.ok(!lines.join('\n').includes('made-up-password'), 'no password is printed');
}

async function secondRunMakesNoDoubles() {
  const { deps, logins, writes, members } = await makeWorld();
  await addTestMembers(deps, { ...run, env });
  writes.length = 0;
  await addTestMembers(deps, { ...run, env });
  assert.equal(logins.size, 3);
  assert.equal((await members.listBySite(SAMPLE_SITE_ID)).length, 3);
  assert.deepEqual(writes.filter((write) => /create/.test(write)), []);
}

async function dryRunWritesNothing() {
  const { deps, writes, lines } = await makeWorld();
  await addTestMembers(deps, { siteId: SAMPLE_SITE_ID, apply: false, env });
  await removeTestMembers(deps, { siteId: SAMPLE_SITE_ID, apply: false });
  assert.deepEqual(writes, []);
  assert.ok(lines.includes('DRY: nothing was written.') && lines.includes('DRY: nothing was removed.'));
}

async function refusesWhatIsNotOurs() {
  const wrongSettings = [
    { ...env, DEV_TEST_USER: 'someone-real@example.com' },
    { ...env, DEV_TEST_2_PASSWORD: undefined },
  ];
  for (const settings of wrongSettings) {
    const { deps, writes } = await makeWorld();
    await assert.rejects(addTestMembers(deps, { ...run, env: settings }), (error: Error) =>
      /DEV_TEST_/.test(error.message) && !/someone-real|made-up-password/.test(error.message));
    assert.deepEqual(writes, []);
  }

  const strangers: Array<(world: Awaited<ReturnType<typeof makeWorld>>) => unknown> = [
    ({ logins }) => logins.set('somebody', { email: TWO.email }),
    ({ logins }) => logins.set(TWO.uid, { email: 'changed@example.com' }),
    ({ members }) => members.create({ siteId: SAMPLE_SITE_ID, uid: 'x', email: TWO.email, role: 'member' }, { kind: 'human', id: 'x' }),
    ({ members }) => members.create({ siteId: 'other-site', uid: TWO.uid, email: TWO.email, role: 'member' }, { kind: 'human', id: 'x' }),
    ({ members }) => members.create({ siteId: SAMPLE_SITE_ID, uid: TWO.uid, email: TWO.email, role: 'admin' },
      { kind: 'human', id: 'x' }, { id: TWO.memberId }),
  ];
  for (const plant of strangers) {
    const world = await makeWorld();
    await plant(world);
    await assert.rejects(addTestMembers(world.deps, { ...run, env }), /Refused/);
    await assert.rejects(removeTestMembers(world.deps, run), /Refused/);
    assert.deepEqual(world.writes, [], 'the second member is checked before the first is written');
  }
}

async function removesBothAndNothingElse() {
  const { deps, logins, files, writes, members, preferences, photos, addPhoto } = await makeWorld();
  await addTestMembers(deps, { ...run, env });
  await addPhoto(TWO.uid);
  await photos.delete((await addPhoto(TWO.uid)).id); // removed on the website: soft-deleted only
  files.add(`gallery/${TWO.uid}/p.webp`).add(`gallery/${TWO.uid}/p_400x400.webp`);

  writes.length = 0;
  await removeTestMembers(deps, run);
  assert.equal(writes.filter((write) => write.startsWith('photo.delete')).length, 2);
  for (const person of TEST_MEMBERS) {
    assert.ok(writes.indexOf(`member.delete ${person.memberId}`) < writes.indexOf(`preference.delete ${person.memberId}`));
    assert.equal(await members.getById(person.memberId), null);
    assert.equal((await preferences.get(person.memberId, SAMPLE_SITE_ID)).updatedAt, undefined);
  }
  assert.deepEqual([...logins.keys()], ['neighbour']);
  assert.deepEqual([...files], ['gallery/neighbour/a.webp', `gallery/${ONE.uid}0/b.webp`]);
  assert.deepEqual((await members.listBySite(SAMPLE_SITE_ID)).map((member) => member.id), ['neighbour-member']);
  assert.ok((await preferences.get('neighbour-member', SAMPLE_SITE_ID)).updatedAt);
  assert.equal((await photos.listAllByCreator(SAMPLE_SITE_ID, 'neighbour')).length, 1);

  await removeTestMembers(deps, run); // a second removal finds nothing and does not fail
}

async function digestAndRemindersSkipThem() {
  const { deps, members, preferences } = await makeWorld();
  await addTestMembers(deps, { ...run, env });
  const active = await members.listActiveMembers(SAMPLE_SITE_ID);
  assert.equal(active.length, 3);

  const siteGet = SiteRepository.prototype.get;
  const listActive = MemberRepository.prototype.listActiveMembers;
  const preferenceGet = notificationPreferencesRepository.get;
  SiteRepository.prototype.get = (async () => ({ id: SAMPLE_SITE_ID, defaultLocale: 'en' })) as unknown as typeof siteGet;
  MemberRepository.prototype.listActiveMembers = async () => active;
  notificationPreferencesRepository.get = preferences.get.bind(preferences);
  try {
    const weekly = await resolveDigestRecipients(SAMPLE_SITE_ID, 'weekly', 'made-up', { onlyUnsent: false });
    const monthly = await resolveDigestRecipients(SAMPLE_SITE_ID, 'monthly', 'made-up', { onlyUnsent: false });
    assert.deepEqual(weekly.recipients.map(({ member }) => member.id), ['neighbour-member']);
    assert.deepEqual(monthly.recipients, []);
  } finally {
    SiteRepository.prototype.get = siteGet;
    MemberRepository.prototype.listActiveMembers = listActive;
    notificationPreferencesRepository.get = preferenceGet;
  }

  const today = new Date(2026, 5, 15);
  const plans = planInDaySends({
    today,
    events: [{
      id: 'e', siteId: SAMPLE_SITE_ID, ownerId: 'o', name: 'Made Up', type: 'birthday', date: today,
      day: 15, month: 5, year: 1990, isAnnual: true, createdAt: today,
    }] as unknown as Parameters<typeof planInDaySends>[0]['events'],
    members: await Promise.all(active.map(async (member) => ({
      memberId: member.id, email: member.email, defaultLocale: 'en',
      inDayRemindersEnabled: (await preferences.get(member.id, SAMPLE_SITE_ID)).inDayRemindersEnabled,
    }))),
    siteName: 'Sample', siteBaseUrl: 'https://example.com',
    calendarUrlFor: () => 'https://example.com/calendar', manageLinkFor: () => 'https://example.com/manage',
  });
  assert.deepEqual(plans.map((plan) => plan.memberId), ['neighbour-member']);
}

function commandLineRefusesBeforeFirebase() {
  const start = (...args: string[]) => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/test-members.ts', ...args], {
      cwd: path.resolve(__dirname, '..'), encoding: 'utf8',
      env: { PATH: process.env.PATH, NODE_ENV: 'test' }, // no Firebase setting reaches it
    });
    assert.equal(result.status, 1);
    return result.stderr;
  };
  assert.match(start('add', '--site', 'XFptrxZIKXV6P2TjtGCL', '--apply'), /only on the sample site/);
  const typed = start('add', '--site', SAMPLE_SITE_ID, '--password', 'typed-by-mistake');
  assert.match(typed, /usage:/);
  assert.ok(!typed.includes('typed-by-mistake'));
}

async function main() {
  // No mail and no notification: every way out is a trap for the whole run.
  const mails: string[] = [];
  const trap = (target: object, method: string) => {
    assert.equal(typeof (target as Record<string, unknown>)[method], 'function', `${method} exists`);
    (target as Record<string, unknown>)[method] = async () => { mails.push(method); };
  };
  trap(EmailService.prototype, 'send');
  trap(AdminNotificationService.prototype, 'notify');
  trap(TagNotificationService, 'notifyTaggedMembers');
  for (const method of Object.getOwnPropertyNames(UserNotificationService.prototype)) {
    if (method !== 'constructor') trap(UserNotificationService.prototype, method);
  }
  globalThis.fetch = (async () => { mails.push('fetch'); throw new Error('no network in this test'); }) as typeof fetch;

  const tests = [
    refusesAnotherSite, addsBothQuietly, secondRunMakesNoDoubles, dryRunWritesNothing,
    refusesWhatIsNotOurs, removesBothAndNothingElse, digestAndRemindersSkipThem, commandLineRefusesBeforeFirebase,
  ];
  for (const test of tests) {
    await test();
    console.log(`testMembers.test: ${test.name} ok`);
  }
  assert.deepEqual(mails, [], 'no mail, notification or network call');
  assert.equal(getApps().length, 0, 'no Firebase app was started');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
