import assert from 'node:assert/strict';
import { createApiClient } from '../src/shared/api/client';
import { ApiRoute } from '../src/shared/routes';
import { getTokenExpiry, shouldRefreshAccessToken } from '../src/shared/auth/token';

const originalFetch = globalThis.fetch;

async function testApiClient(): Promise<void> {
  const calls: Request[] = [];
  let refreshes = 0;
  globalThis.fetch = async (input, init) => {
    calls.push(new Request(input, init));
    return calls.length === 1
      ? new Response('', { status: 401 })
      : Response.json({ ok: true });
  };

  const client = createApiClient({
    baseUrl: 'https://example.test',
    getAccessToken: () => 'access-token',
    getSiteId: () => 'site-1',
    refresh: async () => { refreshes += 1; return true; },
    onAuthFailure: () => { throw new Error('must not fail after a refreshed request'); },
  });

  const result = await client.request<{ ok: boolean }>(ApiRoute.SITE_PICTURES, {
    queryParams: { limit: '2' },
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(refreshes, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers.get('authorization'), 'Bearer access-token');
  assert.equal(calls[0].url, 'https://example.test/api/site/site-1/pictures?limit=2');
}

function testTokenExpiry(): void {
  const payload = Buffer.from(JSON.stringify({ iat: 100, exp: 200 })).toString('base64url');
  const token = `header.${payload}.signature`;
  assert.deepEqual(getTokenExpiry(token, 180_000), {
    iat: 100, exp: 200, ttl: 100, elapsed: 80, percentUsed: 0.8,
  });
  assert.equal(shouldRefreshAccessToken(token, 180_000), true);
  assert.equal(shouldRefreshAccessToken(token, 201_000), false);
}

async function main(): Promise<void> {
  try {
    await testApiClient();
    testTokenExpiry();
    console.log('shared core tests passed');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

void main();
