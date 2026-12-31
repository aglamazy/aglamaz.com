import { ApiRoute, apiRoutePaths, getApiPath } from '@/shared/routes';

export interface ApiClientOptions {
  baseUrl: string;
  getAccessToken: () => string | null | Promise<string | null>;
  refresh: () => Promise<boolean>;
  getSiteId: () => string | null | Promise<string | null>;
  onAuthFailure: () => void | Promise<void>;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  pathParams?: Record<string, string | undefined>;
  queryParams?: Record<string, string | undefined>;
}

/** A refusal of the server; code is the server's own word for it, where it gives one. */
export class ApiError extends Error {
  constructor(readonly status: number, statusText: string, readonly code?: string) {
    super(`HTTP ${status} ${statusText}`);
    this.name = 'ApiError';
  }
}

/** The answer to a text in a language the site does not have. */
export const UNSUPPORTED_LANGUAGE = 'unsupported_language';

const AUTH_RE = /^\/api\/auth\/(refresh|login|logout)(?:$|\?)/;

function joinUrl(baseUrl: string, path: string): string {
  return baseUrl ? new URL(path, baseUrl).toString() : path;
}

async function responseBody<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.includes('application/json')
    ? response.json() as Promise<T>
    : await response.text() as T;
}

/** Platform-neutral authenticated API client. */
export function createApiClient(options: ApiClientOptions) {
  async function request<T = unknown>(route: ApiRoute, requestOptions: ApiRequestOptions = {}): Promise<T> {
    const { pathParams, queryParams, body, headers, ...init } = requestOptions;
    const template = apiRoutePaths[route];
    if (!template) throw new Error(`[api] Unknown route: ${route}`);

    const siteId = template.includes('{siteId}') ? await options.getSiteId() : '';
    if (template.includes('{siteId}') && !siteId) {
      throw new Error(`[api] Cannot call ${route}: siteId is not available`);
    }
    const path = getApiPath(route, siteId ?? '', pathParams, queryParams);
    const makeRequest = async (): Promise<Response> => {
      const token = await options.getAccessToken();
      const requestHeaders = new Headers(headers);
      if (token) requestHeaders.set('Authorization', `Bearer ${token}`);
      if (body !== undefined && typeof body !== 'string' && !requestHeaders.has('Content-Type')) {
        requestHeaders.set('Content-Type', 'application/json');
      }
      const payload: string | undefined =
        body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
      // This client IS the authenticated fetch layer that apiFetch wraps.
      // eslint-disable-next-line no-restricted-globals
      return fetch(joinUrl(options.baseUrl, path), { ...init, headers: requestHeaders, body: payload });
    };

    let response = await makeRequest();
    if (response.status === 401 && !AUTH_RE.test(path) && await options.refresh()) {
      response = await makeRequest();
    }
    if (response.status === 401) {
      if (!AUTH_RE.test(path)) await options.onAuthFailure();
      throw new Error('Unauthorized (api)');
    }
    if (!response.ok) {
      const refusal = await response.json().catch(() => null) as { code?: unknown } | null;
      throw new ApiError(response.status, response.statusText, typeof refusal?.code === 'string' ? refusal.code : undefined);
    }
    return responseBody<T>(response);
  }

  return { request };
}
