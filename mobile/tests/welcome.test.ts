// The welcome screen without a phone: React Native's parts are replaced by plain names, the screen
// itself (it has no hooks) is called, and its tree is read.
import assert from 'node:assert/strict';
import Module from 'node:module';
import type { WelcomeTarget } from '@/shared/welcome/welcomePage';
import type { WelcomeScreenProps } from '../src/WelcomeScreen';

const names = (list: string) => Object.fromEntries(list.split(' ').map((name) => [name, name]));
const STUBS: Record<string, unknown> = {
  'react-native': { ...names('View Text Pressable ScrollView ActivityIndicator Modal'), StyleSheet: { create: (styles: unknown) => styles } },
  'react-native-svg': { __esModule: true, default: 'Svg', ...names('Path Circle') },
};
const load = (Module as any)._load;
(Module as any)._load = (request: string, ...rest: unknown[]) => STUBS[request] ?? load(request, ...rest);

interface Node { type: string; props: Record<string, any>; children: Array<Node | string> }

function expand(element: any): Array<Node | string> {
  if (element === null || element === undefined || typeof element === 'boolean') return [];
  if (Array.isArray(element)) return element.flatMap(expand);
  if (typeof element !== 'object') return [String(element)];
  if (typeof element.type === 'function') return expand(element.type(element.props));
  if (element.type === 'Modal' && !element.props.visible) return [];
  if (typeof element.type === 'symbol') return expand(element.props.children);
  return [{ type: element.type, props: element.props, children: expand(element.props.children) }];
}
const all = (nodes: Array<Node | string>): Node[] => nodes.flatMap((n) => (typeof n === 'string' ? [] : [n, ...all(n.children)]));
const textOf = (node: Node | string): string => (typeof node === 'string' ? node : node.children.map(textOf).join(''));
const flat = (style: any): Record<string, any> => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});

