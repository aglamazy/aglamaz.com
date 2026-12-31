import { NextRequest, NextResponse } from 'next/server';
import { toPublicSite } from '@/entities/Site';
import { fetchSiteInfo } from '@/firebase/admin';
import { DEFAULT_LOCALE } from '@/i18n';
import { resolveSiteId } from '@/utils/resolveSiteId';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const locale = req.nextUrl.searchParams.get('locale') || DEFAULT_LOCALE;
    const siteId = await resolveSiteId();

    const siteInfo = siteId
      ? await fetchSiteInfo(siteId, locale)
      : await fetchSiteInfo(undefined, locale);

    if (!siteInfo) {
      return NextResponse.json({ error: 'Site not found' }, { status: 404 });
    }

    return NextResponse.json(toPublicSite(siteInfo));
  } catch (error) {
    console.error('[api/site] Error fetching site info:', error);
    return NextResponse.json(
      { error: 'Failed to fetch site info' },
      { status: 500 }
    );
  }
}
