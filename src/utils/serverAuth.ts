import { cookies, headers } from 'next/headers';
import { verifyAccessToken } from '@/auth/service';
import { ACCESS_TOKEN, RT_SESSION } from '@/auth/cookies';
import { MemberRepository } from '@/repositories/MemberRepository';
import type { LocalizedMemberRecord } from '@/repositories/MemberRepository';
import type { TokenClaims } from '@/auth/tokens';
import { verifyReadToken } from '@/services/ReadTokenService';

let getCookies = cookies;
let getHeaders = headers;
let memberRepository: MemberRepository | null = null;

/**
 * Mock functions for testing
 */
export function __setMockCookies(fn: typeof cookies) {
  getCookies = fn;
}

/** Test seam for Bearer authentication outside a Next request context. */
export function __setMockHeaders(fn: typeof headers) {
  getHeaders = fn;
}

export function bearerToken(value: string | null): string | null {
  if (!value) return null;
  const match = /^Bearer\s+(.+)$/i.exec(value);
  return match?.[1] ?? null;
}

export function __setMockMemberRepository(repo: MemberRepository | null) {
  memberRepository = repo;
}

/**
 * Get the current Firebase Auth user's token claims from cookies.
 * Returns null if no token or invalid token.
 * Server-side only.
 */
export async function getUserFromToken(): Promise<TokenClaims | null> {
  try {
    const cookieStore = await getCookies();
    // Browser cookies remain authoritative when both forms are present.
    const token = cookieStore.get(ACCESS_TOKEN)?.value
      ?? bearerToken((await getHeaders()).get('authorization'));

    if (!token) return null;

    const payload = verifyAccessToken(token);
    return payload;
  } catch (error) {
    console.error('[getUserFromToken] failed', error);
    return null;
  }
}

/**
 * Get the current member document from Firestore using the authenticated user's token.
 * Returns null if no user is authenticated or member document is not found.
 * Server-side only.
 *
 * @param siteId - The site ID to fetch the member from
 */
export async function getMemberFromToken(siteId: string): Promise<LocalizedMemberRecord | null> {
  try {
    const user = await getUserFromToken();
    if (!user?.sub) return null;

    if (!memberRepository) {
      memberRepository = new MemberRepository();
    }

    const member = await memberRepository.getByUid(siteId, user.sub);
    return member;
  } catch (error) {
    console.error('[getMemberFromToken] failed', error);
    return null;
  }
}

/**
 * Read the RT_SESSION cookie (src/proxy.ts sets it from a `?rt=` param on the first hit to a
 * magazine link) through the same mockable cookie accessor getUserFromToken already uses, so
 * callers checking for a read-only session via cookie - not just the original `?rt=` query
 * param - can be tested the same way. Server-side only.
 */
export async function getRtSessionCookie(): Promise<string | null> {
  try {
    const cookieStore = await getCookies();
    return cookieStore.get(RT_SESSION)?.value ?? null;
  } catch (error) {
    console.error('[getRtSessionCookie] failed', error);
    return null;
  }
}

/**
 * Get a read-only member document from a signed read-token (docs/family-digest-formats-spec.md
 * §7), without a Firebase Auth session. Returns null if the token is missing, invalid, expired,
 * or scoped to a different site. Server-side only.
 *
 * This is the read-only counterpart to getMemberFromToken above — it must never be used to
 * satisfy a write-capable route's auth check.
 *
 * @param siteId - The site ID the caller is requesting access to
 * @param rawToken - The raw `rt` token from the request, or null if absent
 */
export async function getMemberFromReadToken(
  siteId: string,
  rawToken: string | null,
): Promise<LocalizedMemberRecord | null> {
  try {
    if (!rawToken) return null;
    const claims = verifyReadToken(rawToken);
    if (!claims || claims.siteId !== siteId) return null;

    if (!memberRepository) {
      memberRepository = new MemberRepository();
    }

    const member = await memberRepository.getByUid(siteId, claims.memberId);
    return member;
  } catch (error) {
    console.error('[getMemberFromReadToken] failed', error);
    return null;
  }
}
