import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_LOCALE, applyLocaleDirection, type DirectionManager } from '../src/rtl';

function manager(isRTL: boolean) {
  const calls: string[] = [];
  const m: DirectionManager = {
    isRTL,
    allowRTL: (v) => calls.push(`allowRTL(${v})`),
    forceRTL: (v) => calls.push(`forceRTL(${v})`),
  };
  return { m, calls };
}

// he forces RTL; a fresh LTR start reports a change (takes effect on next start).
{
  const { m, calls } = manager(false);
  assert.equal(applyLocaleDirection(m, 'he'), true);
  assert.deepEqual(calls, ['allowRTL(true)', 'forceRTL(true)']);
}
// already RTL: no change.
assert.equal(applyLocaleDirection(manager(true).m, 'he'), false);
// en stays LTR.
{
  const { m, calls } = manager(false);
  assert.equal(applyLocaleDirection(m, 'en'), false);
  assert.deepEqual(calls, ['allowRTL(false)', 'forceRTL(false)']);
}
// The app locale is he, and the root layout applies it at startup (module level, not in an effect).
assert.equal(APP_LOCALE, 'he');
const layout = readFileSync(join(__dirname, '..', 'app', '_layout.tsx'), 'utf8');
const call = layout.indexOf('applyLocaleDirection(I18nManager, APP_LOCALE);');
assert.ok(call > 0, '_layout.tsx calls applyLocaleDirection(I18nManager, APP_LOCALE)');
assert.ok(call < layout.indexOf('export default function RootLayout'), 'called at startup, before the component');
console.log('rtl: he forces RTL at startup, en stays LTR passed');
