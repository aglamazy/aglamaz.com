import type { ISite } from '@/entities/Site';
import { getLocalizedFields } from './LocalizationService.client';

/** The family site's own name, as every mail names it. */
export function resolveDigestSiteName(site: ISite, locale: string, siteId: string): string {
  const localizedName = getLocalizedFields(site, locale, ['name']).name?.trim();
  if (localizedName) {
    return localizedName;
  }

  if (site.name?.trim()) {
    return site.name.trim();
  }

  return siteId;
}
