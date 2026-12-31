// Public build-time config (eas.json build.preview.env). Expo inlines each
// process.env.EXPO_PUBLIC_* reference at bundle time, so each is read by its literal name.
export interface AppConfig {
  apiBaseUrl: string;
  /** The family site itself, for pages that open in the browser. In the preview the API is another address. */
  siteUrl: string;
  googleWebClientId: string;
  firebase: { apiKey: string; authDomain: string; projectId: string; appId: string };
}

export type PublicEnv = Partial<Record<
  | 'EXPO_PUBLIC_API_BASE_URL'
  | 'EXPO_PUBLIC_SITE_URL'
  | 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID'
  | 'EXPO_PUBLIC_FIREBASE_API_KEY'
  | 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'
  | 'EXPO_PUBLIC_FIREBASE_PROJECT_ID'
  | 'EXPO_PUBLIC_FIREBASE_APP_ID',
  string | undefined
>>;

/** Fails with the missing names; never substitutes a default. */
export function readConfig(env: PublicEnv): AppConfig {
  const required = [
    'EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_SITE_URL', 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', 'EXPO_PUBLIC_FIREBASE_API_KEY',
    'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID', 'EXPO_PUBLIC_FIREBASE_APP_ID',
  ] as const;
  const missing = required.filter((name) => !env[name]);
  if (missing.length) throw new Error(`FamCircle config missing: ${missing.join(', ')} (set in eas.json build env)`);
  return {
    apiBaseUrl: env.EXPO_PUBLIC_API_BASE_URL!,
    siteUrl: env.EXPO_PUBLIC_SITE_URL!,
    googleWebClientId: env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID!,
    firebase: {
      apiKey: env.EXPO_PUBLIC_FIREBASE_API_KEY!,
      authDomain: env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN!,
      projectId: env.EXPO_PUBLIC_FIREBASE_PROJECT_ID!,
      appId: env.EXPO_PUBLIC_FIREBASE_APP_ID!,
    },
  };
}

export function appConfig(): AppConfig {
  return readConfig({
    EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
    EXPO_PUBLIC_SITE_URL: process.env.EXPO_PUBLIC_SITE_URL,
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    EXPO_PUBLIC_FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    EXPO_PUBLIC_FIREBASE_APP_ID: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  });
}
