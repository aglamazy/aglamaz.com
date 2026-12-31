// famcircle#248: which fields of the site's record the browser gets, and the owner as a yes or no.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SITE_FIELD_IS_PUBLIC, toPublicSite } from '../src/entities/Site';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.JWT_PRIVATE_KEY = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
process.env.JWT_PUBLIC_KEY = publicKey.export({ type: 'pkcs1', format: 'pem' }).toString();
process.env.NEXT_SITE_ID = 'site1';

const PUBLIC = ['aboutFamily', 'calendarSystems', 'defaultCalendarSystem', 'defaultLocale', 'id', 'isDemo', 'name', 'platformName'];

async function run() {
  const { SiteRepository } = await import('../src/repositories/SiteRepository');
  const record: Record<string, unknown> = {
    ownerUid: 'owner-1', sendSettings: { digest: { enabled: true } }, blogAutogenEnabled: true, isDemo: true, defaultLocale: 'he',
    calendarSystems: ['gregorian'], defaultCalendarSystem: 'gregorian', somethingNew: 'x',
    locales: { he: { name: 'משפחה', aboutFamily: 'עלינו', platformName: 'אתר' } },
  };
  (SiteRepository.prototype as any).getDb = () => ({
    collection: () => ({ doc: () => ({ get: async () => ({ id: 'site1', exists: true, data: () => record }) }) }),
  });

  // Every field the server reads has its own line in the list: a new one without a decision fails here.
  const { TranslationService } = await import('../src/services/TranslationService');
  TranslationService.isEnabled = () => true;
  const whole = (await new SiteRepository().get('site1'))!;
  const inHebrew = (await new SiteRepository().get('site1', 'he'))!;
  for (const field of [...Object.keys(whole), ...Object.keys(inHebrew)]) assert.ok(Object.hasOwn(SITE_FIELD_IS_PUBLIC, field), `decide in SITE_FIELD_IS_PUBLIC: ${field}`);
  assert.deepEqual(Object.entries(SITE_FIELD_IS_PUBLIC).filter(([, isPublic]) => isPublic).map(([field]) => field).sort(), PUBLIC);

  const seen = toPublicSite(inHebrew)!;
  assert.deepEqual(Object.keys(seen).sort(), PUBLIC); assert.equal(seen.name, 'משפחה');
  assert.ok(!/ownerUid|owner-1|sendSettings/.test(JSON.stringify([seen, toPublicSite(whole)])));
  assert.deepEqual(Object.keys(toPublicSite({ ...inHebrew, somethingNew: 'x', constructor: 'x' } as any)!).sort(), PUBLIC, 'an unknown field stays on the server');
  assert.equal(toPublicSite(null), null);

  // Whoever hands the record on takes that one way.
  for (const file of ['api/site/route.ts', 'app/layout.tsx', 'admin/layout.tsx', 'auth/layout.tsx', 'public/layout.tsx', '[locale]/layout.tsx', '[locale]/page.tsx']) {
    assert.match(readFileSync(`src/app/${file}`, 'utf8'), /toPublicSite\(siteI(nfo|d)/, file);
  }

  // The owner: yes or no, for admins only.
  const { signAccessToken } = await import('../src/auth/service');
  const guard = await import('../src/lib/withMemberGuard');
  const { GET } = await import('../src/app/api/site/[siteId]/admin/owner/route');
  const ask = async (role: string) => {
    const token = signAccessToken({ userId: 'user1', siteId: 'site1', role, firstName: 'T', lastName: 'M' } as any);
    guard.__setMockCookies((() => ({ get: () => ({ value: token }) })) as any);
    guard.__setMockMemberRepository({ getByUid: async () => ({ id: 'm1', uid: 'user1', siteId: 'site1', role }) } as any);
    const res = await GET(new Request('https://example.test/'), { params: Promise.resolve({ siteId: 'site1' }) } as any);
    return [res.status, await res.json()];
  };
  assert.deepEqual(await ask('admin'), [200, { hasOwner: true }]);
  assert.equal((await ask('member'))[0], 403);
  record.ownerUid = '';
  assert.deepEqual(await ask('admin'), [200, { hasOwner: false }]);

  // The dashboard's notice
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: {} } } });
  const { default: AdminEmailNotice } = await import('../src/app/admin/dashboard/AdminEmailNotice');
  const notice = (hasOwner: boolean | null) => renderToStaticMarkup(createElement(AdminEmailNotice, { hasOwner, email: '', saving: false, error: '', onEmail() {}, onSave() {} }));
  assert.match(notice(false), /Admin email is missing/); assert.match(notice(false), /type="email"/);
  assert.equal(notice(true), ''); assert.equal(notice(null), '', 'not before the server has answered');
  console.log('publicSite.test: ok');
}
run().catch((error) => { console.error(error); process.exit(1); });
