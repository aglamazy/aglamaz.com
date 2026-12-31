import { isSupportedLocale, type SupportedLocale } from './locales';

/** The app's own language when neither the person nor the phone names one of ours. Not the website's DEFAULT_LOCALE. */
export const APP_FALLBACK_LOCALE: SupportedLocale = 'he';

const RTL_LOCALES: ReadonlySet<string> = new Set<SupportedLocale>(['he', 'ar']);

export function isRtlLocale(locale: string): boolean {
  return RTL_LOCALES.has(locale);
}

/** "en-US", "iw_IL" or "AR" as one of our languages, or null. Older Android calls Hebrew "iw". */
export function toSupportedLocale(tag: string | null | undefined): SupportedLocale | null {
  const language = tag?.trim().split(/[-_]/)[0].toLowerCase();
  const known = language === 'iw' ? 'he' : language;
  return known && isSupportedLocale(known) ? known : null;
}

/** The person's own choice, else the phone's language if the site has it, else Hebrew. */
export function chooseAppLocale(saved: string | null | undefined, phone: string | null | undefined): SupportedLocale {
  return toSupportedLocale(saved) ?? toSupportedLocale(phone) ?? APP_FALLBACK_LOCALE;
}

/**
 * A change between right to left and left to right shows only after the app has started again. These
 * two lines are said then, in the chosen language; the website has no such moment and no such label.
 */
export const RESTART_LINES: Record<SupportedLocale, { restarting: string; reopen: string }> = {
  en: { restarting: 'The app is opening again in English.', reopen: 'To finish changing the language, close the app and open it again.' },
  he: { restarting: 'האפליקציה נפתחת מחדש בעברית.', reopen: 'כדי לסיים את החלפת השפה, צריך לסגור את האפליקציה ולפתוח אותה שוב.' },
  tr: { restarting: 'Uygulama Türkçe olarak yeniden açılıyor.', reopen: 'Dil değişikliğini tamamlamak için uygulamayı kapatıp yeniden aç.' },
  ar: { restarting: 'يُعاد فتح التطبيق بالعربية.', reopen: 'لإكمال تغيير اللغة، أغلق التطبيق وافتحه مرة أخرى.' },
};
