import { NextRequest, NextResponse } from 'next/server';
import { clearAuthCookies, REFRESH_TOKEN } from '@/auth/cookies';
import { revokeRefreshToken } from '@/auth/service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const token = req.cookies.get(REFRESH_TOKEN)?.value || (typeof body.refreshToken === 'string' ? body.refreshToken : null);
  if (token) await revokeRefreshToken(token);
  const response = NextResponse.json({ ok: true });
  clearAuthCookies(response);
  return response;
}
