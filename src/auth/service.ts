import { randomBytes } from 'crypto';
import { signJwt, verifyJwt } from './jwt';
import {
  AppClaims,
  TokenClaims,
  buildAccessClaims,
  buildAgentAccessClaims,
  buildRefreshClaims,
} from './tokens';
import { RefreshTokenRepository, RefreshTokenUse } from '@/repositories/RefreshTokenRepository';

/** Default access-token lifetime in minutes. */
export const ACCESS_TOKEN_MINUTES = 60;

/** Agent tokens default shorter than human sessions — a fleet lane re-mints per task, not per browser session. */
export const AGENT_ACCESS_TOKEN_MINUTES = 15;

/** Default refresh-token lifetime in days. */
export const REFRESH_TOKEN_DAYS = 30;

type RefreshStore = Pick<RefreshTokenRepository, 'put' | 'consume' | 'revoke' | 'revokeAll'>;
let refreshStore: RefreshStore = new RefreshTokenRepository();
/** Test seam; production always starts with the Firestore repository above. */
export function setRefreshStoreForTests(store: RefreshStore): void { refreshStore = store; }
export const REFRESH_RACE_GRACE_MS = 30_000;

/** Sign an access token. */
export function signAccessToken(app: AppClaims, minutes = ACCESS_TOKEN_MINUTES): string {
  const ttl = minutes * 60;
  const claims = buildAccessClaims(app, ttl);
  return signJwt(claims, { expiresInSec: ttl });
}

/**
 * Sign an AGENT access token — dasi#1 v2's distinct mint path. Deliberately
 * bypasses everything human-login-shaped: no Google/Firebase OAuth
 * round-trip, no refresh token, no `refreshStore` entry (agent tokens are
 * short-lived and re-minted, never silently kept alive by a refresh chain).
 * Reuses the SAME `signJwt` primitive as human tokens (that layer is
 * genuinely provider-agnostic already) — only the claims-building and the
 * absence of any OAuth/refresh machinery make this "distinct."
 */
export function signAgentAccessToken(
  app: AppClaims,
  actorId: string,
  minutes = AGENT_ACCESS_TOKEN_MINUTES,
): string {
  const ttl = minutes * 60;
  const claims = buildAgentAccessClaims(app, actorId, ttl);
  return signJwt(claims, { expiresInSec: ttl });
}

/** Sign and store a refresh token. */
export async function signRefreshToken(app: AppClaims, days = REFRESH_TOKEN_DAYS): Promise<string> {
  const jti = randomBytes(16).toString('hex');
  const ttl = days * 24 * 60 * 60;
  const claims = buildRefreshClaims(app, days, jti);
  const token = signJwt(claims, { expiresInSec: ttl, jti });
  await refreshStore.put(jti, app.userId, new Date(Date.now() + ttl * 1000));
  return token;
}

/** Verify an access token. */
export function verifyAccessToken(token: string): TokenClaims | null {
  const payload = verifyJwt(token);
  if (!payload?.sub || payload.aud !== 'FamilyNet') return null;
  return payload;
}

/**
 * Check a refresh token's signature and shape only. The store check (famcircle#207 item 2)
 * happens in rotateRefreshToken, inside the same transaction that marks the jti used:
 * a separate read here would race with it and would refuse a grace-window retry.
 */
export function verifyRefreshToken(token: string): TokenClaims | null {
  const payload = verifyJwt(token);
  if (!payload?.sub || !payload.jti || payload.aud !== 'refresh') return null;
  return payload;
}

export interface RefreshRotation {
  /** fresh = rotated; grace = a race loser within the window; reused = revoke-all fired; missing = not in store, revoked or bad signature. */
  use: RefreshTokenUse;
  /** Present when the signature verified, so the caller can tell an expired/forged token from a store refusal. */
  payload?: TokenClaims;
  /** The new refresh token; only when use is 'fresh'. */
  token?: string;
}

/**
 * The app claims of a verified token, without its registered claims (iss, sub, aud, iat,
 * exp, nbf, jti). Re-signing a refresh payload as-is copied aud 'refresh' and the old jti
 * into the new access token, so that access token also passed as a refresh token.
 */
export function appClaimsOf(payload: TokenClaims): AppClaims & ActorClaimsOnly {
  const { iss, sub, aud, iat, exp, nbf, jti, ...app } = payload;
  return app;
}
type ActorClaimsOnly = Pick<TokenClaims, 'actor'>;

/** Consume a refresh token and, if it was fresh, issue its successor (famcircle#207 items 2, 3, 9, 10). */
export async function rotateRefreshToken(token: string): Promise<RefreshRotation> {
  const payload = verifyRefreshToken(token);
  if (!payload?.jti || !payload.sub) return { use: 'missing' };
  const use = await refreshStore.consume(payload.jti, payload.sub, REFRESH_RACE_GRACE_MS);
  if (use !== 'fresh') return { use, payload };
  return { use, payload, token: await signRefreshToken(appClaimsOf(payload)) };
}

/** Revoke one refresh token (logout). A token with a bad signature is ignored. */
export async function revokeRefreshToken(token: string): Promise<void> {
  const payload = verifyRefreshToken(token);
  if (payload?.jti) await refreshStore.revoke(payload.jti);
}

/** Revoke every refresh token of a user. */
export async function revokeAllRefreshTokens(userId: string): Promise<void> {
  await refreshStore.revokeAll(userId);
}

export type { AppClaims, TokenClaims } from './tokens';
