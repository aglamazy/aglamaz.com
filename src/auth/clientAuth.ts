import { ACCESS_TOKEN } from './cookies';
import { getTokenExpiry, parseJwtPayload, shouldRefreshAccessToken } from '@/shared/auth/token';

/**
 * Get the access token from cookies (client-side only)
 */
export function getAccessTokenFromCookie(): string | null {
  if (typeof document === 'undefined') return null;

  const cookies = document.cookie.split(';');
  const accessTokenCookie = cookies.find(c => c.trim().startsWith(`${ACCESS_TOKEN}=`));

  if (!accessTokenCookie) return null;

  const token = accessTokenCookie.split('=')[1];
  return token || null;
}

/**
 * Parse JWT token and return payload
 */
export function parseJWT(token: string): any {
  return parseJwtPayload(token);
}

/**
 * Get token expiry info
 * @returns { exp, iat, ttl, elapsed, percentUsed } or null if token invalid
 */
export function getTokenExpiryInfo(): {
  exp: number;
  iat: number;
  ttl: number;
  elapsed: number;
  percentUsed: number;
} | null {
  const token = getAccessTokenFromCookie();
  if (!token) return null;

  return getTokenExpiry(token);
}

/**
 * Check if token should be refreshed (>80% of TTL used)
 */
export function shouldRefreshToken(): boolean {
  const token = getAccessTokenFromCookie();
  return token ? shouldRefreshAccessToken(token) : false;
}
