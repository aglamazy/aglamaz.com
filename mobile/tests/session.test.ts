import assert from 'node:assert/strict';
import { createMobileAuth, createTokenSession, MobileAuthError, type TokenPair, type TokenStore } from '../../src/shared/auth/session';

type Call = { url: string; body: any };
function fakeFetch(handler: (c: Call) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    const c = { url, body: JSON.parse(String(init.body)) };
    calls.push(c);
    const r = handler(c);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { impl, calls };
}
function memoryStore(initial: TokenPair | null): TokenStore & { value: TokenPair | null } {
  return {
    value: initial,
    async load() { return this.value; },
    async save(p) { this.value = p; },
    async clear() { this.value = null; },
  };
}

async function main() {
  // login sends client:"mobile" and returns the pair
  {
    const f = fakeFetch(() => ({ status: 200, body: { token: 'a1', refreshToken: 'r1' } }));
    const pair = await createMobileAuth({ baseUrl: 'http://x', fetchImpl: f.impl }).loginWithIdToken('fb');
    assert.deepEqual(pair, { token: 'a1', refreshToken: 'r1' });
    assert.equal(f.calls[0].url, 'http://x/api/auth/login');
    assert.deepEqual(f.calls[0].body, { idToken: 'fb', client: 'mobile' });
  }
  // a web-shaped answer (no refreshToken) is a failure, not a half session
  {
    const f = fakeFetch(() => ({ status: 200, body: { token: 'a1' } }));
    await assert.rejects(createMobileAuth({ baseUrl: 'http://x', fetchImpl: f.impl }).loginWithIdToken('fb'), MobileAuthError);
  }
  // refresh posts the body token; concurrent 401s share one refresh
  {
    const f = fakeFetch((c) => ({ status: 200, body: { ok: true, token: 'a2', refreshToken: `next-${c.body.refreshToken}` } }));
    const store = memoryStore({ token: 'a1', refreshToken: 'r1' });
    const s = createTokenSession(createMobileAuth({ baseUrl: 'http://x', fetchImpl: f.impl }), store);
    const results = await Promise.all([s.refresh(), s.refresh(), s.refresh()]);
    assert.deepEqual(results, [true, true, true]);
    assert.equal(f.calls.length, 1, 'one refresh for concurrent callers');
    assert.deepEqual(f.calls[0].body, { refreshToken: 'r1' });
    assert.deepEqual(store.value, { token: 'a2', refreshToken: 'next-r1' });
    assert.equal(await s.getAccessToken(), 'a2');
  }
  // a refused refresh (revoked/reused) clears the stored pair
  {
    const f = fakeFetch(() => ({ status: 401, body: { reason: 'revoked' } }));
    const store = memoryStore({ token: 'a1', refreshToken: 'r1' });
    const s = createTokenSession(createMobileAuth({ baseUrl: 'http://x', fetchImpl: f.impl }), store);
    assert.equal(await s.refresh(), false);
    assert.equal(store.value, null);
  }
  // 409 refresh_race with no newer pair in the store: not refreshed, pair kept
  {
    const f = fakeFetch(() => ({ status: 409, body: { reason: 'refresh_race' } }));
    const store = memoryStore({ token: 'a1', refreshToken: 'r1' });
    const s = createTokenSession(createMobileAuth({ baseUrl: 'http://x', fetchImpl: f.impl }), store);
    assert.equal(await s.refresh(), false);
    assert.deepEqual(store.value, { token: 'a1', refreshToken: 'r1' });
  }
  // no stored pair: no call
  {
    const f = fakeFetch(() => ({ status: 500, body: {} }));
    const s = createTokenSession(createMobileAuth({ baseUrl: 'http://x', fetchImpl: f.impl }), memoryStore(null));
    assert.equal(await s.refresh(), false);
    assert.equal(f.calls.length, 0);
  }
  console.log('session: mobile login, body refresh, single-flight, 401 clears, 409 keeps passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
