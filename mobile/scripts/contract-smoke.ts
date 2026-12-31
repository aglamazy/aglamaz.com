// FamCircle mobile POC S8 contract smoke (Dasi): the app's own shared code (shared/auth session
// + createApiClient) as the test member against a running server. Login with client:"mobile",
// refresh with the body token, then the 7 home calls with Bearer; every status must be 200.
// It also measures S1 (c): the access JWT's siteId equals GET /api/site's id.
// It proves the server path, not the Google screen: the test member signs in with its password
// through the Firebase REST API.
//
// Usage: npm --prefix mobile run contract-smoke -- [baseUrl]   (default http://localhost:3000)
// Reads DEV_TEST_USER, DEV_TEST_PASSWORD, NEXT_PUBLIC_FIREBASE_API_KEY from ../.env.local.
// Prints statuses and lengths only, never a token or credential.
import { join } from 'node:path';
import dotenv from 'dotenv';
import { createApiClient } from '../../src/shared/api/client';
import { createMobileAuth, createTokenSession, type TokenPair, type TokenStore } from '../../src/shared/auth/session';
import { apiRoutePaths, getApiPath } from '../../src/shared/routes';
import { parseJwtPayload } from '../../src/shared/auth/token';
import { homeCalls, siteIdFrom } from '../src/homeCalls';
import { APP_FALLBACK_LOCALE } from '../../src/shared/i18n/appLocale';

const baseUrl = process.argv[2] ?? 'http://localhost:3000';
const env = dotenv.config({ path: join(__dirname, '..', '..', '.env.local'), quiet: true }).parsed ?? {};
for (const key of ['DEV_TEST_USER', 'DEV_TEST_PASSWORD', 'NEXT_PUBLIC_FIREBASE_API_KEY']) {
  if (!env[key]) throw new Error(`${key} is not set in .env.local`);
}

let failed = false;
const line = (ok: boolean, text: string) => {
  if (!ok) failed = true;
  console.log(`[contract-smoke] ${ok ? 'OK  ' : 'FAIL'} ${text}`);
};

async function firebasePasswordIdToken(): Promise<string> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${env.NEXT_PUBLIC_FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: env.DEV_TEST_USER, password: env.DEV_TEST_PASSWORD, returnSecureToken: true }),
    },
  );
  const { idToken } = (await res.json()) as { idToken?: string };
  if (!idToken) throw new Error(`Firebase password sign-in failed: HTTP ${res.status}`);
  return idToken;
}

async function main() {
  console.log(`[contract-smoke] server ${baseUrl}`);
  const auth = createMobileAuth({ baseUrl });

  // 1. login with client:"mobile"
  const first = await auth.loginWithIdToken(await firebasePasswordIdToken());
  line(true, `login client:"mobile" -> 200, token len=${first.token.length}, refreshToken len=${first.refreshToken.length}`);

  // 2. refresh with the body token: a new pair, and the old refresh token is used up
  const second = await auth.refresh(first.refreshToken);
  line(second.refreshToken !== first.refreshToken, `refresh with body -> 200, rotated=${second.refreshToken !== first.refreshToken}`);

  // S1 (c): the access JWT's siteId equals GET /api/site's id (payload only, no token printed)
  const jwtSiteId = parseJwtPayload(second.token)?.siteId;
  const apiSiteId = await siteIdFrom(baseUrl, fetch)();
  console.log(`[contract-smoke] siteId equal: ${jwtSiteId === apiSiteId ? 'yes' : 'no'} (JWT siteId len=${String(jwtSiteId ?? '').length}, /api/site id len=${apiSiteId.length})`);
  if (jwtSiteId !== apiSiteId) failed = true;

  // 3. the 7 home calls with Bearer, through createApiClient
  let stored: TokenPair | null = second;
  const store: TokenStore = {
    async load() { return stored; },
    async save(p) { stored = p; },
    async clear() { stored = null; },
  };
  const session = createTokenSession(auth, store);
  const statuses: number[] = [];
  const realFetch = globalThis.fetch;
  const recordingFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await realFetch(input, init);
    statuses.push(res.status);
    return res;
  }) as typeof fetch;
  const getSiteId = siteIdFrom(baseUrl, fetch);
  const api = createApiClient({
    baseUrl,
    getAccessToken: session.getAccessToken,
    refresh: async () => {
      line(false, 'a home call got 401 and asked for a refresh');
      return false;
    },
    getSiteId,
    onAuthFailure: () => line(false, 'onAuthFailure called'),
  });
  // createApiClient calls the global fetch; record each status it gets.
  globalThis.fetch = recordingFetch;
  try {
    for (const call of homeCalls(APP_FALLBACK_LOCALE)) {
      statuses.length = 0;
      const siteId = apiRoutePaths[call.route].includes('{siteId}') ? await getSiteId() : '';
      const path = getApiPath(call.route, siteId, undefined, call.queryParams);
      try {
        const body = await api.request(call.route, { queryParams: call.queryParams });
        const size = JSON.stringify(body ?? null).length;
        line(statuses.at(-1) === 200, `${call.name.padEnd(13)} GET ${path.split('?')[0]} Bearer -> ${statuses.at(-1)} (${size} bytes)`);
      } catch (err) {
        line(false, `${call.name.padEnd(13)} GET ${path.split('?')[0]} Bearer -> ${statuses.at(-1) ?? 'no response'}: ${(err as Error).message}`);
      }
    }
  } finally {
    globalThis.fetch = realFetch;
  }

  console.log(`[contract-smoke] ${failed ? 'FAILED' : 'PASS: login, refresh and 7/7 home calls 200'}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(`[contract-smoke] FAIL ${(err as Error).message}`);
  process.exit(1);
});
