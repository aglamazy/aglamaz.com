// The app's language and layout direction. React Native lays out right to left or left to right from
// its start on, so a change of direction needs the app to start again; it does so by itself, once.
import { chooseAppLocale, isRtlLocale, toSupportedLocale } from '@/shared/i18n/appLocale';
import type { SupportedLocale } from '@/shared/i18n/locales';

/** React Native's I18nManager: isRTL is what the running app is laid out with. */
export interface DirectionManager {
  isRTL: boolean;
  allowRTL(allow: boolean): void;
  forceRTL(force: boolean): void;
}

/** Small values kept on the phone, written before set returns. */
export interface DeviceStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** Keys of their own, apart from the login's famcircle.tokenPair. */
const CHOICE_KEY = 'famcircle.locale';
const RESTART_KEY = 'famcircle.localeRestart';

/** ready: the page can be used. restart: start the app again now. reopen: only the person can. */
export type LanguageStep = 'ready' | 'restart' | 'reopen';

export interface LanguageState {
  locale: SupportedLocale;
  step: LanguageStep;
}

export function createLanguage(storage: DeviceStorage, direction: DirectionManager, phoneTag: () => string | null | undefined) {
  /** Sets the direction for the next start and says whether this one is already right. */
  function settle(locale: SupportedLocale): LanguageStep {
    const rtl = isRtlLocale(locale);
    direction.allowRTL(rtl);
    direction.forceRTL(rtl);
    if (direction.isRTL === rtl) {
      if (storage.get(RESTART_KEY)) storage.set(RESTART_KEY, '');
      return 'ready';
    }
    // One restart for a language, never a second: if it did not help, another would not either.
    if (storage.get(RESTART_KEY) === locale) return 'reopen';
    storage.set(RESTART_KEY, locale);
    return 'restart';
  }

  return {
    /** At the start of the app, before the first page. It never throws: the app must open. */
    start(): LanguageState {
      let saved: string | null = null;
      try {
        saved = storage.get(CHOICE_KEY);
      } catch {
        // An unreadable choice counts as none.
      }
      const locale = chooseAppLocale(saved, phoneTag());
      try {
        return { locale, step: settle(locale) };
      } catch {
        // Without the note of a restart there could be one after the other.
        return { locale, step: direction.isRTL === isRtlLocale(locale) ? 'ready' : 'reopen' };
      }
    },

    /** The person's choice. It is kept first; if that fails it throws and nothing has changed. */
    choose(locale: SupportedLocale): LanguageState {
      storage.set(CHOICE_KEY, locale);
      if (toSupportedLocale(storage.get(CHOICE_KEY)) !== locale) throw new Error('The language was not kept');
      return { locale, step: settle(locale) };
    },
  };
}
