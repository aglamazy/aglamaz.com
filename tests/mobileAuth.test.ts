import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { NextRequest } from 'next/server.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.JWT_PRIVATE_KEY = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
process.env.JWT_PUBLIC_KEY = publicKey.export({ type: 'pkcs1', format: 'pem' }).toString();

const claims = {
  userId: 'user1',
  siteId: 'site1',
  role: 'member',
  firstName: 'Test',
  lastName: 'User',
};

async function main() {
  const { signAccessToken } = await import('../src/auth/service');
  const { signJwt } = await import('../src/auth/jwt');
  const { buildRefreshClaims } = await import('../src/auth/tokens');
  const { ACCESS_TOKEN } = await import('../src/auth/cookies');
  const meRoute = await import('../src/app/api/auth/me/route');

  const access = signAccessToken(claims);
  const bearer = await meRoute.GET(new NextRequest('http://localhost/api/auth/me', {
    headers: { authorization: `Bearer ${access}` },
  }));
  assert.equal(bearer.status, 200);
  assert.equal((await bearer.json()).user_id, 'user1');
  assert.equal(bearer.headers.get('access-control-allow-origin'), null);

  const cookieAccess = signAccessToken({ ...claims, userId: 'cookie-user' });
  const bearerAccess = signAccessToken({ ...claims, userId: 'bearer-user' });
  const cookieWins = await meRoute.GET(new NextRequest('http://localhost/api/auth/me', {
    headers: {
      authorization: `Bearer ${bearerAccess}`,
      cookie: `${ACCESS_TOKEN}=${cookieAccess}`,
    },
  }));
  assert.equal(cookieWins.status, 200);
  assert.equal((await cookieWins.json()).user_id, 'cookie-user');

  const rejectedTokens = [
    signJwt(buildRefreshClaims(claims, 30, 'refresh-jti'), { expiresInSec: 3600, jti: 'refresh-jti' }),
    signAccessToken(claims, -5),
    'not-a-jwt',
  ];
  for (const token of rejectedTokens) {
    const res = await meRoute.GET(new NextRequest('http://localhost/api/auth/me', {
      headers: { authorization: `Bearer ${token}` },
    }));
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  }

  console.log('mobileAuth: Bearer /api/auth/me, cookie precedence, rejected tokens, and no CORS passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
