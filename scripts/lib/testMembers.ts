/**
 * The two test members of the sample site famcircle.org (famcircle#228): the add way and
 * the way back. Everything outside (logins, records, files) comes in through TestMemberDeps,
 * so the tests run the real rules on made-up data.
 *
 * Both ids of a member are fixed here. That is what makes a second run find the first one's
 * work, lets the preference record exist before the member record, and keeps the way back on
 * exactly these two people.
 *
 * It sends no mail. The mail "you were tagged" looks at no preference, so nobody may tag
 * these two members.
 */
import type { MemberRepository } from '@/repositories/MemberRepository';
import type { NotificationPreferencesRepository } from '@/repositories/NotificationPreferencesRepository';
import type { GalleryPhotoRepository } from '@/repositories/GalleryPhotoRepository';

export const SAMPLE_SITE_ID = 'aYCg7N7m0HLEhpBmvew3';
const ACTOR = { kind: 'agent', id: 'test-members-script' } as const;
const QUIET = { magazineCadence: 'none', inDayRemindersEnabled: false } as const;

export interface TestMember {
  uid: string;
  memberId: string;
  email: string;
  firstName: string;
  displayName: string;
  userSetting: string;
  passwordSetting: string;
}

export const TEST_MEMBERS: readonly TestMember[] = [
  {
    uid: 'famcircle-test-login-1',
    memberId: 'famcircle-test-member-1',
    email: 'test-member-1@famcircle.org',
    firstName: 'Tamar',
    displayName: 'Tamar Testwell',
    userSetting: 'DEV_TEST_USER',
    passwordSetting: 'DEV_TEST_PASSWORD',
  },
  {
    uid: 'famcircle-test-login-2',
    memberId: 'famcircle-test-member-2',
    email: 'test-member-2@famcircle.org',
    firstName: 'Tobias',
    displayName: 'Tobias Testwell',
    userSetting: 'DEV_TEST_2_USER',
    passwordSetting: 'DEV_TEST_2_PASSWORD',
  },
];

export interface LoginData {
  email: string;
  password: string;
  displayName: string;
  emailVerified: true;
}

export interface TestMemberDeps {
  logins: {
    /** null when there is no such login; any other failure must throw. */
    byEmail(email: string): Promise<{ uid: string } | null>;
    byUid(uid: string): Promise<{ uid: string; email?: string } | null>;
    create(uid: string, data: LoginData): Promise<void>;
    update(uid: string, data: LoginData): Promise<void>;
    delete(uid: string): Promise<void>;
  };
  members: Pick<MemberRepository, 'getById' | 'getByEmail' | 'getAllByUid' | 'create' | 'delete'>;
  preferences: Pick<NotificationPreferencesRepository, 'get' | 'update' | 'delete'>;
  photos: Pick<GalleryPhotoRepository, 'listAllByCreator' | 'hardDelete'>;
  files: {
    list(folder: string): Promise<string[]>;
    delete(path: string): Promise<void>;
  };
  log(line: string): void;
}

export interface RunOptions {
  siteId: string;
  /** false = dry: read and tell, write nothing. */
  apply: boolean;
}

function assertSampleSite(siteId: string): void {
  if (siteId !== SAMPLE_SITE_ID) {
    throw new Error(`Refused: this script works only on the sample site ${SAMPLE_SITE_ID}`);
  }
}

/** Both passwords, by member id. Messages name the setting, never its value. */
function readPasswords(env: Record<string, string | undefined>): Map<string, string> {
  return new Map(TEST_MEMBERS.map((person) => {
    const user = env[person.userSetting];
    const password = env[person.passwordSetting];
    if (!user || !password) {
      throw new Error(`Missing setting: ${person.userSetting} and ${person.passwordSetting} must both be set`);
    }
    if (user !== person.email) {
      throw new Error(`Refused: ${person.userSetting} is not ${person.email}`);
    }
    return [person.memberId, password];
  }));
}

/** What exists now. Throws when a login or record is not plainly ours, before anything is written. */
async function inspect(deps: TestMemberDeps, person: TestMember) {
  const [loginByEmail, loginByUid, record, recordByEmail, memberships] = await Promise.all([
    deps.logins.byEmail(person.email),
    deps.logins.byUid(person.uid),
    deps.members.getById(person.memberId),
    deps.members.getByEmail(SAMPLE_SITE_ID, person.email),
    deps.members.getAllByUid(person.uid),
  ]);
  if (loginByEmail && loginByEmail.uid !== person.uid) {
    throw new Error(`Refused: ${person.email} belongs to a login this script did not make`);
  }
  if (loginByUid && loginByUid.email !== person.email) {
    throw new Error(`Refused: login ${person.uid} has another address than ${person.email}`);
  }
  if (recordByEmail && recordByEmail.id !== person.memberId) {
    throw new Error(`Refused: ${person.email} has a member record this script did not make`);
  }
  if (memberships.some((membership) => membership.id !== person.memberId)) {
    throw new Error(`Refused: login ${person.uid} has another member record`);
  }
  if (record && (record.siteId !== SAMPLE_SITE_ID || record.uid !== person.uid
    || record.email !== person.email || record.role !== 'member')) {
    throw new Error(`Refused: member record ${person.memberId} is not as this script writes it`);
  }
  return { person, hasLogin: loginByUid !== null, hasRecord: record !== null };
}

