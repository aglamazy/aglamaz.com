import { toSupportedLocale } from '@/shared/i18n/appLocale';
import { UNSUPPORTED_LANGUAGE } from '@/shared/api/client';
import type { SupportedLocale } from '@/shared/i18n/locales';

/** Texts are stored per language, and only in the site's own languages. */
export class UnsupportedLocaleError extends Error {
  constructor() {
    super('Unsupported language');
    this.name = 'UnsupportedLocaleError';
  }
}

/** The key under which a text is stored: "he-IL" is "he"; anything but the site's languages is refused. */
export function storedLocale(locale: string | null | undefined): SupportedLocale {
  const supported = typeof locale === 'string' ? toSupportedLocale(locale) : null;
  if (!supported) throw new UnsupportedLocaleError();
  return supported;
}

/** The answer to a text sent in another language. Nothing is written, so the form still holds the text. */
export function unsupportedLocaleResponse(error: unknown): Response | null {
  return error instanceof UnsupportedLocaleError ? Response.json({ error: error.message, code: UNSUPPORTED_LANGUAGE }, { status: 400 }) : null;
}
