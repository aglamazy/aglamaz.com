import assert from 'node:assert/strict';
import { ApiRoute, getApiPath } from '../../src/shared/routes';
import { homeCalls, siteIdFrom } from '../src/homeCalls';

async function main() {
  const calls = homeCalls('he', new Date(2026, 11, 19));
  assert.equal(calls.length, 7);
  assert.deepEqual(calls.map((c) => c.route), [
    ApiRoute.AUTH_ME, ApiRoute.SITE_PUBLIC_INFO, ApiRoute.SITE_MEMBER_INFO,
    ApiRoute.SITE_ANNIVERSARIES, ApiRoute.SITE_ANNIVERSARIES, ApiRoute.SITE_BLOG, ApiRoute.SITE_PICTURES,
  ]);
  assert.deepEqual(calls[3].queryParams, { month: '11', year: '2026' }, 'December, 0-based');
  assert.deepEqual(calls[4].queryParams, { month: '0', year: '2027' }, 'next month rolls the year');
  assert.equal(getApiPath(ApiRoute.SITE_PICTURES, 's1', undefined, calls[6].queryParams), '/api/site/s1/pictures?limit=6&locale=he&sizes=400x400');

  let n = 0;
  const f = (async () => { n++; return new Response(JSON.stringify({ id: 'site-1' }), { status: 200 }); }) as unknown as typeof fetch;
  const getSiteId = siteIdFrom('http://x', f);
  assert.equal(await getSiteId(), 'site-1');
  assert.equal(await getSiteId(), 'site-1');
  assert.equal(n, 1, 'GET /api/site once');

  const noId = (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch;
  await assert.rejects(siteIdFrom('http://x', noId)(), /no id/);
  console.log('homeCalls: the 7 home calls with web params, getSiteId from /api/site passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
