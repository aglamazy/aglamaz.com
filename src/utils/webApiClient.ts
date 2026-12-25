import { landingPage } from '@/app/settings';
import { createApiClient } from '@/shared/api/client';
import { useSiteStore } from '@/store/SiteStore';

let refreshPromise: Promise<Response> | null = null;

function refreshOnce(): Promise<Response> {
  return (refreshPromise ??= fetch('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
  }).finally(() => {
    refreshPromise = null;
  }));
}

export async function refreshWebSession(): Promise<boolean> {
  return (await refreshOnce()).ok;
}

/** Browser-only adapter around the platform-neutral shared API client. */
export const webApiClient = createApiClient({
  baseUrl: '',
  getAccessToken: () => null, // the existing web session is cookie-authenticated
  refresh: refreshWebSession,
  getSiteId: () => useSiteStore.getState().siteInfo?.id ?? null,
  onAuthFailure: () => {
    if (location.pathname !== landingPage) location.assign(landingPage);
  },
});
