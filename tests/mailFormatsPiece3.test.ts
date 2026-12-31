import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import ts from 'typescript';
import { NextRequest, NextResponse } from 'next/server';
import { checkMail } from 'agents-mail';
import * as account from '../src/services/AccountMailTemplates';
import * as family from '../src/services/FamilyMailTemplates';
import { renderFamCircleMail, toAgentsMailInput, type FamCircleMailInput } from '../src/services/AgentsMailRenderer';
import * as outsiderInput from '../src/lib/outsiderInput';
import * as confirmationLink from '../src/constants/confirmationLink';
import { OUTSIDER_LIMITS } from '../src/constants/outsiderLimits';
import { BlogRepository } from '../src/repositories/BlogRepository';

const base = { to: 'member@example.test', siteName: 'Example Family', siteBaseUrl: 'https://family.example.test' };
const unsafe = '<b>x</b>';
const from = 'sender@example.test';
const link = `${base.siteBaseUrl}/confirm/sample`;
let variants = 0;
function verify(input: FamCircleMailInput) {
  assert.deepEqual(checkMail(toAgentsMailInput(input)), []);
  const rendered = renderFamCircleMail(input);
  assert.ok(!rendered.html.includes(unsafe), 'submitted markup must not become a tag');
  const visible = rendered.html.replace(/<[^>]*>/g, '');
  if (input.content.quoted || input.content.contact?.name) {
    assert.ok(visible.includes('&lt;b&gt;x&lt;/b&gt;'));
    assert.ok(rendered.text.includes(unsafe));
  }
  const { quoted, contact, ...ownWords } = input.content;
  assert.ok(!JSON.stringify(ownWords).includes(unsafe), 'outsider text appears only in quoted/contact');
  assert.ok(!input.subject.includes(unsafe));
  assert.match(rendered.html, new RegExp(`dir="${input.locale === 'he' || input.locale === 'ar' ? 'rtl' : 'ltr'}"`));
  assert.ok(input.content.footer.includes(input.siteName));
  if (input.siteName !== 'FamCircle') {
    assert.doesNotMatch(visible + rendered.text + rendered.subject, /FamCircle/i);
  }
  variants++;
  return rendered;
}
function templateTests() {
  for (const locale of ['he', 'en', 'tr', 'ar']) {
    const o = { ...base, locale };
    const loginOptions = { ...o, verificationUrl: link, fromAddress: `Example Sender <${from}>`, firstName: unsafe, name: unsafe };
    for (const input of [account.signupVerificationMailInput(loginOptions), account.inviteVerificationMailInput(loginOptions),
      account.passwordResetMailInput({ ...loginOptions, resetUrl: link })]) {
      const result = verify(input);
      assert.equal(input.kind, 'login');
      assert.equal(input.state, undefined);
      assert.ok(input.content.notice?.includes(from));
      assert.ok(!input.content.notice?.includes('Example Sender'));
      assert.ok(!JSON.stringify(input.content).includes(unsafe));
      assert.ok(!result.text.includes(unsafe));
      for (const field of ['facts', 'items', 'quoted', 'contact']) assert.equal(input.content[field as keyof typeof input.content], undefined);
      if (input.siteName === 'FamCircle') {
        assert.equal(toAgentsMailInput(input).shape.brand.logoUrl, 'https://famcircle.org/mail/famcircle-tree.png');
        assert.ok(!result.text.includes(base.siteName));
      }
    }
    const welcome = account.welcomeMailInput({ ...o, firstName: 'Dana', appUrl: link });
    verify(welcome);
    assert.equal(welcome.kind, 'done');
    assert.ok(!welcome.content.headline.includes('Dana'));
    assert.equal(welcome.content.body[0], family.familyMailGreeting(locale, 'Dana'));
    const admin = { ...o, name: unsafe + 'a'.repeat(70), email: 'visitor@example.test', message: unsafe, actionUrl: link, role: 'member' };
    for (const input of [account.contactFormMailInput(admin), account.pendingMemberMailInput(admin), account.newMemberMailInput(admin), account.guestBlessingMailInput(admin)]) {
      verify(input);
      assert.equal(input.content.contact?.name?.length, 60);
      assert.equal(input.content.contact?.email, admin.email);
      assert.ok(!JSON.stringify({ subject: input.subject, ...input.content, quoted: undefined, contact: undefined }).includes(admin.email));
    }
    assert.equal(account.contactFormMailInput(admin).content.button, undefined);
    assert.equal(account.pendingMemberMailInput(admin).kind, 'request');
    assert.equal(account.newMemberMailInput(admin).content.facts?.length, 1);
    assert.equal(account.newMemberMailInput({ ...admin, role: unsafe }).content.facts, undefined);
    assert.deepEqual(checkMail(toAgentsMailInput(account.newMemberMailInput({ ...admin, role: 'admin' }))), []);
    for (const decision of ['approved', 'changes_requested', 'denied'] as const) {
      const input = family.blogDecisionMailInput({ ...o, decision, postUrl: link });
      assert.deepEqual(checkMail(toAgentsMailInput(input)), []);
      const result = family.buildBlogDecisionEmail({ ...o, decision, postUrl: link });
      assert.doesNotMatch(result.text, /undefined|null|“”|״״|«»/);
      assert.equal(input.content.headline, input.subject, 'the headline says what happened');
      assert.equal(input.content.body[0], family.familyMailGreeting(locale));
    }
  }
  assert.equal(account.mailSenderAddress(`Sender <${from}>`), from);
  assert.equal(account.mailSenderAddress(from), from);
  assert.throws(() => account.mailSenderAddress(undefined));
  assert.throws(() => account.mailSenderAddress(`Sender <${from}>\r\nBcc: other@example.test`));
  assert.throws(() => account.mailSenderAddress('one@example.test,two@example.test'));
  assert.equal(account.resolveAccountMailLocale('ar', 'en'), 'ar');
  assert.equal(account.resolveAccountMailLocale('invalid', 'tr'), 'tr');
  assert.equal(account.resolveAccountMailLocale(undefined, undefined), 'he');
  assert.equal(account.resolveAccountMailLocale({ language: 'en' }, 'ar'), 'ar');
}

