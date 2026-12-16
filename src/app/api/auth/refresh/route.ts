import { NextRequest, NextResponse } from 'next/server';
import { signAccessToken, rotateRefreshToken, appClaimsOf } from '@/auth/service';
import { setAuthCookies, REFRESH_TOKEN } from '@/auth/cookies';
import { refreshRateLimit } from '@/auth/refresh-store';

export const dynamic = 'force-dynamic';

// Classifies an ALREADY-rejected token so a failed refresh says why (famcircle#179: Android
// Chrome reopen forces a new login and nothing recorded which failure it was). It only
// reads the unverified payload's exp; it never accepts a token.
function classifyRejectedToken(token: string): 'expired' | 'invalid' {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    return typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000) ? 'expired' : 'invalid';
  } catch {
    return 'invalid';
  }
}

function failure(req: NextRequest, error: string, reason: 'missing_cookie' | 'expired' | 'invalid' | 'revoked') {
  console.error(
    `[refresh] FAIL reason=${reason} cookies=${req.cookies.getAll().length} ua=${req.headers.get('user-agent') ?? 'none'}`
  );
  return NextResponse.json({ error, reason }, { status: 401 });
}

export async function POST(req: NextRequest) {
  const cookieToken = req.cookies.get(REFRESH_TOKEN)?.value;
  // A non-cookie client sends {refreshToken} in the body (famcircle#207 item 10).
  const bodyToken = cookieToken ? undefined : await readBodyToken(req);
  const token = cookieToken ?? bodyToken;
  if (!token) {
    return failure(req, 'Unauthorized (refresh, nt)', 'missing_cookie');
  }

  const rotated = await rotateRefreshToken(token);
  if (!rotated.payload) {
    return failure(req, 'Unauthorized (refresh)', classifyRejectedToken(token));
  }
  if (rotated.use === 'grace') {
    // A race loser within the grace window gets no tokens. A cookie client's shared jar
    // already holds the winner's pair; a body client retries with its latest stored token.
    if (cookieToken) return NextResponse.json({ ok: true });
    return NextResponse.json({ error: 'Refresh race', reason: 'refresh_race' }, { status: 409 });
  }
  if (rotated.use === 'reused') {
    console.error(`[refresh] FAIL reason=reused sub=${rotated.payload.sub}: all refresh tokens of the user revoked`);
    return NextResponse.json({ error: 'Unauthorized (refresh)', reason: 'reused' }, { status: 401 });
  }
  if (rotated.use !== 'fresh' || !rotated.token) {
    return failure(req, 'Unauthorized (refresh)', 'revoked');
  }

  const access = signAccessToken(appClaimsOf(rotated.payload));
  const res = NextResponse.json({ ok: true });
  setAuthCookies(res, access, rotated.token);
  return res;
}

async function readBodyToken(req: NextRequest): Promise<string | undefined> {
  const body = await req.json().catch(() => null);
  return body && typeof body.refreshToken === 'string' && body.refreshToken ? body.refreshToken : undefined;
}
