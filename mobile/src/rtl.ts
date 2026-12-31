import type { SupportedLocale } from '@/shared/i18n/locales';

/** The POC ships Hebrew (spine S8: locale he). */
export const APP_LOCALE: SupportedLocale = 'he';
const RTL_LOCALES: ReadonlySet<string> = new Set(['he', 'ar']);

export function isRtl(locale: string): boolean {
  return RTL_LOCALES.has(locale);
}

export interface DirectionManager {
  isRTL: boolean;
  allowRTL(allow: boolean): void;
  forceRTL(force: boolean): void;
}

/**
 * Sets layout direction for the locale at startup. Returns true when the direction changed,
 * which on React Native takes effect after the next app start.
 */
export function applyLocaleDirection(manager: DirectionManager, locale: string): boolean {
  const rtl = isRtl(locale);
  manager.allowRTL(rtl);
  manager.forceRTL(rtl);
  return manager.isRTL !== rtl;
}