// Execute the actual route/service source with isolated collaborators. No Firebase or transport I/O.
function harness(file: string, modules: Record<string, unknown>, env: Record<string, string> = {}) {
  const exports: Record<string, any> = {}, logs: string[] = [];
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports, URL, Request, Response, Error,
    crypto: { randomUUID: () => 'sample-token' },
    process: { env },
    console: { error: (...args: unknown[]) => logs.push(args.map(String).join(' ')), warn: (...args: unknown[]) => logs.push(args.map(String).join(' ')) },
    require(name: string) {
      if (name in modules) return modules[name];
      if (name === 'next/server') return { NextResponse };
      if (name === 'crypto') return crypto;
      if (name === '@/services/AccountMailTemplates') return account;
      if (name === '@/services/FamilyMailTemplates') return family;
      if (name === '@/lib/outsiderInput') return outsiderInput;
      if (name === '@/constants/confirmationLink') return confirmationLink;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return { exports, logs };
}
const site = { id: 'site-a', name: base.siteName, defaultLocale: 'en', ownerUid: 'owner-a', isDemo: false };
const siteNameModule = { resolveDigestSiteName: (value: typeof site) => value.name };
const urls = {
  AppRoute: { AUTH_SIGNUP_VERIFY: 'signup', AUTH_INVITE_VERIFY: 'invite', APP_DASHBOARD: 'app', ADMIN_PENDING_MEMBERS: 'pending', ADMIN_SITE_MEMBERS: 'members', ADMIN_DASHBOARD: 'admin' },
  getBaseUrlForSite: async (id: string) => { assert.equal(id, site.id); return base.siteBaseUrl; },
  getUrl: async (route: string, id: string) => { assert.equal(id, site.id); return `${base.siteBaseUrl}/${route}/sample-token`; },
};
async function signupTests() {
  async function run(host: string, bodySite?: string, demo = false, language: unknown = 'en') {
    const stored: any[] = [], sent: any[] = [], approved: string[] = [], lookups: string[] = [];
    const { exports } = harness('src/app/api/signup/request-verification/route.ts', {
      '@/repositories/SiteRepository': { SiteRepository: class {
        async getIdByDomain(domain: string) { lookups.push(domain); return domain === 'family.example.test' ? site.id : null; }
        async get(id: string) { assert.equal(id, site.id); return { ...site, isDemo: demo }; }
      } },
      '../../../../repositories/FamilyRepository': { FamilyRepository: class {
        async createSignupRequest(value: any) { stored.push(value); return { id: 'signup-one' }; }
        async processSignupRequest(id: string) { approved.push(id); }
        async updateSignupRequestEmailVerified() {}
      } },
      '@/services/EmailService': { emailService: { send: async (value: any) => { sent.push(value); } } },
      '@/services/DigestTemplateService': siteNameModule,
      '@/utils/serverUrls': urls,
      '@/utils/siteUtils': { shouldAutoApprove: (value: typeof site) => value.isDemo },
    }, { GMAIL_FROM_EMAIL: `Example Sender <${from}>`, NEXT_SITE_ID: site.id });
    const response = await exports.POST(new NextRequest(`https://${host}/api/signup/request-verification`, {
      method: 'POST', body: JSON.stringify({ firstName: unsafe, email: base.to, siteId: bodySite, language }),
    }));
    return { response, stored, sent, approved, lookups };
  }
  const unknown = await run('unknown.example.test', site.id);
  assert.equal(unknown.response.status, 404);
  assert.equal(unknown.stored.length, 0);
  assert.equal(unknown.sent.length, 0);
  const ordinary = await run('family.example.test', site.id);
  const foreign = await run('family.example.test', 'demo-site-b');
  const absent = await run('family.example.test');
  for (const result of [ordinary, foreign, absent]) {
    assert.equal(result.response.status, 200);
    assert.equal(result.stored.length, 1);
    assert.equal(result.stored[0].siteId, site.id);
    assert.equal(result.approved.length, 0);
    assert.equal(result.sent.length, 1);
    assert.equal(result.sent[0].siteId, site.id);
    assert.equal(result.sent[0].kind, 'signup-verification');
    assert.equal(result.sent[0].carrier, 'gmail');
    assert.equal(result.sent[0].lang, 'en');
    assert.ok(!result.sent[0].text.includes(unsafe));
    assert.ok(result.sent[0].text.includes(from));
  }
  assert.equal(foreign.sent[0].html, ordinary.sent[0].html);
  assert.equal(absent.sent[0].html, ordinary.sent[0].html);
  const demo = await run('family.example.test', 'not-a-demo-site', true);
  assert.equal(demo.approved.length, 1);
  assert.equal(demo.sent.length, 0);
  assert.equal(demo.stored[0].siteId, site.id);
  const language = await run('family.example.test', site.id, false, 'ar');
  assert.equal(language.sent[0].lang, 'ar');
  const invalid = await run('family.example.test', site.id, false, 'bad');
  assert.equal(invalid.sent[0].lang, 'en');
}
async function inviteTests() {
  const sent: any[] = [], stored: any[] = [];
  const { exports } = harness('src/app/api/invite/[token]/register/route.ts', {
    '@/firebase/admin': { initAdmin() {}, adminAuth: () => ({ getUserByEmail: async () => ({ uid: 'invite-user', displayName: unsafe }) }) },
    '@/repositories/FamilyRepository': { FamilyRepository: class {
      async getInviteByToken() { return { id: 'invite', token: 'sample', siteId: site.id, status: 'active' }; }
      async getMemberByUserId(_uid: string, siteId: string) { assert.equal(siteId, site.id); return null; }
      async createSignupRequest(value: any) { stored.push(value); return { id: 'signup', status: value.status }; }
    } },
    '@/repositories/SiteRepository': { SiteRepository: class { async get(id: string) { assert.equal(id, site.id); return { ...site, defaultLocale: 'tr' }; } } },
    '@/services/DigestTemplateService': siteNameModule,
    '@/utils/serverUrls': urls,
    '@/services/EmailService': { emailService: { send: async (value: any) => { sent.push(value); } } },
  }, { GMAIL_FROM_EMAIL: `Example Sender <${from}>` });
  const response = await exports.POST(new Request('https://foreign.example.test/api/invite/sample/register', {
    method: 'POST', body: JSON.stringify({ name: unsafe, email: base.to, siteId: 'foreign-site' }),
  }), { params: Promise.resolve({ token: 'sample' }) });
  assert.equal(response.status, 200);
  assert.equal(stored[0].firstName, unsafe);
  assert.equal(stored[0].siteId, site.id);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'invite-verification');
  assert.equal(sent[0].carrier, 'gmail');
  assert.equal(sent[0].lang, 'tr');
  assert.ok(!sent[0].text.includes(unsafe));
  assert.ok(sent[0].text.includes(from));
  assert.ok(sent[0].text.includes(base.siteBaseUrl));
  assert.ok(!sent[0].text.includes('foreign.example.test'));
}
/** Each form without a login, against its limits: a refusal comes before anything is stored, sent or changed. */
async function outsiderLimitTests() {
  assert.deepEqual(OUTSIDER_LIMITS, { name: 100, email: 200, message: 5000 });
  const post = (body: unknown) => new NextRequest('https://family.example.test/form', { method: 'POST', body: JSON.stringify(body) });
  const mail = (acts: string[]) => ({ emailService: { send: async () => { acts.push('mail'); } } });
  const common = { '@/services/DigestTemplateService': siteNameModule, '@/utils/serverUrls': urls };
  const env = { GMAIL_FROM_EMAIL: from };

  const forms: Record<string, (body: Record<string, unknown>) => Promise<{ status: number; acts: string[] }>> = {
    async contact(body) {
      const acts: string[] = [];
      const { exports } = harness('src/app/api/site/[siteId]/contact/route.ts', {
        '@/repositories/ContactRepository': { contactRepository: { addContactMessage: async () => { acts.push('stored'); return {}; } } },
        '@/services/AdminNotificationService': { adminNotificationService: { notify: async () => { acts.push('mail'); } } },
      });
      const { status } = await exports.POST(post(body), { params: Promise.resolve({ siteId: site.id }) });
      return { status, acts };
    },
    async signup({ name, ...body }) {
      const acts: string[] = [];
      const { exports } = harness('src/app/api/signup/request-verification/route.ts', {
        ...common,
        '@/repositories/SiteRepository': { SiteRepository: class { async getIdByDomain() { return site.id; } async get() { return site; } } },
        '../../../../repositories/FamilyRepository': { FamilyRepository: class {
          async createSignupRequest() { acts.push('stored'); return { id: 'signup' }; }
          async updateSignupRequestEmailVerified() {}
        } },
        '@/services/EmailService': mail(acts),
        '@/utils/siteUtils': { shouldAutoApprove: () => false },
      }, env);
      const { status } = await exports.POST(post({ ...body, firstName: name }));
      return { status, acts };
    },
    async invite(body) {
      const acts: string[] = [];
      const { exports } = harness('src/app/api/invite/[token]/register/route.ts', {
        ...common,
        '@/firebase/admin': { initAdmin() {}, adminAuth: () => ({
          getUserByEmail: async () => { acts.push('login read'); return { uid: 'u', displayName: 'Another' }; },
          updateUser: async () => { acts.push('login changed'); },
          getUser: async () => ({ uid: 'u' }),
        }) },
        '@/repositories/FamilyRepository': { FamilyRepository: class {
          async getInviteByToken() { return { id: 'invite', token: 'sample', siteId: site.id, status: 'active' }; }
          async getMemberByUserId() { return null; }
          async createSignupRequest() { acts.push('stored'); return { id: 'signup' }; }
        } },
        '@/repositories/SiteRepository': { SiteRepository: class { async get() { return site; } } },
        '@/services/EmailService': mail(acts),
      }, env);
      const { status } = await exports.POST(post(body), { params: Promise.resolve({ token: 'sample' }) });
      return { status, acts };
    },
  };

  const address = (length: number) => `${'a'.repeat(length - '@example.test'.length)}@example.test`;
  const good = { name: 'n'.repeat(100), email: address(200), message: 'm'.repeat(5000) };
  const refused: Array<[string, Record<string, unknown>]> = [
    ['a long name', { name: 'n'.repeat(101) }], ['a long address', { email: address(201) }],
    ['two addresses', { email: 'one@example.test,two@example.test' }], ['two addresses, spaced', { email: 'one@example.test two@example.test' }],
    ['a second line', { email: 'one@example.test\nBcc: two@example.test' }],
    ['a name that is no text', { name: ['x'] }], ['an address that is no text', { email: { a: 1 } }], ['an empty name', { name: '  ' }],
  ];
  const messages: Array<[string, Record<string, unknown>]> = [
    ['a long message', { message: 'm'.repeat(5001) }], ['a message that is no text', { message: { a: 1 } }], ['no message', { message: undefined }],
  ];
  for (const [form, send] of Object.entries(forms)) {
    const passed = await send(good);
    assert.equal(passed.status, 200, `${form}: at the limits`);
    assert.ok(passed.acts.includes('stored') && passed.acts.includes('mail'), form);
    assert.equal((await send({ ...good, name: ` ${good.name} ` })).status, 200, `${form}: spaces around do not count`);
    for (const [what, change] of [...refused, ...(form === 'contact' ? messages : [])]) {
      const { status, acts } = await send({ ...good, ...change });
      assert.deepEqual([status, acts], [400, []], `${form}: ${what}`);
    }
  }
  // The pages stop at the same numbers.
  const page = (name: string) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  for (const [name, fields] of [['src/app/[locale]/contact/ContactForm.tsx', 3], ['src/components/SignupForm.tsx', 2], ['src/components/memorial/PublicMemorialPage.tsx', 3]] as const) {
    assert.equal(page(name).match(/maxLength=\{OUTSIDER_LIMITS\.(name|email|message)\}/g)?.length, fields, name);
  }
}
async function resetTests() {
  const responses: string[] = [];
  for (const scenario of ['known', 'unknown', 'send-fails', 'build-fails', 'link-fails', 'init-fails']) {
    const sent: any[] = [], settings: any[] = [];
    const { exports, logs } = harness('src/app/api/auth/password/reset/route.ts', {
      '@/firebase/admin': {
        initAdmin: () => { if (scenario === 'init-fails') throw new Error('private detail'); },
        adminAuth: () => ({
          getUserByEmail: async () => { if (scenario === 'unknown') throw Object.assign(new Error('private address'), { code: 'auth/user-not-found' }); return { displayName: unsafe }; },
          generatePasswordResetLink: async (_email: string, actionSettings: any) => { settings.push(actionSettings); if (scenario === 'link-fails') throw new Error('private detail'); return 'https://auth.example.test/reset/sample'; },
        }),
      },
      '@/services/EmailService': { emailService: { send: async (message: any) => { if (scenario === 'send-fails') throw new Error('private detail'); sent.push(message); } } },
    }, scenario === 'build-fails' ? {} : { GMAIL_FROM_EMAIL: from });
    const response = await exports.POST(new NextRequest('https://untrusted.example.test/api/auth/password/reset', {
      method: 'POST', headers: { origin: 'https://untrusted.example.test' }, body: JSON.stringify({ email: base.to, locale: 'en' }),
    }));
    responses.push(`${response.status}:${await response.text()}`);
    if (settings.length) assert.equal(settings[0], undefined, 'no configured return address means none');
    if (scenario === 'known') {
      assert.equal(sent.length, 1);
      assert.equal(sent[0].kind, 'password-reset');
      assert.equal(sent[0].carrier, 'gmail');
      assert.equal(sent[0].lang, 'en');
      assert.ok(!sent[0].text.includes(unsafe));
      assert.ok(sent[0].html.includes('https://famcircle.org/mail/famcircle-tree.png'));
    } else assert.equal(sent.length, 0);
    for (const line of logs) assert.equal(line, '[mail] kind=password-reset error=Error');
  }
  assert.equal(new Set(responses).size, 1);
  assert.equal(responses[0], '200:{"success":true}');
  let settings: any;
  const configured = harness('src/app/api/auth/password/reset/route.ts', {
    '@/firebase/admin': { initAdmin() {}, adminAuth: () => ({ getUserByEmail: async () => ({}), generatePasswordResetLink: async (_: string, value: any) => { settings = value; return link; } }) },
    '@/services/EmailService': { emailService: { send: async () => {} } },
  }, { GMAIL_FROM_EMAIL: from, NEXT_PUBLIC_APP_URL: 'https://configured.example.test' });
  await configured.exports.POST(new NextRequest('https://foreign.example.test/reset', { method: 'POST', body: JSON.stringify({ email: base.to }) }));
  assert.equal(settings.url, 'https://configured.example.test/auth/login');
}
async function decisionTests() {
  const repo = new BlogRepository();
  for (const decision of ['approved', 'changes_requested', 'denied']) {
    const sent: any[] = [];
    const { exports } = harness('src/app/api/review/[token]/route.ts', {
      '@/utils/serverUrls': urls,
      '@/repositories/BlogRepository': { blogRepository: {
        getByReviewToken: async () => ({ id: 'post', siteId: site.id, authorId: 'author' }), decideReview: async () => ({}), getReviewMailTitle: () => 'A title',
      } },
      '@/repositories/FamilyRepository': { FamilyRepository: class { async getMemberByUserId() { return { email: base.to, defaultLocale: 'en', firstName: 'Dana' }; } } },
      '@/repositories/SiteRepository': { SiteRepository: class { async get() { return site; } } },
      '@/services/DigestTemplateService': siteNameModule,
      '@/services/EmailService': { emailService: { send: async (value: any) => { sent.push(value); } } },
    });
    const response = await exports.POST(new NextRequest(`${base.siteBaseUrl}/api/review/sample`, { method: 'POST', body: JSON.stringify({ decision, feedback: 'Please shorten it.' }) }), { params: Promise.resolve({ token: 'sample' }) });
    assert.equal(response.status, 200);
    assert.ok(sent[0].text.includes(`: ${base.siteBaseUrl}/app/blog${decision === 'approved' ? '' : '/post/edit'}\n`), decision);
  }
  for (const variant of ['no-name-no-title', 'display-name-other-title', 'primary-title']) {
    const sent: any[] = [];
    const post = { id: 'post', siteId: site.id, authorId: 'author', primaryLocale: 'he', locales: variant === 'no-name-no-title' ? {} : { he: { title: variant === 'primary-title' ? 'Primary' : ' ' }, en: { title: 'Other language' } } };
    const { exports } = harness('src/app/api/review/[token]/route.ts', {
      '@/utils/serverUrls': urls,
      '@/repositories/BlogRepository': { blogRepository: { getByReviewToken: async () => post, decideReview: async () => post, getReviewMailTitle: (value: any) => repo.getReviewMailTitle(value) } },
      '@/repositories/FamilyRepository': { FamilyRepository: class { async getMemberByUserId() { return { email: base.to, defaultLocale: 'en', firstName: '', displayName: variant === 'no-name-no-title' ? '' : 'Dana' }; } } },
      '@/repositories/SiteRepository': { SiteRepository: class { async get() { return site; } } },
      '@/services/DigestTemplateService': siteNameModule,
      '@/services/EmailService': { emailService: { send: async (value: any) => { sent.push(value); } } },
    });
    const response = await exports.POST(new NextRequest(`${base.siteBaseUrl}/api/review/sample`, { method: 'POST', body: JSON.stringify({ decision: 'approved' }) }), { params: Promise.resolve({ token: 'sample' }) });
    assert.equal(response.status, 200);
    assert.equal(sent.length, 1, 'a missing name or title must not suppress the mail');
    assert.ok(sent[0].text.includes(variant === 'no-name-no-title' ? 'Hi,' : 'Hi Dana,'));
    assert.ok(sent[0].text.includes(`Read it on the site: ${base.siteBaseUrl}/app/blog\n`), 'an approved post is read, not edited');
    assert.ok(sent[0].text.includes(variant === 'primary-title' ? '“Primary”' : variant === 'display-name-other-title' ? '“Other language”' : 'Your post was approved'));
  }
}
async function adminTests() {
  const sent: any[] = [], logs: string[] = [];
  let broken = false;
  const tested = harness('src/services/AdminNotificationService.ts', {
    '@/services/EmailService': { emailService: { send: async (value: any) => { if (broken) throw new Error('private address'); sent.push(value); } } },
    '../repositories/NotificationRepository': { notificationRepository: { addNotification: async (value: any) => ({ id: 'note', ...value }) } },
    '../firebase/admin': { adminAuth: () => ({ getUser: async (id: string) => { assert.equal(id, 'owner-a'); return { email: 'owner@example.test' }; } }) },
    '@/repositories/SiteRepository': { SiteRepository: class { async get(id: string) { assert.equal(id, site.id); return { ...site, defaultLocale: 'he' }; } } },
    './DigestTemplateService': siteNameModule, '@/utils/serverUrls': urls,
    './AccountMailTemplates': account,
  });
  const service = new tested.exports.AdminNotificationService();
  for (const type of ['contact_form', 'pending_member', 'new_member', 'guest_blessing']) {
    await service.notify(type, { siteId: site.id, name: unsafe, firstName: unsafe, authorName: unsafe, email: 'visitor@example.test', guestEmail: 'visitor@example.test', message: unsafe, content: unsafe, role: 'member' });
  }
  assert.equal(sent.length, 4);
  for (const message of sent) {
    assert.equal(message.to, 'owner@example.test');
    assert.equal(message.lang, 'he');
    assert.equal(message.carrier, 'gmail');
    assert.equal(message.kind, 'admin-notification');
    assert.ok(message.text.includes(unsafe));
    assert.ok(!message.html.includes(unsafe));
  }
  await service.notify('contact_form', { siteId: site.id, name: unsafe });
  assert.equal(sent.length, 4, 'a failed template must not send a JSON fallback');
  broken = true;
  await service.notify('pending_member', { siteId: site.id, firstName: unsafe, email: 'visitor@example.test' });
  let contactSaved = false;
  const contactRoute = harness('src/app/api/site/[siteId]/contact/route.ts', {
    '@/repositories/ContactRepository': { contactRepository: { addContactMessage: async () => { contactSaved = true; return { id: 'contact' }; } } },
    '@/services/AdminNotificationService': { adminNotificationService: service },
  });
  const contactResponse = await contactRoute.exports.POST(new NextRequest(`${base.siteBaseUrl}/api/site/${site.id}/contact`, {
    method: 'POST', body: JSON.stringify({ name: unsafe, email: 'visitor@example.test', message: unsafe, timeToSubmitMs: 5000 }),
  }), { params: Promise.resolve({ siteId: site.id }) });
  assert.equal(contactResponse.status, 200, 'mail failure must not fail the contact form');
  assert.equal(contactSaved, true);
  logs.push(...tested.logs);
  assert.deepEqual(logs, ['[mail] kind=contact_form siteId=site-a error=Error', '[mail] kind=pending_member siteId=site-a error=Error', '[mail] kind=contact_form siteId=site-a error=Error']);
}
async function welcomeTests() {
  const sent: any[] = [];
  let siteLocale: string | undefined = 'ar';
  const { exports } = harness('src/services/UserNotificationService.ts', {
    '@/services/EmailService': { emailService: { send: async (value: any) => { sent.push(value); } } },
    '@/repositories/SiteRepository': { SiteRepository: class { async get() { return { ...site, defaultLocale: siteLocale }; } } },
    '@/utils/serverUrls': urls, './DigestTemplateService': siteNameModule, './AccountMailTemplates': account,
  });
  const service = new exports.UserNotificationService();
  await service.sendWelcomeEmail({ firstName: 'Dana', email: base.to, siteId: site.id, locale: 'tr' });
  await service.sendWelcomeEmail({ firstName: 'Dana', email: base.to, siteId: site.id });
  siteLocale = undefined;
  await service.sendWelcomeEmail({ firstName: 'Dana', email: base.to, siteId: site.id });
  assert.deepEqual(sent.map((m) => m.lang), ['tr', 'ar', 'he']);
  for (const message of sent) {
    assert.equal(message.kind, 'welcome');
    assert.equal(message.carrier, 'gmail');
    assert.ok(message.text.includes('Dana'));
  }

  // The name was typed by a stranger: only what can be a name is greeted, and the mail goes out either way.
  const greeted = async (firstName: string) => {
    sent.length = 0;
    await service.sendWelcomeEmail({ firstName, email: base.to, siteId: site.id, locale: 'en' });
    assert.equal(sent.length, 1, `the mail goes out: ${firstName}`);
    return sent[0];
  };
  for (const name of ['נֹעָה', 'ליאור', 'צ׳רלי', 'רמ״ח', 'مُحَمَّد', 'Şükrü', 'İpek', 'Anne-Marie', "O'Neill", 'O’Neill', 'Mary Ann', 'Zoe\u0308']) {
    assert.ok((await greeted(name)).text.includes(`\n\nHi ${name},\n`), name);
  }
  const without = await greeted('');
  assert.ok(without.text.includes('\n\nHi,\n'));
  for (const name of ['Dana evil.com', 'http://x', 'a@b.example.test', 'Dana 2', 'Dana\nevil', 'Dana\n', 'a/b', 'a:b', unsafe, '-', "'"]) {
    const mail = await greeted(name);
    assert.deepEqual([mail.subject, mail.html, mail.text], [without.subject, without.html, without.text], `no trace of: ${name}`);
  }
}
async function main() {
  templateTests();
  await signupTests();
  await inviteTests();
  await outsiderLimitTests();
  await resetTests();
  await decisionTests();
  await adminTests();
  await welcomeTests();
  console.log(`mailFormatsPiece3.test.ts: PASS (${variants} localized mails; signup/invite isolation; reset parity; missing decision fields; admin failure isolation; welcome locale)`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
