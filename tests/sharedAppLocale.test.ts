import assert from 'node:assert/strict';
import { APP_FALLBACK_LOCALE, chooseAppLocale, isRtlLocale, RESTART_LINES, toSupportedLocale } from '../src/shared/i18n/appLocale';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from '../src/shared/i18n/locales';
import { LANGUAGES } from '../src/constants/languages';

// First start, no choice yet: the phone decides, if the site has its language.
for (const [phone, expected] of [
  ['en-US', 'en'], ['en', 'en'], ['ar-EG', 'ar'], ['tr', 'tr'], ['he-IL', 'he'], ['iw', 'he'], ['iw_IL', 'he'], ['IW-IL', 'he'],
  ['fr-FR', 'he'], ['ru', 'he'], ['eng', 'he'], ['', 'he'], [null, 'he'], [undefined, 'he'],
] as const) assert.equal(chooseAppLocale(null, phone), expected, `phone ${phone}`);

// The person's choice comes first; one that is not ours counts as none.
assert.equal(chooseAppLocale('tr', 'en-US'), 'tr');
assert.equal(chooseAppLocale('xx', 'ar'), 'ar');
assert.equal(chooseAppLocale('', 'xx'), 'he');
assert.equal(toSupportedLocale('constructor'), null);

assert.deepEqual(SUPPORTED_LOCALES.filter(isRtlLocale).sort(), ['ar', 'he'], 'right to left for Hebrew and Arabic only');
assert.ok(!isRtlLocale('iw') && !isRtlLocale(''));
assert.equal(APP_FALLBACK_LOCALE, 'he');
assert.equal(DEFAULT_LOCALE, 'en', 'the website keeps its own default');

// The site's language menu and its label files name the same languages.
assert.deepEqual(LANGUAGES.map((l) => l.code).sort(), [...SUPPORTED_LOCALES].sort());
for (const locale of SUPPORTED_LOCALES) assert.ok(RESTART_LINES[locale].restarting && RESTART_LINES[locale].reopen);
console.log('sharedAppLocale.test: ok');
