import { AppRoute, getPath, routePaths } from '@/shared/routes';

/**
 * A family's own text is HTML that the site's admin wrote. Screens without a browser draw it from
 * plain data: this function keeps the text and the links and drops everything else. It never
 * returns markup, so nothing in the text can run.
 */

export interface FamilyTextPart {
  text: string;
  /** Only an http, https, mailto or tel address, already resolved. */
  href?: string;
}

export interface FamilyTextBlock {
  heading: boolean;
  parts: FamilyTextPart[];
}

/** Elements whose content is no text for a reader. */
const SILENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'textarea', 'title', 'head', 'svg', 'math', 'select']);
/** Elements that end a line; the others stand inside one. */
const BREAKS = new Set(['p', 'div', 'br', 'hr', 'ul', 'ol', 'li', 'table', 'tr', 'section', 'article', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const HEADINGS = /^h[1-6]$/;

/** The named characters of HTML 4 from U+00A0 to U+00FF, in their order; the site's editor writes them. */
const LATIN_NAMES = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot '
  + 'cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute '
  + 'Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml '
  + 'aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute '
  + 'ucirc uuml yacute thorn yuml').split(' ');
const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  hellip: '…', bull: '•', euro: '€', trade: '™', hearts: '♥', zwnj: '\u200c', zwj: '\u200d', lrm: '\u200e', rlm: '\u200f',
  ...Object.fromEntries(LATIN_NAMES.map((name, i) => [name, String.fromCharCode(0xa0 + i)])),
};

function decode(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z][a-z0-9]{1,31}));/gi, (all, hex?: string, decimal?: string, name?: string) => {
    if (name) return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : all;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
    return valid ? String.fromCodePoint(code) : '';
  });
}

/** The site's pages that stand once per language, and the paths without a language that lead to them. */
const PAGES_BY_LANGUAGE = new Map<string, AppRoute>(
  [AppRoute.BLOG, AppRoute.CONTACT, AppRoute.TERMS, AppRoute.PRIVACY].map((route) => [routePaths[route].replace('/{locale}', ''), route]),
);

/**
 * A link to one of the site's own pages that names no language opens in the language shown; by
 * itself the site would take the browser's. Every other address stays as it is.
 */
