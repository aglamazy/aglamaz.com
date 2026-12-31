// famcircle#248: one check of the language for every text that is stored or translated.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.JWT_PRIVATE_KEY = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
process.env.JWT_PUBLIC_KEY = publicKey.export({ type: 'pkcs1', format: 'pem' }).toString();
process.env.NEXT_SITE_ID = 'site1';

const OUTSIDE = ['fr', 'fr-FR', 'xx', 'he.name', 'he.name.x', 'hebrew', '__proto__', '*'];
const ONES_OF_OURS = [['he', 'he'], ['he-IL', 'he'], ['he-il', 'he'], ['iw', 'he'], ['en-US', 'en'], ['tr', 'tr'], ['ar-EG', 'ar']] as const;
const now = Timestamp.fromMillis(1_700_000_000_000);
const inHebrew = (field: string, value: string) => ({ he: { [field]: value, [`${field}$meta`]: { source: 'manual', updatedAt: now } } });

type Write = { how: string; path: string; data: Record<string, any> };
const writes: Write[] = [];
const translations: string[] = [];
const records = new Map<string, Record<string, any>>();

function document(path: string) {
  const snap = () => ({ id: path.split('/')[1], exists: records.has(path), data: () => records.get(path) });
  return {
    id: path.split('/')[1],
    get: async () => snap(),
    set: async (data: Record<string, any>) => { writes.push({ how: 'set', path, data }); records.set(path, data); },
    update: async (data: Record<string, any>) => { writes.push({ how: 'update', path, data }); },
  };
}
const db = {
  collection: (name: string) => ({
    doc: (id = 'new') => document(`${name}/${id}`),
    add: async (data: Record<string, any>) => { const ref = document(`${name}/new`); await ref.set(data); return ref; },
  }),
};

/** What the calls below wrote and translated, and nothing from before. */
async function during(work: () => Promise<unknown>, background = 5) {
  writes.length = 0; translations.length = 0;
  let error: any = null; let result: any;
  try { result = await work(); } catch (e) { error = e; }
  await new Promise((done) => setTimeout(done, background)); // translations started in the background
  return { error, result, writes: [...writes], translations: [...translations] };
}
const languagesWritten = (all: Write[]) => [...new Set(all.flatMap(({ data }) => [
  ...Object.keys(data.locales ?? {}),
  ...Object.keys(data).filter((k) => /^locales\.|^translationMeta\.requested\./.test(k)).map((k) => k.replace(/^(locales|translationMeta\.requested)\./, '').split('.')[0]),
]))].sort();

