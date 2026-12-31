import { useRef, useState, type ComponentRef } from 'react';
import { Linking, type ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SupportedLocale } from '@/shared/i18n/locales';
import { sitePageUrl, type WelcomeTarget } from '@/shared/welcome/welcomePage';
import { appConfig } from '@/mobile/config';
import { signInWithGoogle } from '@/mobile/googleLogin';
import { labelsFor } from '@/mobile/labels';
import { useLanguage } from '@/mobile/LanguageProvider';
import { useWelcomeSite } from '@/mobile/useWelcomeSite';
import { WelcomeScreen } from '@/mobile/WelcomeScreen';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { locale, choose, mustReopen } = useLanguage();
  const { siteUrl } = appConfig();
  const { site, failed, retry } = useWelcomeSite(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const login = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    // The error stands under the login button, which the menu may have been pressed far from.
    scroll.current?.scrollTo({ y: 0, animated: true });
    try {
      if (await signInWithGoogle()) router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const open = async (address: string) => {
    setError(null);
    try {
      await Linking.openURL(address);
    } catch {
      setError(labelsFor(locale).somethingWentWrong);
      scroll.current?.scrollTo({ y: 0, animated: true });
    }
  };

  const onLanguage = (next: SupportedLocale) => {
    setChoosing(false);
    setError(null);
    try {
      choose(next);
    } catch {
      setError(labelsFor(locale).somethingWentWrong);
      scroll.current?.scrollTo({ y: 0, animated: true });
    }
  };

  const onTarget = (target: WelcomeTarget) => {
    if (target.kind === 'login') login();
    else if (target.kind === 'top') scroll.current?.scrollTo({ y: 0, animated: true });
    else open(sitePageUrl(siteUrl, target, locale));
  };

  return (
    <>
      <StatusBar style="light" />
      <WelcomeScreen
        locale={locale} siteUrl={siteUrl} site={site} failed={failed} onRetry={retry} onTarget={onTarget} onLink={open}
        choosing={choosing} onChoosing={setChoosing} onLanguage={onLanguage} mustReopen={mustReopen}
        busy={busy} error={error} year={new Date().getFullYear()} insets={insets} scrollRef={scroll}
      />
    </>
  );
}
