import { createApiClient } from '@/shared/api/client';
import { createMobileAuth, createTokenSession } from '@/shared/auth/session';
import { appConfig } from './config';
import { siteIdFrom } from './homeCalls';
import { secureTokenStore } from './secureTokenStore';

/** The Bearer API client against aglamaz.com, with refresh through the body token pair. */
export function createMobileApi(onAuthFailure: () => void) {
  const { apiBaseUrl } = appConfig();
  const auth = createMobileAuth({ baseUrl: apiBaseUrl });
  const session = createTokenSession(auth, secureTokenStore);
  const api = createApiClient({
    baseUrl: apiBaseUrl,
    getAccessToken: session.getAccessToken,
    refresh: session.refresh,
    // eslint-disable-next-line no-restricted-globals
    getSiteId: siteIdFrom(apiBaseUrl, fetch),
    onAuthFailure,
  });
  return { api, auth };
}
