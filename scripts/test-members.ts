#!/usr/bin/env tsx
/**
 * Makes or removes the two test members of the sample site famcircle.org (famcircle#228).
 * The rules are in scripts/lib/testMembers.ts; this file only connects them to Firebase.
 *
 * Dry is the default: it READS Firebase and tells what it would do, and writes nothing.
 *   node --env-file=.env.local --import tsx scripts/test-members.ts add --site aYCg7N7m0HLEhpBmvew3
 *   node --env-file=.env.local --import tsx scripts/test-members.ts remove --site aYCg7N7m0HLEhpBmvew3
 * With --apply at the end it writes.
 *
 * The passwords come from the env file only, never as an argument, and are never printed.
 */
import { getStorage } from 'firebase-admin/storage';
import { adminAuth, initAdmin } from '../src/firebase/admin';
import { MemberRepository } from '../src/repositories/MemberRepository';
import { NotificationPreferencesRepository } from '../src/repositories/NotificationPreferencesRepository';
import { GalleryPhotoRepository } from '../src/repositories/GalleryPhotoRepository';
import { addTestMembers, removeTestMembers, SAMPLE_SITE_ID, type TestMemberDeps } from './lib/testMembers';

const USAGE = `usage: test-members.ts <add|remove> --site ${SAMPLE_SITE_ID} [--apply]`;

function parseArgs(argv: string[]) {
  const [verb, siteFlag, siteId, ...rest] = argv;
  const apply = rest.length === 1 && rest[0] === '--apply';
  // The arguments are not repeated in the message: one of them could be a secret typed by mistake.
  if ((verb !== 'add' && verb !== 'remove') || siteFlag !== '--site' || !siteId || (rest.length > 0 && !apply)) {
    throw new Error(USAGE);
  }
  return { verb, siteId, apply };
}

async function orNull<T>(lookup: Promise<T>): Promise<T | null> {
  try {
    return await lookup;
  } catch (error) {
    if ((error as { code?: string })?.code === 'auth/user-not-found') return null;
    throw error;
  }
}

function firebaseDeps(): TestMemberDeps {
  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucketName) throw new Error('Missing setting: NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET');
  initAdmin();
  const bucket = getStorage().bucket(bucketName);
  return {
    logins: {
      byEmail: (email) => orNull(adminAuth().getUserByEmail(email)),
      byUid: (uid) => orNull(adminAuth().getUser(uid)),
      create: async (uid, data) => { await adminAuth().createUser({ uid, ...data }); },
      update: async (uid, data) => { await adminAuth().updateUser(uid, data); },
      delete: (uid) => adminAuth().deleteUser(uid),
    },
    members: new MemberRepository(),
    preferences: new NotificationPreferencesRepository(),
    photos: new GalleryPhotoRepository(),
    files: {
      list: async (folder) => (await bucket.getFiles({ prefix: folder }))[0].map((file) => file.name),
      delete: async (path) => { await bucket.file(path).delete(); },
    },
    log: (line) => console.log(`[test-members] ${line}`),
  };
}

async function main() {
  const { verb, siteId, apply } = parseArgs(process.argv.slice(2));
  if (siteId !== SAMPLE_SITE_ID) {
    throw new Error(`Refused: this script works only on the sample site ${SAMPLE_SITE_ID}`);
  }
  const deps = firebaseDeps();
  if (verb === 'add') await addTestMembers(deps, { siteId, apply, env: process.env });
  else await removeTestMembers(deps, { siteId, apply });
}

main().then(() => process.exit(0)).catch((error) => {
  console.error('[test-members] failed:', error instanceof Error ? error.message : 'unknown error');
  process.exit(1);
});
