import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createPreviewServer, PREVIEW_HOST } from '../scripts/previewServer';
import { signInWithGoogle } from '../src/googleLogin.web';
import { PREVIEW_STAND_IN } from '../src/previewStandIn.web';
import { secureTokenStore } from '../src/secureTokenStore.web';

const src = path.resolve(__dirname, '../src');

async function standIns() {
  await assert.rejects(signInWithGoogle(), (error: Error) => error.name === PREVIEW_STAND_IN && error.message.includes('רק בטלפון'));
  await assert.rejects(secureTokenStore.save({ token: 'a', refreshToken: 'b' }), { name: PREVIEW_STAND_IN });
  assert.equal(await secureTokenStore.load(), null, 'the preview holds no token');
  // An ASCII marker, so that it is also found in the phone's binary bundle, if it ever got there.
  assert.match(PREVIEW_STAND_IN, /^[\x20-\x7e]+$/);
  for (const name of readdirSync(src)) {
    const text = readFileSync(path.join(src, name), 'utf8');
    if (!name.endsWith('.web.ts')) assert.ok(!text.includes(PREVIEW_STAND_IN) && !/previewStandIn|\.web'/.test(text), name);
  }
}

async function server() {
  const webRoot = mkdtempSync(path.join(os.tmpdir(), 'preview-'));
  writeFileSync(path.join(webRoot, 'index.html'), '<!DOCTYPE html><html><head></head><body>the app</body></html>');
  writeFileSync(path.join(webRoot, 'app.js'), 'the script');
  const upstream: Array<{ url: string; init?: RequestInit }> = [];
  const preview = createPreviewServer({
    webRoot, siteOrigin: 'https://site.example.test',
    fetchImpl: (async (url: URL, init?: RequestInit) => {
      upstream.push({ url: String(url), init });
      return new Response('{"id":"site"}', { headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch,
  });
  await new Promise<void>((resolve) => preview.listen(0, PREVIEW_HOST, resolve));
  const { port, address } = preview.address() as AddressInfo;
  assert.equal(address, '127.0.0.1');
  // node:http and not fetch: fetch tidies a path like /../ before it is sent.
  const get = (target: string, options: { method?: string; headers?: Record<string, string> } = {}) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request({ host: PREVIEW_HOST, port, path: target, ...options }, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; }).on('end', () => resolve({ status: res.statusCode!, body }));
      });
      req.on('error', reject).end();
    });
  try {
    assert.match((await get('/')).body, /<iframe title="app" src="\/login" width="360"/);
    assert.match((await get('/?width=412')).body, /width="412"/);
    assert.match((await get('/?width=99999')).body, /src="\/login" width="360"/);
    for (const screen of ['/login', '/login?x=1', '/other']) {
      assert.deepEqual(await get(screen), { status: 200, body: '<!DOCTYPE html><html><head><link rel="icon" href="data:,"></head><body>the app</body></html>' });
    }
    assert.equal((await get('/app.js')).body, 'the script');
    assert.equal((await get('/missing.js')).status, 404);

    const site = await get('/api/site?locale=he&extra=1', { headers: { cookie: 'access_token=x', authorization: 'Bearer x' } });
    assert.deepEqual(site, { status: 200, body: '{"id":"site"}' });
    assert.equal(upstream[0].url, 'https://site.example.test/api/site?locale=he');
    assert.equal(upstream[0].init?.headers, undefined, 'nothing of the browser goes along');
    for (const refused of ['/api', '/api/', '/api/auth/me', '/api/site/abc/pictures', '/api/site/', '/%61pi/auth/login', '/api%2Fauth/me']) {
      assert.equal((await get(refused)).status, 403, refused);
    }
    assert.equal((await get('/api/site', { method: 'POST' })).status, 405);
    assert.equal((await get('/api/site', { headers: { host: 'evil.example.test' } })).status, 403);
    for (const language of ['', '?locale=', '?locale=fr', '?locale=he-IL', '?locale=EN', '?locale=fr&locale=he']) {
      assert.equal((await get(`/api/site${language}`)).status, 400, `language ${language}`);
    }
    assert.equal(upstream.length, 1, 'only the one allowed path reached the site');
    for (const outside of ['/%2e%2e/%2e%2e/etc/passwd.json', '/..%2f..%2fpackage.json']) {
      assert.ok([403, 404].includes((await get(outside)).status), outside);
    }
  } finally {
    await new Promise((resolve) => preview.close(resolve));
    rmSync(webRoot, { recursive: true });
  }
}

async function main() {
  await standIns();
  await server();
  console.log('preview: stand-ins log nobody in; one API path; 127.0.0.1 only passed');
}
main().catch((error) => { console.error(error); process.exit(1); });