async function run() {
  const { TranslationService } = await import('../src/services/TranslationService');
  TranslationService.isEnabled = () => true;
  TranslationService.translateText = async ({ to }: any) => { translations.push(to); return `in ${to}`; };
  TranslationService.translateHtml = async ({ to }: any) => { translations.push(to); return { title: `in ${to}`, content: `in ${to}` }; };
  const { DEFAULT_LOCALE } = await import('../src/i18n');
  const { default: nextConfig } = await import('../next-i18next.config.js');
  assert.equal(DEFAULT_LOCALE, 'he'); assert.equal(nextConfig.i18n.defaultLocale, 'he');

  const L = await import('../src/services/LocalizationService');
  const { SiteRepository } = await import('../src/repositories/SiteRepository');
  const { BlogRepository } = await import('../src/repositories/BlogRepository');
  const { BlessingRepository } = await import('../src/repositories/BlessingRepository');
  const { GalleryPhotoRepository } = await import('../src/repositories/GalleryPhotoRepository');
  const { AnniversaryRepository } = await import('../src/repositories/AnniversaryRepository');
  for (const R of [SiteRepository, BlogRepository, BlessingRepository, GalleryPhotoRepository, AnniversaryRepository]) (R.prototype as any).getDb = () => db;
  (SiteRepository.prototype as any).revalidateSite = async () => {};

  // The shared step
  const doc = { content: 'שלום', locales: inHebrew('content', 'שלום') };
  const ref = document('blessings/b1') as any;
  for (const locale of OUTSIDE) {
    const read = await during(() => L.ensureLocale(doc, ref, locale, ['content']));
    assert.equal(read.error, null); assert.equal(read.result, doc, 'the reader gets the record as it stands');
    assert.deepEqual([read.writes, read.translations], [[], []], `reading in ${locale}`);
    const save = await during(() => L.saveLocalizedContent(ref, doc, locale, { content: 'x' }, 'gpt', now));
    assert.equal(save.error?.name, 'UnsupportedLocaleError'); assert.deepEqual(save.writes, [], `saving in ${locale}`);
    assert.throws(() => L.buildLocalizedUpdate(doc, locale, { content: 'x' }, 'manual', now), /Unsupported language/);
  }
  for (const [locale, key] of ONES_OF_OURS) {
    assert.deepEqual(Object.keys(L.buildLocalizedUpdate(doc, locale, { content: 'x' }, 'manual', now)), [`locales.${key}.content`, `locales.${key}.content$meta`]);
    const save = await during(() => L.saveLocalizedContent(ref, doc, locale, { content: 'x' }, 'manual', now));
    assert.equal(save.result.locales[key].content, 'x'); assert.deepEqual(languagesWritten(save.writes), [key]);
    const read = await during(() => L.ensureLocale(doc, ref, locale, ['content']));
    assert.deepEqual(read.translations, key === 'he' ? [] : [key]); assert.deepEqual(languagesWritten(read.writes), key === 'he' ? [] : [key]);
  }
  console.log('siteLanguages: the shared step passed');

  // The site's record
  const siteRecord = {
    ownerUid: 'u1', name: 'משפחה', createdAt: now, updatedAt: now,
    locales: { he: { ...inHebrew('name', 'משפחה').he, ...inHebrew('aboutFamily', 'עלינו').he, ...inHebrew('platformName', 'אתר').he } },
  };
  records.set('sites/site1', siteRecord);
  const sites = new SiteRepository();
  for (const locale of OUTSIDE) {
    const read = await during(() => sites.get('site1', locale));
    assert.equal(read.result.name, 'משפחה', `${locale}: the default language's answer`);
    assert.deepEqual([read.writes, read.translations], [[], []]);
  }
  const turkish = await during(() => sites.get('site1', 'tr-TR'));
  assert.equal(turkish.result.name, 'in tr'); assert.deepEqual(turkish.translations, ['tr', 'tr', 'tr']); assert.deepEqual(languagesWritten(turkish.writes), ['tr']);
  assert.ok((await sites.get('site1'))!.locales, 'no language asked: the whole record, for the server');

  const about = { siteId: 'site1', aboutFamily: 'x', supportedLocales: ['he', 'en', 'fr', 'he.x'], calendarSystems: ['gregorian'] as any, defaultCalendarSystem: 'gregorian' as any };
  const aboutOurs = await during(() => sites.updateAbout({ ...about, sourceLang: 'he-IL' }));
  assert.equal(aboutOurs.error, null); assert.deepEqual(aboutOurs.translations, ['en']); assert.deepEqual(languagesWritten(aboutOurs.writes), ['en', 'he']);
  const content = await during(() => sites.updateSiteContent({ siteId: 'site1', locale: 'he', name: 'x', requestTranslations: true, supportedLocales: ['he', 'en', 'fr', 'he.x'] }), 200);
  assert.equal(content.error, null); assert.ok(content.translations.every((to) => to === 'en') && content.translations.length === 3); assert.deepEqual(languagesWritten(content.writes), ['en', 'he']);

  // Every place that writes a text
  const blogs = new BlogRepository(), blessings = new BlessingRepository(), photos = new GalleryPhotoRepository(), events = new AnniversaryRepository();
  records.set('blessings/b1', { siteId: 'site1', authorId: 'user1', ...doc });
  records.set('galleryPhotos/p1', { siteId: 'site1', createdBy: 'user1', locales: inHebrew('description', 'x') });
  records.set('anniversaries/e1', { siteId: 'site1', ownerId: 'user1', name: 'x', type: 'birthday', date: now, locales: inHebrew('name', 'x') });
  records.set('blogPosts/new', {});
  const image = { url: 'https://example.test/a.jpg', width: 1, height: 1 };
  const places: Record<string, (locale: string) => Promise<unknown>> = {
    'new site': (locale) => sites.create({ ownerUid: 'u1', name: 'x', locale, country: 'IL' }),
    'site text': (locale) => sites.updateSiteContent({ siteId: 'site1', locale, name: 'x' }),
    'about the family': (sourceLang) => sites.updateAbout({ ...about, supportedLocales: ['he'], sourceLang }),
    'new blessing': (locale) => blessings.create({ blessingPageId: 'bp', siteId: 'site1', authorId: 'u1', authorName: 'A', content: 'x', locale }),
    'blessing': (locale) => blessings.update('b1', { content: 'x', locale }),
    'new photo': (locale) => photos.create({ siteId: 'site1', createdBy: 'u1', date: new Date(0), imagesWithDimensions: [image], description: 'x', locale }),
    'photo': (locale) => photos.update('p1', { description: 'x', locale }),
    'new event': (locale) => events.create({ siteId: 'site1', ownerId: 'u1', createdBy: 'u1', name: 'x', type: 'birthday', date: new Date(0), isAnnual: true, locale }),
    'event': (locale) => events.update('e1', { name: 'x', locale }),
    'new blog post': (primaryLocale) => blogs.create({ authorId: 'u1', siteId: 'site1', primaryLocale, isPublic: true, localeContent: { title: 'x', content: 'x' } }),
    'blog post': (locale) => blogs.upsertLocale('new', locale, { title: 'x', content: 'x' }),
    'blog translation': (locale) => blogs.addTranslation('new', locale, { title: 'x', content: 'x' }),
    'blog translation asked for': (locale) => blogs.markTranslationRequested('new', locale),
  };
  for (const [place, write] of Object.entries(places)) {
    for (const locale of OUTSIDE) {
      const out = await during(() => write(locale));
      assert.equal(out.error?.name, 'UnsupportedLocaleError', `${place}, ${locale}: ${out.error}`);
      assert.deepEqual([out.writes, out.translations], [[], []], `${place}, ${locale}`);
    }
    for (const [locale, key] of ONES_OF_OURS) {
      const out = await during(() => write(locale));
      assert.equal(out.error, null, `${place}, ${locale}: ${out.error?.stack}`);
      const written = languagesWritten(out.writes);
      assert.ok(written.includes(key) && (place === 'about the family' || written.length === 1), `${place}, ${locale}: ${written}`);
    }
  }
  console.log(`siteLanguages: ${Object.keys(places).length} places that write passed`);

  // The answers of the addresses
  const { signAccessToken } = await import('../src/auth/service');
  const guard = await import('../src/lib/withMemberGuard');
  const token = signAccessToken({ userId: 'user1', siteId: 'site1', role: 'admin', firstName: 'T', lastName: 'M' } as any);
  guard.__setMockCookies((() => ({ get: () => ({ value: token }) })) as any);
  guard.__setMockMemberRepository({ getByUid: async () => ({ id: 'm1', uid: 'user1', siteId: 'site1', role: 'admin' }), getById: async () => null } as any);
  const { BlessingPageRepository } = await import('../src/repositories/BlessingPageRepository');
  const { MemberRepository } = await import('../src/repositories/MemberRepository');
  BlessingPageRepository.prototype.getById = async () => ({ id: 'bp', siteId: 'site1', isPublic: true, eventId: 'e1' }) as any;
  MemberRepository.prototype.getByUid = async () => null as any;
  MemberRepository.prototype.listBySite = async () => [];
  const { TagNotificationService } = await import('../src/services/TagNotificationService');
  TagNotificationService.filterSiteMemberIds = async () => [];
  records.set('blogPosts/post1', { siteId: 'site1', authorId: 'user1', isPublic: true, primaryLocale: 'he', locales: { he: { title: 'x', content: 'x' } } });

  const at = '../src/app/api/site/[siteId]';
  const send = async (route: string, method: string, body: object, locale: string, params = {}) => {
    const handlers = await import(`${at}/${route}/route`);
    const request = new Request('https://example.test/', { method, body: JSON.stringify(body), headers: { 'x-locale': locale } });
    return handlers[method](request, { params: Promise.resolve({ siteId: 'site1', ...params }) }) as Promise<Response>;
  };
  const addresses: Array<[string, string, (l: string) => object, object?]> = [
    ['photos', 'POST', (locale) => ({ date: '2026-01-01', images: ['https://example.test/a.jpg'], description: 'x', locale })],
    ['photos/[photoId]', 'PUT', (locale) => ({ description: 'x', locale }), { photoId: 'p1' }],
    ['anniversaries', 'POST', () => ({ name: 'x', type: 'birthday', date: '2026-01-01' })],
    ['anniversaries/[anniversaryId]', 'PUT', () => ({ name: 'x' }), { anniversaryId: 'e1' }],
    ['blessing-pages/[blessingPageId]/blessings', 'POST', () => ({ content: 'x' }), { blessingPageId: 'bp' }],
    ['blessing-pages/[blessingPageId]/blessings/[blessingId]', 'PUT', () => ({ content: 'x' }), { blessingPageId: 'bp', blessingId: 'b1' }],
    ['blessing-pages/[blessingPageId]/blessings/public', 'POST', () => ({ authorName: 'A', content: 'x' }), { blessingPageId: 'bp' }],
    ['description', 'POST', (locale) => ({ locale, name: 'x' })],
    ['settings', 'PUT', (sourceLang) => ({ aboutFamily: 'x', sourceLang })],
    ['blog', 'POST', (lang) => ({ title: 'x', content: 'x', lang })],
    ['blog', 'PUT', (lang) => ({ id: 'post1', title: 'x', lang })],
  ];
  for (const [route, method, body, params] of addresses) {
    const out = await during(() => send(route, method, body('fr'), 'fr', params));
    assert.equal(out.error, null, `${method} ${route}: ${out.error}`);
    assert.equal(out.result.status, 400, `${method} ${route}`);
    assert.deepEqual(await out.result.json(), { error: 'Unsupported language', code: 'unsupported_language' });
    assert.deepEqual([out.writes, out.translations], [[], []], `${method} ${route}`);
  }
  console.log(`siteLanguages: ${addresses.length} addresses answer 400 passed`);

  // A new post without a language: the browser's counts if it is one of ours, else the default one
  const { POST: newPost } = await import('../src/app/api/site/[siteId]/blog/route');
  for (const [header, key] of [['fr', 'he'], ['*', 'he'], [null, 'he'], ['fr-FR,fr;q=0.9', 'he'], ['tr-TR,tr;q=0.9', 'tr'], ['en', 'en']] as const) {
    const request = new Request('https://example.test/', { method: 'POST', body: JSON.stringify({ title: 'x', content: 'x' }), headers: header ? { 'accept-language': header } : {} });
    const out = await during(() => newPost(request, { params: Promise.resolve({ siteId: 'site1' }) } as any));
    assert.equal(out.result.status, 201, `header ${header}`); assert.deepEqual(languagesWritten(out.writes), [key], `header ${header}`);
    assert.equal((await out.result.json()).post.primaryLocale, key);
  }
  console.log('siteLanguages: a new post without a language passed');

  // What the form gets, and says in the reader's language
  const { createApiClient } = await import('../src/shared/api/client');
  const { ApiRoute } = await import('../src/shared/routes');
  const { refusedLanguageText } = await import('../src/utils/saveError');
  const { DEFAULT_RESOURCES, SUPPORTED_LOCALES } = await import('../src/i18n');
  const client = createApiClient({ baseUrl: 'https://example.test', getAccessToken: () => null, refresh: async () => false, getSiteId: () => 'site1', onAuthFailure() {} });
  const errorFor = async (response: Response) => {
    const real = globalThis.fetch; globalThis.fetch = (async () => response) as any;
    try { return await client.request(ApiRoute.SITE_PHOTOS, { method: 'POST', body: {} }).then(() => null, (e) => e); } finally { globalThis.fetch = real; }
  };
  const refusal = await errorFor(await send('blog', 'POST', { title: 'x', content: 'x', lang: 'fr' }, 'fr'));
  assert.equal(refusal.status, 400);
  const lines = SUPPORTED_LOCALES.map((l) => refusedLanguageText(refusal, (key) => (DEFAULT_RESOURCES[l].common as any)[key]));
  assert.equal(new Set(lines).size, 4); assert.ok(lines.every((line) => line && line !== 'undefined' && !/HTTP|400/.test(line)));
  const other = await errorFor(new Response('no json', { status: 500, statusText: 'Down' }));
  assert.equal(other.message, 'HTTP 500 Down'); assert.equal(refusedLanguageText(other, String), null, 'every other error as before');
  assert.equal(refusedLanguageText(new Error('x'), String), null);
  console.log('siteLanguages: the refusal in the reader\'s language passed');

  // Reading a post: no translation is asked for, and no mark is written
  const { GET } = await import('../src/app/api/site/[siteId]/blog/route');
  for (const lang of ['fr', 'he.x', 'he-IL']) {
    const out = await during(() => GET(new Request(`https://example.test/?id=post1&lang=${lang}`, { headers: { 'accept-language': 'fr' } }), { params: Promise.resolve({ siteId: 'site1' }) } as any));
    assert.equal(out.result.status, 200); assert.equal((await out.result.json()).localized.title, 'x');
    assert.deepEqual([out.writes, out.translations], [[], []], lang);
  }
  // The two public addresses only read, in whatever language: DEFAULT_LANG, one of ours or another
  const { BlogRepository: Blogs } = await import('../src/repositories/BlogRepository');
  Blogs.prototype.getPublicBySite = async () => [(await new Blogs().getById('post1'))!];
  const publicList = await import('../src/app/api/site/[siteId]/blog/public/route');
  const publicPost = await import('../src/app/api/site/[siteId]/blog/public/[postId]/route');
  for (const header of [null, 'en', 'tr', 'fr', '*', 'he.x']) {
    const request = () => new Request('https://example.test/', { headers: header ? { 'accept-language': header } : {} });
    for (const read of [() => publicList.GET(request(), { params: Promise.resolve({ siteId: 'site1' }) }), () => publicPost.GET(request(), { params: Promise.resolve({ postId: 'post1' }) } as any)]) {
      const out = await during(read);
      assert.equal(out.result.status, 200); assert.deepEqual([out.writes, out.translations], [[], []], `public, header ${header}`);
    }
  }
  const { POST: translate } = await import('../src/app/api/site/[siteId]/blog/translate/route');
  const ask = (lang: string) => translate(new Request('https://example.test/', { method: 'POST', body: JSON.stringify({ postId: 'post1', lang }) }) as any);
  const refused = await during(() => ask('fr'));
  assert.equal(refused.result.status, 400); assert.deepEqual([refused.writes, refused.translations], [[], []]);
  const translated = await during(() => ask('tr-TR'));
  assert.equal(translated.result.status, 200); assert.deepEqual(translated.translations, ['tr']); assert.deepEqual(languagesWritten(translated.writes), ['tr']);
  console.log('siteLanguages: reading and translating a post passed');
}
run().catch((error) => { console.error(error); process.exit(1); });
