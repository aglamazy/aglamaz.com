import { ApiError, UNSUPPORTED_LANGUAGE } from '@/shared/api/client';

/** What the form says, in the reader's language, when the text's own language was refused; else null. */
export function refusedLanguageText(error: unknown, t: (key: string) => unknown): string | null {
  return error instanceof ApiError && error.code === UNSUPPORTED_LANGUAGE ? String(t('unsupportedLanguage')) : null;
}
