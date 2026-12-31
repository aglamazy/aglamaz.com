import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createApiClient } from '../src/shared/api/client';
import { SUPPORTED_LOCALES } from '../src/shared/i18n/locales';
import { cleanFamilyText, resolveFamilyLink } from '../src/shared/welcome/familyText';
import {
  copyrightLine, loadWelcomeSite, sitePageUrl, WELCOME_CARDS, WELCOME_FEATURES, WELCOME_FOOT, WELCOME_LABELS, WELCOME_LOGIN, WELCOME_MENU, withName,
} from '../src/shared/welcome/welcomePage';

const SITE = 'https://family.example.test';
const clean = (html: string, locale = 'en') => cleanFamilyText(html, SITE, locale);
const textOf = (html: string) => clean(html).map((block) => block.parts.map((part) => part.text).join('')).join('|');
const linksOf = (html: string) => clean(html).flatMap((block) => block.parts.flatMap((part) => (part.href ? [part.href] : [])));

function textAndLinksStay() {
  assert.deepEqual(clean('<h2>Family is where life begins</h2>\n<p>Feel free to <a href="../contact" title="x">contact</a> us!</p><p>&nbsp;</p>'), [
    { heading: true, parts: [{ text: 'Family is where life begins' }] },
    { heading: false, parts: [{ text: 'Feel free to ' }, { text: 'contact', href: `${SITE}/en/contact` }, { text: ' us!' }] },
  ]);
  assert.deepEqual(clean('<h2 dir="rtl">משפחה&nbsp;💓</h2>', 'he'), [{ heading: true, parts: [{ text: 'משפחה 💓' }] }]);
  assert.equal(textOf('<p>Se&ccedil;kin &amp; g&uuml;zel &#8211; &#x1F333; &unknown; &lt;b&gt;</p>'), 'Seçkin & güzel – 🌳 &unknown; <b>');
  assert.deepEqual(clean('<p>to<a href="/x"> us </a>now</p>')[0].parts, [{ text: 'to' }, { text: ' ' }, { text: 'us', href: `${SITE}/x` }, { text: ' ' }, { text: 'now' }]);
  assert.equal(textOf('one<br>two<div>three</div>four'), 'one|two|three|four');
  assert.equal(textOf('<p>a <strong>b</strong> <em>c</em></p>'), 'a b c');
  assert.equal(textOf('3 < 5 and 7 > 2'), '3 < 5 and 7 > 2');
  for (const empty of ['', ' ', '<p></p>', '<p> &nbsp; </p><h2></h2>', '<!-- x -->', '<p><a href="https://a.example.test"></a></p>']) assert.deepEqual(clean(empty), [], empty);
}

function everythingElseGoes() {
  const hostile = '<p onclick="alert(1)">Hello <script>alert("x")</script><a href="javascript:alert(1)" onclick="x()">there</a> '
    + '<a href="https://ok.example.test/a?b=1&amp;c=2">ok</a><img src=x onerror=alert(1)></p><style>p{}</style><iframe src="https://evil.example.test">in</iframe>';
  assert.deepEqual(clean(hostile), [{
    heading: false,
    parts: [{ text: 'Hello there ' }, { text: 'ok', href: 'https://ok.example.test/a?b=1&c=2' }],
  }]);
  for (const [html, text] of [
    ['a<SCRIPT >alert(1)</script\n>b', 'ab'], ['a<script>never closed', 'a'], ['a<scr<script>x</script>ipt>b', 'axipt>b'],
    ['a<!-- <p>x</p> -->b', 'ab'], ['a<!-- open', 'a'], ['<p title=">">x</p>', 'x'], ["<p title='<script>'>x</p>", 'x'],
    ['a<svg><a href="https://x.example.test">s</a></svg>b', 'ab'], ['<p', ''], ['x<a href="https://a.example.test', 'x'],
    ['&#0;&#xD800;&#x110000;x\u0007', 'x'],
  ]) assert.equal(textOf(html), text, html);
  // Typed signs that look like a tag after decoding are text, never read a second time.
  assert.deepEqual(clean('&lt;script&gt;alert(1)&lt;/script&gt;'), [{ heading: false, parts: [{ text: '<script>alert(1)</script>' }] }]);
}

