/**
 * What the first page of a family site holds for someone who is not logged in: which labels of
 * public/locales, and where each button leads. A screen only draws it.
 */
import { AppRoute, ApiRoute, getPath } from '@/shared/routes';
import type { createApiClient } from '@/shared/api/client';

export type WelcomeTarget =
  | { kind: 'sitePage'; route: AppRoute.BLOG | AppRoute.CONTACT | AppRoute.TERMS | AppRoute.PRIVACY }
  | { kind: 'login' }
  | { kind: 'top' };

export const WELCOME_LABELS = [
  'welcomeToSite', 'signIn', 'familyBlog', 'catchUpOnFamilyNews', 'contactUs', 'getInTouch', 'createYourFamilySite',
  'browsePhotos', 'explorePhotoAlbums', 'familyLinks', 'accessFamilyResources', 'familyCalendar', 'upcomingFamilyGatherings',
  'termsAndConditions', 'privacyPolicy', 'allRightsReserved', 'home', 'photos', 'calendar', 'blog', 'somethingWentWrong', 'reloadPage', 'changeLanguage',
] as const;
export type WelcomeLabel = typeof WELCOME_LABELS[number];

const page = (route: Extract<WelcomeTarget, { kind: 'sitePage' }>['route']): WelcomeTarget => ({ kind: 'sitePage', route });

export const WELCOME_LOGIN = { label: 'signIn', target: { kind: 'login' } as WelcomeTarget } as const;
export const WELCOME_CARDS = [
  { id: 'blog', title: 'familyBlog', text: 'catchUpOnFamilyNews', target: page(AppRoute.BLOG) },
  { id: 'contact', title: 'contactUs', text: 'getInTouch', target: page(AppRoute.CONTACT) },
] as const;
/** Not tappable, as on the site. */
export const WELCOME_FEATURES = [
  { id: 'photos', title: 'browsePhotos', text: 'explorePhotoAlbums' },
  { id: 'links', title: 'familyLinks', text: 'accessFamilyResources' },
  { id: 'calendar', title: 'familyCalendar', text: 'upcomingFamilyGatherings' },
] as const;
export const WELCOME_FOOT = [
  { id: 'terms', label: 'termsAndConditions', target: page(AppRoute.TERMS) },
  { id: 'privacy', label: 'privacyPolicy', target: page(AppRoute.PRIVACY) },
] as const;
/** Photos and the calendar are for members, so they start the login. */
export const WELCOME_MENU = [
  { id: 'home', label: 'home', target: { kind: 'top' } as WelcomeTarget },
  { id: 'photos', label: 'photos', target: { kind: 'login' } as WelcomeTarget },
  { id: 'calendar', label: 'calendar', target: { kind: 'login' } as WelcomeTarget },
  { id: 'blog', label: 'blog', target: page(AppRoute.BLOG) },
] as const;

export function sitePageUrl(siteOrigin: string, target: Extract<WelcomeTarget, { kind: 'sitePage' }>, locale: string): string {
  return `${siteOrigin}${getPath(target.route, { locale })}`;
}

/** "Welcome to {{name}}" with the family's name, as i18next fills it on the site. */
export function withName(label: string, name: string): string {
  return label.replace(/\{\{\s*name\s*\}\}/g, () => name);
}

export function copyrightLine(year: number, siteName: string, allRightsReserved: string): string {
  return `© ${year} ${siteName}. ${allRightsReserved}`;
}

export interface WelcomeSite {
  name: string;
  /** HTML of the site's admin: only for cleanFamilyText. */
  aboutFamily: string;
}

/** The two public fields the page shows; the answer holds more, and nothing else of it is kept. */
export async function loadWelcomeSite(api: ReturnType<typeof createApiClient>, locale: string): Promise<WelcomeSite> {
  const site = await api.request<{ name?: unknown; aboutFamily?: unknown } | null>(ApiRoute.SITE_PUBLIC_INFO, { queryParams: { locale } });
  const name = typeof site?.name === 'string' ? site.name.trim() : '';
  if (!name) throw new Error('The site has no name');
  return { name, aboutFamily: typeof site?.aboutFamily === 'string' ? site.aboutFamily : '' };
}
