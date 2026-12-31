// famcircle#229: confirmation links and their stored end time, on made-up data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase-admin/firestore';
import { NextRequest } from 'next/server.js';
import { makeFakeFirestore } from './helpers/fakeFirestore';
import { ConfirmationLinkTooOldError, FamilyRepository } from '../src/repositories/FamilyRepository';
import { CONFIRMATION_LINK_HOURS } from '../src/constants/confirmationLink';

const MINUTE = 60_000;
type Call = (request: Request) => Promise<Response>;

function storeRequest(rest: Record<string, unknown>) {
  const db = makeFakeFirestore();
  (FamilyRepository.prototype as any).getDb = () => db;
  return db.collection('signupRequests').add({
    verificationToken: 'invented', status: 'pending_verification', firstName: 'Dana', email: 'dana@example.test', siteId: 'site-a', ...rest,
  });
}
const post = (body: unknown) => new NextRequest('https://family.example.test/api', { method: 'POST', body: JSON.stringify(body) });

async function main() {
  const repository = new FamilyRepository();
  const at = (minutes: number) => Timestamp.fromMillis(Date.now() + minutes * MINUTE);

  await storeRequest({ expiresAt: at(1) });
  assert.equal((await repository.verifySignupRequest('invented')).firstName, 'Dana', 'one minute before the end');
  for (const minutes of [-1, -30 * 24 * 60]) {
    const ref = await storeRequest({ expiresAt: at(minutes) });
    await assert.rejects(repository.verifySignupRequest('invented'), ConfirmationLinkTooOldError, `${minutes} minutes`);
    await assert.rejects(repository.verifySignupRequest('invented', 'user-1'), ConfirmationLinkTooOldError);
    assert.equal((await ref.get()).data()!.status, 'pending_verification', 'nothing is completed');
  }
  for (const rest of [{}, { expiresAt: null }, { expiresAt: '2099-01-01' }, { expiresAt: {} }]) {
    await storeRequest(rest);
    await assert.rejects(repository.verifySignupRequest('invented'), ConfirmationLinkTooOldError, `end time ${JSON.stringify(rest)}`);
  }

  // Once only: a completed request is not found again, before its end too.
  await storeRequest({ expiresAt: at(60) });
  assert.equal((await repository.verifySignupRequest('invented', 'user-1')).status, 'pending');
  const quiet = console.error;
  console.error = console.warn = () => {};
  await assert.rejects(repository.verifySignupRequest('invented', 'user-1'), /Failed to verify/);

  // The three routes answer 410, which the pages turn into "too old, get a new one".
  await storeRequest({ expiresAt: at(-1), source: 'invite' });
  (FamilyRepository.prototype as any).getInviteByToken = async () => ({ token: 'invite', siteId: 'site-a', status: 'active' });
  process.env.FIREBASE_PROJECT_ID = 'made-up';
  const routes: Array<[Call, unknown, string]> = [
    [(await import('../src/app/api/signup/verify/route')).POST as Call, { token: 'invented' }, 'signup/link-too-old'],
    [(await import('../src/app/api/signup/complete-verification/route')).POST as Call, { token: 'invented', userId: 'user-1' }, 'signup/link-too-old'],
  ];
  for (const [call, body, code] of routes) {
    const response = await call(post(body));
    assert.deepEqual([response.status, (await response.json()).code], [410, code]);
  }
  const read = (name: string) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  assert.equal(read('src/app/api/invite/verify/route.ts').match(/instanceof ConfirmationLinkTooOldError/g)?.length, 2);
  console.error = quiet;

  assert.equal(CONFIRMATION_LINK_HOURS, 24);
  for (const name of ['src/app/api/signup/request-verification/route.ts', 'src/app/api/invite/[token]/register/route.ts']) {
    assert.match(read(name), /CONFIRMATION_LINK_HOURS \* 60 \* 60 \* 1000/);
  }
  for (const locale of ['en', 'he', 'tr', 'ar']) {
    const texts = JSON.parse(read(`public/locales/${locale}/common.json`));
    for (const key of ['signupLinkTooOld', 'inviteLinkTooOld']) assert.ok(texts[key].includes('{{hours}}'), `${locale}: ${key}`);
    assert.ok(texts.confirmationLinkTooOldTitle && texts.getNewLink);
  }
  console.log('confirmationLinks.test: ok');
}
main().catch((error) => { console.error(error); process.exit(1); });
