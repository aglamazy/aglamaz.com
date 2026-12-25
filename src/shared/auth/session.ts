// Platform-neutral token-pair session for non-cookie clients (FamCircle mobile POC S8).
// Server contract (S3, famcircle#208):
//   POST /api/auth/login   {idToken, client:"mobile"} -> {token, refreshToken}
//   POST /api/auth/refresh {refreshToken}             -> {ok, token, refreshToken}
//                          a race loser gets 409 reason refresh_race (famcircle#207 item 10)
// Used by the Expo app and by mobile/scripts/contract-smoke.ts, so both run the same code.

export interface TokenPair {
  token: string;
  refreshToken: string;
}

export interface TokenStore {
  load(): Promise<TokenPair | null>;
  save(pair: TokenPair): Promise<void>;
  clear(): Promise<void>;
}

export interface MobileAuthOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export class MobileAuthError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string) {
    super(message);
    this.name = 'MobileAuthError';
  }
}

function isTokenPair(value: unknown): value is TokenPair {
  const v = value as Partial<TokenPair> | null;
  return !!v && typeof v.token === 'string' && !!v.token && typeof v.refreshToken === 'string' && !!v.refreshToken;
}

export function createMobileAuth({ baseUrl, fetchImpl }: MobileAuthOptions) {
  // A platform's own fetch: React Native and Node both have one; this module is the fetch layer.
  // eslint-disable-next-line no-restricted-globals
  const doFetch = fetchImpl ?? fetch;
  const url = (path: string) => new URL(path, baseUrl).toString();

  async function postJson(path: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
    const res = await doFetch(url(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  }

  /** Exchange a Firebase ID token for a FamCircle token pair. */
  async function loginWithIdToken(idToken: string): Promise<TokenPair> {
    const { status, data } = await postJson('/api/auth/login', { idToken, client: 'mobile' });
    const pair = { token: data.token, refreshToken: data.refreshToken };
    if (status !== 200 || !isTokenPair(pair)) {
      throw new MobileAuthError(`login failed: HTTP ${status}`, status, data.reason as string | undefined);
    }
    return pair;
  }

  /** Rotate a refresh token. A 409 refresh_race means another call already rotated it. */
  async function refresh(refreshToken: string): Promise<TokenPair> {
    const { status, data } = await postJson('/api/auth/refresh', { refreshToken });
    const pair = { token: data.token, refreshToken: data.refreshToken };
    if (status !== 200 || !isTokenPair(pair)) {
      throw new MobileAuthError(`refresh failed: HTTP ${status}`, status, data.reason as string | undefined);
    }
    return pair;
  }

  return { loginWithIdToken, refresh };
}

/**
 * The getAccessToken/refresh pair createApiClient needs, over a TokenStore. Concurrent
 * 401s share one refresh, so the rotated-away token is never presented twice.
 */
export function createTokenSession(auth: ReturnType<typeof createMobileAuth>, store: TokenStore) {
  let inFlight: Promise<boolean> | null = null;

  async function getAccessToken(): Promise<string | null> {
    return (await store.load())?.token ?? null;
  }

  function refresh(): Promise<boolean> {
    inFlight ??= (async () => {
      const current = await store.load();
      if (!current) return false;
      try {
        await store.save(await auth.refresh(current.refreshToken));
        return true;
      } catch (err) {
        if (err instanceof MobileAuthError && err.status === 409) {
          // Lost a race: the store already holds the winner's pair if this process won it.
          const latest = await store.load();
          return !!latest && latest.refreshToken !== current.refreshToken;
        }
        if (err instanceof MobileAuthError && err.status === 401) {
          await store.clear();
          return false;
        }
        throw err;
      }
    })().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  return { getAccessToken, refresh };
}