function inShownLanguage(address: string, siteOrigin: string, locale: string): string {
  if (!address.startsWith(`${siteOrigin}/`)) return address;
  const [, path, rest] = /^([^?#]*)(.*)$/.exec(address.slice(siteOrigin.length))!;
  const route = PAGES_BY_LANGUAGE.get(path.replace(/\/$/, ''));
  return route ? `${siteOrigin}${getPath(route, { locale })}${rest}` : address;
}

/**
 * The full address of a link, or null when it may not be opened. Written without URL, which is
 * incomplete in React Native: a check that behaves differently on the phone would be none.
 */
export function resolveFamilyLink(href: string, siteOrigin: string, locale: string): string | null {
  // As a browser does: spaces and control signs around the address and line breaks in it do not count.
  const address = href.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '').replace(/[\t\r\n]/g, '');
  if (!address || /[\u0000-\u0020\u007f-\u00a0\\<>"\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(address)) return null;

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(address)?.[1].toLowerCase();
  if (scheme === 'mailto' || scheme === 'tel') return address.length > scheme.length + 1 ? address : null;
  if (scheme && scheme !== 'http' && scheme !== 'https') return null;
  if (scheme || address.startsWith('//')) {
    const full = scheme ? address : `https:${address}`;
    // A name before "@" would make one site look like another.
    return /^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(full) ? inShownLanguage(full, siteOrigin, locale) : null;
  }

  // Relative to the page of the locale, https://site/<locale>, whose folder is the root.
  if (address.startsWith('#') || address.startsWith('?')) return `${siteOrigin}/${locale}${address}`;
  const [, path, rest] = /^([^?#]*)(.*)$/.exec(address)!;
  const folders: string[] = [];
  for (const step of path.split('/')) {
    if (step === '..') folders.pop();
    else if (step && step !== '.') folders.push(step);
  }
  return inShownLanguage(`${siteOrigin}/${folders.join('/')}${rest}`, siteOrigin, locale);
}

interface Tag {
  name: string;
  closing: boolean;
  href?: string;
  end: number;
}

/** Reads the tag that starts at `<`; null when it is only a sign in the text. */
function readTag(html: string, start: number): Tag | null {
  const opening = /^<(\/?)([a-z][a-z0-9:-]*)/i.exec(html.slice(start, start + 64));
  if (!opening) return null;
  let at = start + opening[0].length;
  let href: string | undefined;
  // Attribute by attribute, because a value may hold ">".
  const attribute = /[\s/]*([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
  while (at < html.length && html[at] !== '>') {
    attribute.lastIndex = at;
    const found = attribute.exec(html);
    if (!found) at += 1;
    else {
      if (href === undefined && found[1].toLowerCase() === 'href') href = found[2] ?? found[3] ?? found[4];
      at = attribute.lastIndex;
    }
  }
  return { name: opening[2].toLowerCase(), closing: opening[1] === '/', href, end: at + 1 };
}

export function cleanFamilyText(html: string, siteOrigin: string, locale: string): FamilyTextBlock[] {
  const blocks: FamilyTextBlock[] = [];
  // The pieces of one block, tidied once at its end: joining them one by one would take
  // minutes on a long text.
  let pieces: Array<{ texts: string[]; href?: string }> = [];
  let isHeading = false;
  let href: string | undefined;

  const add = (raw: string) => {
    if (!raw) return;
    const last = pieces[pieces.length - 1];
    if (last && last.href === href) last.texts.push(decode(raw));
    else pieces.push({ texts: [decode(raw)], href });
  };
  const finish = (nextIsHeading: boolean) => {
    const parts = pieces.flatMap(({ texts, href: address }): FamilyTextPart[] => {
      const text = texts.join('').replace(/[\s\u00a0]+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
      if (!address || !text.trim()) return [{ text }];
      // A space at the edge of a link belongs to the sentence: it is not underlined.
      const [, before, link, after] = /^( ?)(.*?)( ?)$/.exec(text)!;
      return [{ text: before }, { text: link, href: address }, { text: after }];
    }).filter((part) => part.text);
    if (parts.length) {
      parts[0].text = parts[0].text.trimStart();
      parts[parts.length - 1].text = parts[parts.length - 1].text.trimEnd();
    }
    if (parts.some((part) => part.text.trim())) blocks.push({ heading: isHeading, parts: parts.filter((part) => part.text) });
    pieces = [];
    isHeading = nextIsHeading;
  };

  let at = 0;
  while (at < html.length) {
    const next = html.indexOf('<', at);
    if (next === -1) {
      add(html.slice(at));
      break;
    }
    add(html.slice(at, next));
    if (html.startsWith('<!--', next)) {
      const end = html.indexOf('-->', next + 4);
      at = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html[next + 1] === '!' || html[next + 1] === '?') {
      const end = html.indexOf('>', next);
      at = end === -1 ? html.length : end + 1;
      continue;
    }
    const tag = readTag(html, next);
    if (!tag) {
      add('<');
      at = next + 1;
      continue;
    }
    at = tag.end;
    if (SILENT.has(tag.name)) {
      if (!tag.closing && tag.name !== 'embed') {
        const close = new RegExp(`</${tag.name}(?=[\\s/>])`, 'i').exec(html.slice(at));
        at = close ? readTag(html, at + close.index)!.end : html.length;
      }
    } else if (tag.name === 'a') {
      href = tag.closing || tag.href === undefined ? undefined : resolveFamilyLink(decode(tag.href), siteOrigin, locale) ?? undefined;
    } else if (BREAKS.has(tag.name)) {
      finish(!tag.closing && HEADINGS.test(tag.name));
    }
  }
  finish(false);
  return blocks;
}
