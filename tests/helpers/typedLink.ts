import assert from 'node:assert/strict';

/** What a stranger may type where the site asks for words: a tag and a link of their own. */
export const TYPED = '<b>x</b><a href="https://other.example.test/">y</a>';
const ELSEWHERE = 'other.example.test';

const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/gi, "'").replace(/&amp;/g, '&');

/** Neither the tag nor the link, whole or in part, however the value is quoted. */
export function noTrace(value: unknown, where = 'here') {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  assert.ok(!text.includes(ELSEWHERE) && !/<\/?b>|&lt;b|<a href/.test(text.replace(/<a href="https:\/\/(?!other\.)/g, '')), `no typed words ${where}`);
}

/** No tag and no link of it in the HTML. */
export function noTagOrLink(html: string) {
  for (const [tag] of html.matchAll(/<[^>]*>/g)) {
    assert.ok(!/^<\/?b>$/i.test(tag), 'typed markup never becomes a tag');
    assert.ok(!/(href|src|action|background)\s*=\s*["']?[^"'\s>]*other\.example\.test/i.test(tag), 'a typed link never becomes a link');
  }
}

/** The library breaks an address in a stranger's words, so that no mail app makes a link of it either. */
export const BROKEN = '<b>x</b><a href="https[:]//other[.]example[.]test/">y</a>';

/** In the HTML the words are visible as text and nothing more; the text part holds them the same way. */
export function staysText(mail: { html: string; text: string }, words: typeof TYPED | typeof BROKEN = TYPED) {
  noTagOrLink(mail.html);
  assert.ok(plain(mail.html).includes(words), 'the typed words are visible as text');
  assert.ok(mail.text.includes(words), 'the text part holds them');
  if (words === BROKEN) assert.ok(!(mail.html + mail.text).includes(ELSEWHERE), 'the address stands nowhere whole');
}