async function main() {
  const { WelcomeScreen } = await import('../src/WelcomeScreen');
  const { labelsFor } = await import('../src/labels');
  const { RESTART_LINES } = await import('@/shared/i18n/appLocale');
  const { WELCOME_LABELS } = await import('@/shared/welcome/welcomePage');

  function show(rest: Partial<WelcomeScreenProps> = {}) {
    const seen = { targets: [] as WelcomeTarget[], links: [] as string[], retries: 0, opened: [] as boolean[], languages: [] as string[] };
    const tree = expand(WelcomeScreen({
      locale: 'he', siteUrl: 'https://family.example.test', site: null, failed: false, busy: false, error: null, year: 2027, choosing: false, mustReopen: false, insets: { top: 0, bottom: 0 },
      onRetry: () => { seen.retries += 1; }, onTarget: (t) => { seen.targets.push(t); }, onLink: (l) => { seen.links.push(l); },
      onChoosing: (open) => { seen.opened.push(open); }, onLanguage: (l) => { seen.languages.push(l); }, ...rest,
    }));
    const nodes = all(tree).filter((n) => n.type !== 'Modal');
    return { seen, nodes, buttons: nodes.filter((n) => n.type === 'Pressable'), texts: nodes.filter((n) => n.type === 'Text').map(textOf) };
  }
  const site = { name: 'Levi', aboutFamily: '<h2>Life begins here</h2><p>Write to <a href="../contact">us</a>!</p><p onclick="x()">Two: <a href="https://a.example.test">one</a> <a href="mailto:b@example.test">two</a> <a href="javascript:x">three</a></p>' };
  const always = WELCOME_LABELS.filter((key) => !['welcomeToSite', 'allRightsReserved', 'somethingWentWrong', 'reloadPage', 'changeLanguage'].includes(key));

  for (const locale of ['he', 'en', 'tr', 'ar'] as const) {
    const t = labelsFor(locale);
    // Before the site has answered, and with the network failing: logo and every label are there.
    for (const failed of [false, true]) {
      const { nodes, texts, buttons, seen } = show({ locale, failed });
      assert.equal(nodes.filter((n) => n.type === 'Svg' && n.props.viewBox === '0 0 100 100').length, 2, 'the tree, in the bar and in the hero');
      for (const key of always) assert.ok(texts.includes(t[key]), `${locale}: ${key}`);
      assert.ok(!texts.join().includes('{{'));
      assert.equal(texts.includes(t.somethingWentWrong) && texts.includes(t.reloadPage), failed, 'the retry line');
      const retry = buttons.find((b) => textOf(b).includes(t.reloadPage));
      assert.equal(!!retry, failed);
      retry?.props.onPress();
      assert.equal(seen.retries, failed ? 1 : 0);
    }
    const { texts } = show({ locale, site });
    assert.ok(texts.includes(t.welcomeToSite.replace('{{name}}', 'Levi')));
    assert.ok(texts.includes(`© 2027 Levi. ${t.allRightsReserved}`));
    assert.ok(texts.includes('Life begins here') && texts.includes('Write to us!') && texts.includes('Two: one two three'));
  }

  // Each button leads somewhere, and is 48 dp high or more by its style.
  const { buttons, seen, nodes } = show({ site });
  for (const button of buttons) {
    const count = () => seen.targets.length + seen.links.length + seen.opened.length;
    const before = count();
    button.props.onPress();
    assert.equal(count(), before + 1, `no dead button: ${textOf(button)}`);
    const style = flat(button.props.style);
    const inner = Math.max(style.height ?? 0, ...all(button.children).map((n) => flat(n.props.style).height ?? 0)) + 2 * (style.padding ?? 0);
    assert.ok(Math.max(style.minHeight ?? 0, inner) >= 48, `48 dp: ${textOf(button)}`);
    assert.ok(button.props.accessibilityRole);
  }
  assert.deepEqual(seen.links, ['https://family.example.test/he/contact', 'https://a.example.test', 'mailto:b@example.test'], 'the javascript: link is text only');
  assert.deepEqual(seen.targets.map((target) => (target.kind === 'sitePage' ? target.route : target.kind)),
    ['login', 'BLOG', 'CONTACT', 'TERMS', 'PRIVACY', 'top', 'login', 'login', 'BLOG']);
  // Words may grow: no text has a fixed height or a number of lines.
  for (const node of nodes.filter((n) => n.type === 'Text')) {
    assert.ok(flat(node.props.style).height === undefined && node.props.numberOfLines === undefined && node.props.allowFontScaling !== false);
  }
  assert.ok(show({ error: 'did not open' }).texts.includes('did not open'));
  // The language button, in the bar: named for a screen reader, and closed while a login runs.
  assert.deepEqual(seen.opened, [true]);
  assert.equal(buttons[0].props['aria-label'], labelsFor('he').changeLanguage);
  assert.ok(show({ busy: true }).buttons.slice(0, 2).every((button) => button.props.disabled === true));
  for (const locale of ['he', 'en', 'tr', 'ar'] as const) {
    const sheet = show({ locale, choosing: true });
    assert.ok(sheet.texts.includes(labelsFor(locale).changeLanguage));
    const list = sheet.buttons.filter((b) => 'aria-selected' in b.props && b.props.accessibilityRole === 'button');
    assert.deepEqual(list.map(textOf), ['English', 'עברית', 'Türkçe', 'العربية'], "the site's list, in its order");
    list.forEach((b) => { assert.ok(flat(b.props.style).minHeight >= 48); b.props.onPress(); });
    assert.deepEqual(sheet.seen.languages.sort(), ['ar', 'en', 'he', 'tr'].filter((l) => l !== locale));
    assert.deepEqual(sheet.seen.opened, [false], 'the present language only closes the list');
    assert.ok(show({ locale, mustReopen: true }).texts.includes(RESTART_LINES[locale].reopen));
    assert.ok(!show({ locale }).texts.includes(RESTART_LINES[locale].reopen));
  }
  console.log('welcome: labels and logo without a network, retry, no dead button, 48 dp, only safe links passed');
}
main().catch((error) => { console.error(error); process.exit(1); });
