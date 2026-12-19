import { ApiRoute } from '@/shared/routes';
import type { createApiClient } from '@/shared/api/client';

type ApiClient = ReturnType<typeof createApiClient>;

// The 7 calls the home makes. The web home gets site and member from the server-rendered page
// and then calls pictures, anniversaries (month by month until it has events) and blog; the app
// has no page, so it calls me, site and member-info too, and asks this month's and next
// month's anniversaries. contract-smoke.ts runs exactly this list.
export interface HomeCall {
  name: string;
  route: ApiRoute;
  queryParams?: Record<string, string>;
}

function monthParams(now: Date, offset: number): Record<string, string> {
  const m = now.getMonth() + offset; // the server takes a 0-based month, as DashboardHome sends it
  return { month: String(m % 12), year: String(now.getFullYear() + Math.floor(m / 12)) };
}

/** The same query params the web home sends (DashboardHome.tsx). */
export function homeCalls(locale: string, now = new Date()): HomeCall[] {
  return [
    { name: 'me', route: ApiRoute.AUTH_ME },
    { name: 'site', route: ApiRoute.SITE_PUBLIC_INFO },
    { name: 'member info', route: ApiRoute.SITE_MEMBER_INFO },
    { name: 'anniversaries', route: ApiRoute.SITE_ANNIVERSARIES, queryParams: monthParams(now, 0) },
    { name: 'anniv. next', route: ApiRoute.SITE_ANNIVERSARIES, queryParams: monthParams(now, 1) },
    { name: 'blog', route: ApiRoute.SITE_BLOG, queryParams: { lang: locale } },
    { name: 'pictures', route: ApiRoute.SITE_PICTURES, queryParams: { limit: '6', locale, sizes: '400x400' } },
  ];
}

export interface HomeData {
  me: unknown;
  site: unknown;
  memberInfo: unknown;
  /** This month's events then next month's, as one { events } answer. */
  anniversaries: { events: unknown[] };
  blog: unknown;
  pictures: unknown;
}

const eventsOf = (v: unknown): unknown[] => {
  const e = (v as { events?: unknown } | null)?.events;
  return Array.isArray(e) ? e : [];
};

export async function loadHome(api: ApiClient, locale: string): Promise<HomeData> {
  const [me, site, memberInfo, thisMonth, nextMonth, blog, pictures] = await Promise.all(
    homeCalls(locale).map((c) => api.request(c.route, { queryParams: c.queryParams })),
  );
  return { me, site, memberInfo, anniversaries: { events: [...eventsOf(thisMonth), ...eventsOf(nextMonth)] }, blog, pictures };
}

/** getSiteId for createApiClient: GET {base}/api/site (spine S8). */
export function siteIdFrom(baseUrl: string, fetchImpl: typeof fetch) {
  let cached: string | null = null;
  return async (): Promise<string> => {
    if (cached) return cached;
    const res = await fetchImpl(new URL('/api/site', baseUrl).toString());
    if (!res.ok) throw new Error(`GET /api/site failed: HTTP ${res.status}`);
    const site = (await res.json()) as { id?: string };
    if (!site.id) throw new Error('GET /api/site returned no id');
    cached = site.id;
    return cached;
  };
}
