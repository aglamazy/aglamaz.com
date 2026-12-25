import { ApiRoute } from './urls';
import { refreshWebSession, webApiClient } from './webApiClient';

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  pathParams?: Record<string, string | undefined>;
  queryParams?: Record<string, string | undefined>;
}

const AUTH_RE = /^\/api\/auth\/(refresh|login|logout)(?:$|\?)/;

/** Web adapter for the shared, platform-neutral API client. */
export async function apiFetch<T = unknown>(route: ApiRoute, options: ApiFetchOptions = {}): Promise<T> {
  return webApiClient.request<T>(route, options);
}

// Same as apiFetch, but accepts an explicit URL and never redirects on 401.
export async function apiFetchSilent<T = unknown>(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<T> {
  const url = typeof input === 'string' ? input : input.toString();
  const request = () => fetch(input, { ...init, credentials: 'include' });
  let response = await request();
  if (response.status === 401 && !AUTH_RE.test(url) && await refreshWebSession()) {
    response = await request();
  }
  if (response.status === 401) throw new Error('Unauthorized (apiFetchSilent)');
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.includes('application/json')
    ? response.json() as Promise<T>
    : await response.text() as T;
}
