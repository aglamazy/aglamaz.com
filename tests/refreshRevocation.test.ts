// famcircle#207: refresh tokens are revocable. Covers Done-when 1 (verify, rotation, reuse,
// logout, unstored token, two sessions), Done-when 2 (web cookie refresh response unchanged)
// and Done-when 5's unit cases (concurrent rotation, reuse after the grace window, no stored
// jti). The Firestore side runs the same decideRefreshUse rule; its transaction is the
// repository's, measured in the localhost smoke.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { NextRequest } from 'next/server.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.JWT_PRIVATE_KEY = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
process.env.JWT_PUBLIC_KEY = publicKey.export({ type: 'pkcs1', format: 'pem' }).toString();

const claims = { userId: 'user1', siteId: 'site1', role: 'member', firstName: 'Test', lastName: 'User' };

async function main() {
  const service = await import('../src/auth/service');
  const { decideRefreshUse } = await import('../src/repositories/RefreshTokenRepository');
  const { MemoryRefreshStore } = await import('./helpers/memoryRefreshStore');
  const { signJwt } = await import('../src/auth/jwt');
  const { buildRefreshClaims } = await import('../src/auth/tokens');
  const refreshRoute = await import('../src/app/api/auth/refresh/route');
  const logoutRoute = await import('../src/app/api/auth/refresh/logout/route');
  const { REFRESH_TOKEN, ACCESS_TOKEN } = await import('../src/auth/cookies');

  const GRACE = service.REFRESH_RACE_GRACE_MS;
  let store = new MemoryRefreshStore();
  const fresh = () => {
    store = new MemoryRefreshStore();
    service.setRefreshStoreForTests(store);
  };

  const cookieRequest = (path: string, token: string) =>
    new NextRequest(`http://localhost${path}`, { method: 'POST', headers: { cookie: `${REFRESH_TOKEN}=${token}` } });
  const bodyRequest = (path: string, token: string) =>
    new NextRequest(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: token }),
    });

  const tests: Array<[string, () => Promise<void>]> = [
    ['decideRefreshUse: the rule table', async () => {
      assert.equal(decideRefreshUse(null, 'u', 0, GRACE), 'missing');
      assert.equal(decideRefreshUse({ userId: 'other', state: 'active' }, 'u', 0, GRACE), 'missing');
      assert.equal(decideRefreshUse({ userId: 'u', state: 'revoked' }, 'u', 0, GRACE), 'missing');
      assert.equal(decideRefreshUse({ userId: 'u', state: 'active' }, 'u', 0, GRACE), 'fresh');
      assert.equal(decideRefreshUse({ userId: 'u', state: 'used', usedAtMs: 0 }, 'u', GRACE, GRACE), 'grace');
      assert.equal(decideRefreshUse({ userId: 'u', state: 'used', usedAtMs: 0 }, 'u', GRACE + 1, GRACE), 'reused');
    }],

    ['DW1: a fresh token rotates', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const rotated = await service.rotateRefreshToken(token);
      assert.equal(rotated.use, 'fresh');
      assert.ok(rotated.token && rotated.token !== token);
    }],

    ['DW1: a rotated-away token is refused, and reusing it revokes the user\'s other tokens', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const next = (await service.rotateRefreshToken(token)).token!;
      const other = await service.signRefreshToken(claims);
      store.nowMs += GRACE + 1;
      assert.equal((await service.rotateRefreshToken(token)).use, 'reused');
      assert.equal((await service.rotateRefreshToken(next)).use, 'missing', 'successor revoked');
      assert.equal((await service.rotateRefreshToken(other)).use, 'missing', 'second session revoked');
    }],

    ['DW1: after logout the token is refused', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      await service.revokeRefreshToken(token);
      assert.equal((await service.rotateRefreshToken(token)).use, 'missing');
    }],

    ['DW1 + DW5c: a correctly signed token with no stored jti is refused', async () => {
      fresh();
      const jti = 'never-stored';
      const token = signJwt(buildRefreshClaims(claims, 30, jti), { expiresInSec: 3600, jti });
      const rotated = await service.rotateRefreshToken(token);
      assert.equal(rotated.use, 'missing');
      assert.ok(rotated.payload, 'signature verified, so the refusal is the store\'s');
      const res = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      assert.equal(res.status, 401);
    }],

    ['DW1: two tokens for one user (web and mobile) both rotate', async () => {
      fresh();
      const web = await service.signRefreshToken(claims);
      const mobile = await service.signRefreshToken(claims);
      assert.equal((await service.rotateRefreshToken(web)).use, 'fresh');
      assert.equal((await service.rotateRefreshToken(mobile)).use, 'fresh');
    }],

    ['DW1: revokeAllRefreshTokens revokes every token of the user only', async () => {
      fresh();
      const a = await service.signRefreshToken(claims);
      const b = await service.signRefreshToken(claims);
      const stranger = await service.signRefreshToken({ ...claims, userId: 'user2' });
      await service.revokeAllRefreshTokens('user1');
      assert.equal((await service.rotateRefreshToken(a)).use, 'missing');
      assert.equal((await service.rotateRefreshToken(b)).use, 'missing');
      assert.equal((await service.rotateRefreshToken(stranger)).use, 'fresh');
    }],

    ['DW5a: two concurrent rotations of one jti: one winner, loser gets grace, winner\'s token still works', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const [r1, r2] = await Promise.all([service.rotateRefreshToken(token), service.rotateRefreshToken(token)]);
      const uses = [r1.use, r2.use].sort();
      assert.deepEqual(uses, ['fresh', 'grace']);
      const winner = (r1.use === 'fresh' ? r1 : r2).token!;
      assert.equal((await service.rotateRefreshToken(winner)).use, 'fresh', 'no revoke-all inside the window');
    }],

    ['DW5a route: grace answer is ok/no cookies for a cookie client, 409 refresh_race for a body client', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const first = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      assert.equal(first.status, 200);
      const cookieRetry = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      assert.equal(cookieRetry.status, 200);
      assert.deepEqual(await cookieRetry.json(), { ok: true });
      assert.equal(cookieRetry.cookies.getAll().length, 0, 'grace answer sets no cookies');
      const bodyRetry = await refreshRoute.POST(bodyRequest('/api/auth/refresh', token));
      assert.equal(bodyRetry.status, 409);
      assert.equal((await bodyRetry.json()).reason, 'refresh_race');
    }],

    ['DW5b: a used jti presented after the grace window revokes all of the user\'s tokens (route 401)', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const ok = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      const successor = ok.cookies.get(REFRESH_TOKEN)!.value;
      store.nowMs += GRACE + 1;
      const replay = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      assert.equal(replay.status, 401);
      const after = await refreshRoute.POST(cookieRequest('/api/auth/refresh', successor));
      assert.equal(after.status, 401, 'successor revoked by the reuse');
    }],

    ['DW2: web cookie refresh answer is unchanged: {ok:true} and both cookies with the same attributes', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const res = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ok: true });
      const access = res.cookies.get(ACCESS_TOKEN)!;
      const refresh = res.cookies.get(REFRESH_TOKEN)!;
      assert.equal(access.path, '/');
      assert.equal(access.httpOnly, true);
      assert.equal(access.sameSite, 'lax');
      assert.equal(access.maxAge, 60 * 120);
      assert.equal(refresh.path, '/api/auth/refresh');
      assert.equal(refresh.httpOnly, true);
      assert.equal(refresh.sameSite, 'lax');
      assert.equal(refresh.maxAge, 60 * 60 * 24 * 30);
    }],

    ['mobile body refresh returns its pair without cookies', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const res = await refreshRoute.POST(bodyRequest('/api/auth/refresh', token));
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.equal(typeof body.token, 'string');
      assert.equal(typeof body.refreshToken, 'string');
      assert.equal(res.cookies.getAll().length, 0);
    }],

    ['mobile body refresh distinguishes invalid, expired, and access tokens', async () => {
      fresh();
      const invalid = await refreshRoute.POST(bodyRequest('/api/auth/refresh', 'not-a-jwt'));
      assert.equal((await invalid.json()).reason, 'invalid_body_token');
      const expired = signJwt(buildRefreshClaims(claims, 30, 'expired'), { expiresInSec: -10, jti: 'expired' });
      const expiredRes = await refreshRoute.POST(bodyRequest('/api/auth/refresh', expired));
      assert.equal((await expiredRes.json()).reason, 'expired_body_token');
      const access = service.signAccessToken(claims);
      const accessRes = await refreshRoute.POST(bodyRequest('/api/auth/refresh', access));
      assert.equal((await accessRes.json()).reason, 'wrong_type_body_token');
    }],

    ['access token minted on refresh does not pass as a refresh token', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const res = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      const access = res.cookies.get(ACCESS_TOKEN)!.value;
      assert.equal(service.verifyRefreshToken(access), null);
    }],

    ['DW1 route: logout revokes the cookie token and clears cookies; replay then gets 401', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      const out = await logoutRoute.POST(cookieRequest('/api/auth/refresh/logout', token));
      assert.equal(out.status, 200);
      assert.equal(out.cookies.get(REFRESH_TOKEN)!.value, '');
      assert.equal(out.cookies.get(ACCESS_TOKEN)!.value, '');
      const replay = await refreshRoute.POST(cookieRequest('/api/auth/refresh', token));
      assert.equal(replay.status, 401);
    }],

    ['DW1 route: logout with a body token (non-cookie client) revokes it', async () => {
      fresh();
      const token = await service.signRefreshToken(claims);
      await logoutRoute.POST(bodyRequest('/api/auth/refresh/logout', token));
      assert.equal((await service.rotateRefreshToken(token)).use, 'missing');
    }],
  ];

  for (const [name, fn] of tests) {
    await fn();
    console.log(`refreshRevocation: ${name} passed`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
