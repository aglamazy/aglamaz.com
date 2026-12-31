import { useCallback, useEffect, useState } from 'react';
import { createApiClient } from '@/shared/api/client';
import type { SupportedLocale } from '@/shared/i18n/locales';
import { loadWelcomeSite, type WelcomeSite } from '@/shared/welcome/welcomePage';
import { appConfig } from './config';

export interface WelcomeSiteState {
  site: WelcomeSite | null;
  failed: boolean;
}

/** Name and family text, read without a login. The page stands before and without them. */
export function useWelcomeSite(locale: SupportedLocale): WelcomeSiteState & { retry: () => void } {
  const [state, setState] = useState<WelcomeSiteState>({ site: null, failed: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ site: null, failed: false });
    const api = createApiClient({
      baseUrl: appConfig().apiBaseUrl,
      getAccessToken: () => null,
      getSiteId: () => null,
      refresh: async () => false,
      onAuthFailure: () => {},
    });
    loadWelcomeSite(api, locale).then(
      (site) => { if (current) setState({ site, failed: false }); },
      () => { if (current) setState({ site: null, failed: true }); },
    );
    return () => { current = false; };
  }, [locale, attempt]);

  return { ...state, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}
