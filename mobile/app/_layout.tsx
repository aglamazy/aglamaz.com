import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { I18nManager } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { APP_LOCALE, applyLocaleDirection } from '@/mobile/rtl';

// Startup, before the first render: Hebrew lays out right to left.
applyLocaleDirection(I18nManager, APP_LOCALE);

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaProvider>
  );
}
