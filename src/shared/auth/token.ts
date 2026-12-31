export interface TokenExpiry {
  exp: number;
  iat: number;
  ttl: number;
  elapsed: number;
  percentUsed: number;
}

export function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    if (typeof atob !== 'function') return null;
    const decoded = atob(normalized);
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function getTokenExpiry(token: string, nowMs = Date.now()): TokenExpiry | null {
  const payload = parseJwtPayload(token);
  const exp = payload?.exp;
  const iat = payload?.iat;
  if (typeof exp !== 'number' || typeof iat !== 'number' || exp <= iat) return null;
  const now = Math.floor(nowMs / 1000);
  const ttl = exp - iat;
  return { exp, iat, ttl, elapsed: now - iat, percentUsed: (now - iat) / ttl };
}

export function shouldRefreshAccessToken(token: string, nowMs = Date.now()): boolean {
  const expiry = getTokenExpiry(token, nowMs);
  return Boolean(expiry && expiry.percentUsed >= 0.8 && Math.floor(nowMs / 1000) < expiry.exp);
}
