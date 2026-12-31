import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLanguage, type DeviceStorage, type DirectionManager } from '../src/language';

/** A phone: what is stored and forced survives a start; isRTL is fixed from one start to the next. */
function phone(tag: string | null, { directionWorks = true } = {}) {
  const kept = new Map<string, string>();
  let forced = false;
  let refuse = false;
  let direction: DirectionManager;
  const storage: DeviceStorage = {
    get: (key) => { if (refuse) throw new Error('keystore'); return kept.get(key) ?? null; },
    set: (key, value) => { if (refuse) throw new Error('keystore'); kept.set(key, value); },
  };
  const open = () => {
    direction = { isRTL: directionWorks && forced, allowRTL: () => {}, forceRTL: (value) => { forced = value; } };
    const language = createLanguage(storage, direction, () => tag);
    return { language, first: language.start(), isRTL: direction.isRTL };
  };
  return { open, kept, refuse: (value: boolean) => { refuse = value; } };
}

// First start on a Hebrew phone: right to left is not set yet, so one restart, then ready.
{
  const p = phone('iw-IL');
  assert.deepEqual(p.open().first, { locale: 'he', step: 'restart' });
  const second = p.open();
  assert.deepEqual([second.first, second.isRTL], [{ locale: 'he', step: 'ready' }, true]);
  assert.deepEqual(p.open().first, { locale: 'he', step: 'ready' });
}
// First start on an English phone, and on one whose language the site does not have.
assert.deepEqual(phone('en-US').open().first, { locale: 'en', step: 'ready' });
assert.deepEqual(phone('fr-FR').open().first, { locale: 'he', step: 'restart' });
assert.deepEqual(phone(null).open().first.locale, 'he');

// The choice survives a restart; a change of direction asks for one, a change without does not.
{
  const p = phone('en-US');
  const { language } = p.open();
  assert.deepEqual(language.choose('tr'), { locale: 'tr', step: 'ready' });
  assert.deepEqual(p.open().first, { locale: 'tr', step: 'ready' }, 'read back from storage, not from the phone');
  assert.deepEqual(p.open().language.choose('ar'), { locale: 'ar', step: 'restart' });
  const arabic = p.open();
  assert.deepEqual([arabic.first, arabic.isRTL], [{ locale: 'ar', step: 'ready' }, true]);
  assert.deepEqual(arabic.language.choose('he'), { locale: 'he', step: 'ready' }, 'both right to left');
  assert.deepEqual(p.open().language.choose('en'), { locale: 'en', step: 'restart' });
  assert.deepEqual(p.open().first, { locale: 'en', step: 'ready' });
  assert.deepEqual(p.open().language.choose('he'), { locale: 'he', step: 'restart' }, 'a later change restarts again');
}
// Changed back before the restart: nothing to do.
{
  const { language } = phone('en').open();
  assert.equal(language.choose('he').step, 'restart');
  assert.equal(language.choose('en').step, 'ready');
}
// The restart does not help: said once, never a loop.
{
  const p = phone('ar', { directionWorks: false });
  assert.equal(p.open().first.step, 'restart');
  for (let i = 0; i < 5; i += 1) assert.deepEqual(p.open().first, { locale: 'ar', step: 'reopen' });
}
// The store refuses: the app opens and does not restart; a choice that is not kept is an error, and changes nothing.
{
  const p = phone('he');
  p.refuse(true);
  for (let i = 0; i < 3; i += 1) assert.deepEqual(p.open().first.step, i === 0 ? 'reopen' : 'ready');
  const q = phone('en');
  const { language } = q.open();
  q.refuse(true);
  assert.throws(() => language.choose('he'));
  q.refuse(false);
  assert.deepEqual(q.open().first, { locale: 'en', step: 'ready' });
}
// Its own keys: the login's token is not touched.
{
  const p = phone('en');
  p.open().language.choose('ar');
  assert.ok([...p.kept.keys()].every((key) => key.startsWith('famcircle.locale')));
}
// Settled at startup, before the first render, and around every page.
const provider = readFileSync(join(__dirname, '../src/LanguageProvider.tsx'), 'utf8');
assert.ok(provider.indexOf('language.start()') > 0 && provider.indexOf('language.start()') < provider.indexOf('export function LanguageProvider'));
assert.match(readFileSync(join(__dirname, '../app/_layout.tsx'), 'utf8'), /<LanguageProvider>\s*<Stack/);
console.log('language: phone, choice and fallback; one restart for a new direction, never a loop; the choice is kept passed');
