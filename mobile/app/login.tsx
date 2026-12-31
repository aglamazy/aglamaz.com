import { useRef, useState, type ComponentRef } from 'react';
import { Linking, type ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isSupportedLocale } from '@/shared/i18n/locales';
import { sitePageUrl, type WelcomeTarget } from '@/shared/welcome/welcomePage';
import { appConfig } from '@/mobile/config';
import { signInWithGoogle } from '@/mobile/googleLogin';
import { labelsFor } from '@/mobile/labels';
import { APP_LOCALE } from '@/mobile/rtl';
import { useWelcomeSite } from '@/mobile/useWelcomeSite';
import { WelcomeScreen } from '@/mobile/WelcomeScreen';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // The page takes its language as a value; the button that sets it is famcircle#225.
  const { locale: asked } = useLocalSearchParams<{ locale?: string }>();
  const locale = typeof asked === 'string' && isSupportedLocale(asked) ? asked : APP_LOCALE;
  const { siteUrl } = appConfig();
  const { site, failed, retry } = useWelcomeSite(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
        busy={busy} error={error} year={new Date().getFullYear()} insets={insets} scrollRef={scroll}
      />
    </>
  );
}
