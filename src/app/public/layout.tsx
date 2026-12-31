import PublicLayoutShell from '@/components/PublicLayoutShell';
import I18nProvider from '@/components/I18nProvider';
import I18nGate from '@/components/I18nGate';
import { fetchSiteInfo } from '@/firebase/admin';
import { toPublicSite } from '@/entities/Site';
import { resolveSiteId } from '@/utils/resolveSiteId';
import { DEFAULT_LOCALE } from '@/i18n';
import { headers } from 'next/headers';
import { findBestMatchingTag, parseAcceptLanguage } from '@/utils/locale';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  let siteInfo = null;
  const locale = DEFAULT_LOCALE;
  const headerStore = await headers();
  const preferences = parseAcceptLanguage(headerStore.get('accept-language'));
  const resolvedLocale = findBestMatchingTag(preferences, locale) ?? locale;
  try {
    const siteId = await resolveSiteId();
    siteInfo = toPublicSite(siteId ? await fetchSiteInfo(siteId, locale) : null);
  } catch (error) {
    console.error('Failed to fetch site info:', error);
    // Don't throw - let children handle null siteInfo
  }

  return (
    <I18nProvider initialLocale={resolvedLocale}>
      <I18nGate>
        <PublicLayoutShell siteInfo={siteInfo} locale={locale} resolvedLocale={resolvedLocale}>
          {children}
        </PublicLayoutShell>
      </I18nGate>
    </I18nProvider>
  );
}
