import type { SupportedLocale } from '@/shared/i18n/locales';
import type { WelcomeLabel } from '@/shared/welcome/welcomePage';
import ar from '@/locales/ar/common.json';
import en from '@/locales/en/common.json';
import he from '@/locales/he/common.json';
import tr from '@/locales/tr/common.json';

// The site's own label files, inside the app: the page has its words without a network.
const FILES: Record<SupportedLocale, Record<WelcomeLabel, string>> = { ar, en, he, tr };

export function labelsFor(locale: SupportedLocale): Record<WelcomeLabel, string> {
  return FILES[locale];
}
