import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { reloadAppAsync } from 'expo';
import { getLocales } from 'expo-localization';
import { RESTART_LINES } from '@/shared/i18n/appLocale';
import type { SupportedLocale } from '@/shared/i18n/locales';
import { deviceStorage } from './deviceStorage';
import { direction } from './direction';
import { createLanguage, type LanguageState } from './language';
import { colors } from './theme';
import { TreeLogo } from './TreeLogo';

/** Long enough to read the line before the screen changes. */
const READ_MS = 1200;
/** Still running after this: the restart did not happen. */
const GIVE_UP_MS = 5000;

const language = createLanguage(deviceStorage, direction, () => getLocales()[0]?.languageTag);
// At startup, before the first render.
const started = language.start();

interface LanguageValue {
  locale: SupportedLocale;
  /** Throws when the choice could not be kept; the page then stays in its language. */
  choose: (locale: SupportedLocale) => void;
  /** The app has to be closed and opened by the person for the direction to be right. */
  mustReopen: boolean;
}

const LanguageContext = createContext<LanguageValue | null>(null);

export function useLanguage(): LanguageValue {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useLanguage outside LanguageProvider');
  return value;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LanguageState>(started);
  const { locale, step } = state;

  useEffect(() => {
    if (step !== 'restart') return undefined;
    const reopen = () => setState((now) => (now.step === 'restart' ? { ...now, step: 'reopen' } : now));
    const restart = setTimeout(() => { reloadAppAsync('language').catch(reopen); }, READ_MS);
    const giveUp = setTimeout(reopen, GIVE_UP_MS);
    return () => { clearTimeout(restart); clearTimeout(giveUp); };
  }, [step]);

  const choose = useCallback((next: SupportedLocale) => setState(language.choose(next)), []);
  const value = useMemo(() => ({ locale, choose, mustReopen: step === 'reopen' }), [locale, choose, step]);

  const restarting = step === 'restart';
  return (
    <LanguageContext.Provider value={value}>
      {/* The page stays where it is under the notice, so that the app comes back to the same place. */}
      <View style={styles.page} aria-hidden={restarting} importantForAccessibility={restarting ? 'no-hide-descendants' : 'auto'}>{children}</View>
      {restarting ? (
        <View style={styles.restarting}>
          <TreeLogo size={132} />
          <Text style={styles.line} accessibilityRole="alert">{RESTART_LINES[locale].restarting}</Text>
        </View>
      ) : null}
    </LanguageContext.Provider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  // Over the whole screen: nothing under it can be pressed while the app is about to start again.
  restarting: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colors.sage700 },
  line: { fontSize: 19, lineHeight: 27, fontWeight: '600', textAlign: 'center', color: colors.white },
});