function onlySafeLinks() {
  const link = (href: string, locale = 'en') => resolveFamilyLink(href, SITE, locale);
  for (const [href, expected] of [
    ['https://a.example.test/x', 'https://a.example.test/x'], ['HTTP://a.example.test', 'HTTP://a.example.test'],
    ['mailto:a@example.test', 'mailto:a@example.test'], ['tel:+97250', 'tel:+97250'], ['//a.example.test/x', 'https://a.example.test/x'],
    ['../contact', `${SITE}/en/contact`], ['contact', `${SITE}/en/contact`], ['/blog/?a=1#b', `${SITE}/en/blog?a=1#b`],
    [`${SITE}/terms`, `${SITE}/en/terms`], ['../privacy#x', `${SITE}/en/privacy#x`], ['/he/contact', `${SITE}/he/contact`], ['/contact/us', `${SITE}/contact/us`],
    ['/blogs', `${SITE}/blogs`], ['/', `${SITE}/`], ['https://other.example.test/contact', 'https://other.example.test/contact'], [`${SITE}.evil.test/contact`, `${SITE}.evil.test/contact`], ['./he/blog?a=1#b', `${SITE}/he/blog?a=1#b`],
    ['../../../x', `${SITE}/x`], ['#top', `${SITE}/en#top`], ['  https://a.example.test ', 'https://a.example.test'],
  ]) assert.equal(link(href), expected, href);
  for (const locale of SUPPORTED_LOCALES) assert.equal(link('../contact', locale), `${SITE}/${locale}/contact`, 'in the language shown');
  for (const href of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'java\tscript:alert(1)', '\u0001javascript:alert(1)',
    'data:text/html,x', 'file:///etc/passwd', 'intent://x#Intent;end', 'content://x', 'vbscript:x', 'famcircle://login', 'blob:https://a.example.test/x',
    'https:', 'https://', 'https:/a', 'https:a.example.test', 'https://good.example.test@evil.example.test', 'https://a b.example.test', 'https://a.example.test\\@evil.example.test',
    '\\\\evil.example.test', 'https://a.example.test/\u202egnp.exe', 'mailto:', 'tel:', '', ' ',
  ]) assert.equal(link(href), null, JSON.stringify(href));
  assert.deepEqual(linksOf('<a href="java&#115;cript:alert(1)">x</a><a href="&#106;avascript&colon;alert(1)">y</a><a href=\'https://a.example.test\'>z</a><a href=https://b.example.test>w</a>'),
    [`${SITE}/&#106;avascript&colon;alert(1)`.replace('&#106;', 'j'), 'https://a.example.test', 'https://b.example.test']);
}

function longTextIsReadQuickly() {
  // Processor time, not the clock: the machine may be busy with other work.
  const started = process.cpuUsage();
  for (const piece of ['<', '<a ', '<p>x', '&amp;', '<!--', '<script>', '<a href="', ' ', "<a b='"]) clean(piece.repeat(20_000));
  const ms = process.cpuUsage(started).user / 1000;
  assert.ok(ms < 3000, `${Math.round(ms)} ms`);
}

function labelsAndTargets() {
  const buttons = [WELCOME_LOGIN, ...WELCOME_CARDS, ...WELCOME_FOOT, ...WELCOME_MENU];
  for (const { target } of buttons) assert.ok(['sitePage', 'login', 'top'].includes(target.kind));
  const used = new Set<string>([WELCOME_LOGIN.label, ...[...WELCOME_FOOT, ...WELCOME_MENU].map((b) => b.label), ...[...WELCOME_CARDS, ...WELCOME_FEATURES].flatMap((c) => [c.title, c.text])]);
  for (const key of used) assert.ok((WELCOME_LABELS as readonly string[]).includes(key), key);
  for (const locale of SUPPORTED_LOCALES) {
    const texts = JSON.parse(fs.readFileSync(path.join(__dirname, `../public/locales/${locale}/common.json`), 'utf8'));
    for (const key of WELCOME_LABELS) assert.ok(typeof texts[key] === 'string' && texts[key].trim(), `${locale}: ${key}`);
    assert.ok(withName(texts.welcomeToSite, 'Levi $& family').includes('Levi $& family') && !withName(texts.welcomeToSite, 'x').includes('{{'));
  }
  const [blog] = WELCOME_CARDS;
  assert.equal(blog.target.kind === 'sitePage' && sitePageUrl(SITE, blog.target, 'he'), `${SITE}/he/blog`);
  assert.equal(copyrightLine(2027, 'Levi', 'All rights reserved.'), '© 2027 Levi. All rights reserved.');
}

async function siteIsReadWithoutLogin() {
  const original = globalThis.fetch;
  const calls: Request[] = [];
  const api = createApiClient({ baseUrl: SITE, getAccessToken: () => null, getSiteId: () => null, refresh: async () => false, onAuthFailure: () => {} });
  try {
    globalThis.fetch = async (input, init) => { calls.push(new Request(input, init)); return Response.json({ id: 'x', ownerUid: 'secret', name: ' Levi ', aboutFamily: '<p>x</p>' }); };
    assert.deepEqual(await loadWelcomeSite(api, 'he'), { name: 'Levi', aboutFamily: '<p>x</p>' });
    assert.equal(calls[0].url, `${SITE}/api/site?locale=he`);
    assert.equal(calls[0].headers.get('authorization'), null);
    globalThis.fetch = async () => Response.json({ name: '' });
    await assert.rejects(loadWelcomeSite(api, 'he'));
  } finally {
    globalThis.fetch = original;
  }
}

async function main() {
  textAndLinksStay();
  everythingElseGoes();
  onlySafeLinks();
  longTextIsReadQuickly();
  labelsAndTargets();
  await siteIsReadWithoutLogin();
  console.log('sharedWelcome.test: ok');
}
main().catch((error) => { console.error(error); process.exit(1); });