export async function addTestMembers(
  deps: TestMemberDeps,
  options: RunOptions & { env: Record<string, string | undefined> },
): Promise<void> {
  assertSampleSite(options.siteId);
  const passwords = readPasswords(options.env);
  const found = await Promise.all(TEST_MEMBERS.map((person) => inspect(deps, person)));

  for (const { person, hasLogin, hasRecord } of found) {
    deps.log(`${person.email}: login ${person.uid} ${hasLogin ? 'exists, password and name set again' : 'to be made'}`);
    deps.log(`${person.email}: preference record to say magazineCadence none, inDayRemindersEnabled false`);
    deps.log(`${person.email}: member record ${person.memberId} ${hasRecord ? 'exists, left as it is' : 'to be made, role member'}`);
    if (!options.apply) continue;

    const login: LoginData = {
      email: person.email,
      password: passwords.get(person.memberId)!,
      displayName: person.displayName,
      emailVerified: true,
    };
    if (hasLogin) await deps.logins.update(person.uid, login);
    else await deps.logins.create(person.uid, login);

    // Before the member record: a member without this record gets the weekly digest and the reminders.
    await deps.preferences.update(person.memberId, SAMPLE_SITE_ID, QUIET);

    if (!hasRecord) {
      await deps.members.create({
        uid: person.uid,
        siteId: SAMPLE_SITE_ID,
        role: 'member',
        email: person.email,
        firstName: person.firstName,
        displayName: person.displayName,
        defaultLocale: 'en',
      }, ACTOR, { id: person.memberId });
    }

    const after = await inspect(deps, person);
    const preference = await deps.preferences.get(person.memberId, SAMPLE_SITE_ID);
    if (!after.hasLogin || !after.hasRecord
      || preference.magazineCadence !== 'none' || preference.inDayRemindersEnabled !== false) {
      throw new Error(`Read back failed for ${person.email}`);
    }
    deps.log(`${person.email}: read back: login yes, role member, magazineCadence none, inDayRemindersEnabled false`);
  }
  deps.log(options.apply ? 'DONE: both test members stand.' : 'DRY: nothing was written.');
}

export async function removeTestMembers(deps: TestMemberDeps, options: RunOptions): Promise<void> {
  assertSampleSite(options.siteId);
  const found = await Promise.all(TEST_MEMBERS.map(async (person) => ({
    ...await inspect(deps, person),
    ...await listUploads(deps, person),
  })));

  for (const { person, hasLogin, hasRecord, photos, files } of found) {
    deps.log(`${person.email}: ${photos.length} photo record(s), ${files.length} file(s), member record ${hasRecord ? 'yes' : 'no'}, login ${hasLogin ? 'yes' : 'no'}; these and the preference record go`);
    if (!options.apply) continue;

    // The login goes last: while it stands, a run that broke off can be started again and shows what is left.
    for (const photo of photos) await deps.photos.hardDelete(photo.id);
    for (const file of files) await deps.files.delete(file);
    if (hasRecord) await deps.members.delete(person.memberId);
    // After the member record: without it a member is back on the weekly digest and the reminders.
    await deps.preferences.delete(person.memberId);
    if (hasLogin) await deps.logins.delete(person.uid);

    const after = { ...await inspect(deps, person), ...await listUploads(deps, person) };
    const preference = await deps.preferences.get(person.memberId, SAMPLE_SITE_ID);
    if (after.hasLogin || after.hasRecord || after.photos.length || after.files.length || preference.updatedAt) {
      throw new Error(`Read back failed for ${person.email}: something is left, run the remove step again`);
    }
    deps.log(`${person.email}: read back: login, member record, preference record, photo records and files are gone`);
  }
  deps.log(options.apply ? 'DONE: both test members are removed.' : 'DRY: nothing was removed.');
}

async function listUploads(deps: TestMemberDeps, person: TestMember) {
  const [photos, files] = await Promise.all([
    deps.photos.listAllByCreator(SAMPLE_SITE_ID, person.uid),
    // The folder the website uploads to; the resized copies lie beside the original.
    deps.files.list(`gallery/${person.uid}/`),
  ]);
  return { photos, files };
}
