import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { unstable_cache, revalidateTag } from 'next/cache';
import nextI18NextConfig from '../../next-i18next.config.js';
import { initAdmin } from '@/firebase/admin';
import { TranslationService } from '@/services/TranslationService';
import { saveLocalizedContent } from '@/services/LocalizationService';
import { DEFAULT_LOCALE } from '@/i18n';
import { toSupportedLocale } from '@/shared/i18n/appLocale';
import { isSupportedLocale } from '@/shared/i18n/locales';
import { storedLocale } from '@/utils/storedLocale';
import { SEND_TYPES, type ISite, type SendType } from '@/entities/Site';
import {
  getDefaultCalendarSystem,
  inferDefaultCalendarSystems,
  isCalendarSystem,
  normalizeCalendarSystems,
  type CalendarSystem,
} from '@/utils/calendarSystems';

const SUPPORTED_LOCALES: string[] = Array.isArray(nextI18NextConfig?.i18n?.locales)
  ? nextI18NextConfig.i18n.locales
  : ['en'];

// F7-A (famcircle#119) defaults: digest/inDayReminders/yahrzeitWhatsapp had no site-level
// switch before this table existed (member prefs / event matching decided everything), so
// "not yet configured" preserves that always-on behavior. blogAutogen's existing consent
// gate defaulted off - preserved here too (see resolveSendSettings's legacy fallback).
const DEFAULT_SEND_ENABLED: Record<SendType, boolean> = {
  digest: true,
  inDayReminders: true,
  yahrzeitWhatsapp: true,
  blogAutogen: false,
};

/**
 * F7-A (famcircle#119): resolves the effective on/off state for every send type from an
 * ALREADY-FETCHED site - the one function every cron route, service (BlogAutogenService),
 * and the admin API call, so there is exactly one place that decides what fires (no
 * shadow config). Standalone (not a SiteRepository method) so DI-friendly callers can
 * import it directly regardless of which SiteRepository instance (real or test double)
 * they were handed. Pure/sync, so it's directly unit-testable without touching Firestore.
 */
export function resolveSendSettingsForSite(site: ISite): Record<SendType, boolean> {
  const result = {} as Record<SendType, boolean>;
  for (const type of SEND_TYPES) {
    const explicit = site.sendSettings?.[type]?.enabled;
    if (explicit !== undefined) {
      result[type] = explicit;
    } else if (type === 'blogAutogen' && site.blogAutogenEnabled !== undefined) {
      result[type] = site.blogAutogenEnabled;
    } else {
      result[type] = DEFAULT_SEND_ENABLED[type];
    }
  }
  return result;
}

export class TranslationDisabledError extends Error {
  constructor(public readonly locale: string) {
    super(`Translation service disabled for locale ${locale}`);
    this.name = 'TranslationDisabledError';
  }
}

export class SiteNotFoundError extends Error {
  constructor(public readonly siteId: string) {
    super(`Site ${siteId} not found`);
    this.name = 'SiteNotFoundError';
  }
}

interface GetOptions {
  cached?: boolean;
}

interface UpdateSiteContentParams {
  siteId: string;
  locale: string;
  name?: string;
  aboutFamily?: string;
  platformName?: string;
  requestTranslations?: boolean;
  supportedLocales?: string[];
}

interface UpdateAboutParams {
  siteId: string;
  aboutFamily: string;
  sourceLang: string;
  supportedLocales: string[];
  calendarSystems?: CalendarSystem[];
  defaultCalendarSystem?: CalendarSystem;
}

interface CreateSiteParams {
  ownerUid: string;
  name: string;
  locale: string;
  aboutFamily?: string;
  platformName?: string;
  country?: string;
  timezone?: string;
  isDemo?: boolean;
}

export class SiteRepository {
  private getDb() {
    initAdmin();
    return getFirestore();
  }

  private siteDocRef(siteId: string) {
    return this.getDb().collection('sites').doc(siteId);
  }

  async create(params: CreateSiteParams): Promise<ISite> {
    const { ownerUid, name, aboutFamily = '', platformName = '', country, timezone, isDemo } = params;
    // ownerUid may be legitimately empty at creation time (famcircle#97's admin-provisioned
    // flow: the owner has no Firebase Auth account yet when the site is created, only an
    // invite). The admin dashboard already has a "missing admin email" banner + the
    // SITE_ADMIN_OWNER endpoint (src/app/api/site/[siteId]/admin/owner/route.ts) to backfill
    // it by email once the owner signs up - this is an anticipated state, not a bug.
    if (!name) {
      throw new Error('name is required');
    }
    if (!params.locale) {
      throw new Error('locale is required');
    }
    const locale = storedLocale(params.locale);

    const db = this.getDb();
    const now = Timestamp.now();
    const calendarSystems = inferDefaultCalendarSystems({ country, name, timezone });
    const defaultCalendarSystem = getDefaultCalendarSystem(calendarSystems);

    if (!defaultCalendarSystem) {
      throw new Error('Unable to determine default calendar system');
    }

    const docRef = db.collection('sites').doc();
    const siteData = {
      ownerUid,
      name,
      aboutFamily,
      platformName,
      calendarSystems,
      defaultCalendarSystem,
      isDemo: isDemo === true ? true : undefined,
      locales: {
        [locale]: {
          name,
          name$meta: {
            source: 'manual',
            updatedAt: now,
          },
          aboutFamily,
          aboutFamily$meta: {
            source: 'manual',
            updatedAt: now,
          },
          platformName,
          platformName$meta: {
            source: 'manual',
            updatedAt: now,
          },
        },
      },
      createdAt: now,
      updatedAt: now,
    };

    await docRef.set(siteData);
    const doc = await docRef.get();
    return this.deserializeSite(doc.id, doc.data() || {});
  }

  private domainMappingRef(domain: string) {
    return this.getDb().collection('domainMappings').doc(domain);
  }

  /** With a language, the site in that language; one the site does not have counts as the default one. */
  async get(siteId: string, requestedLocale?: string | null, opts?: GetOptions): Promise<ISite | null> {
    const locale = requestedLocale ? toSupportedLocale(requestedLocale) ?? DEFAULT_LOCALE : undefined;
    const fetcher = async () => {
      let site = await this.fetchSite(siteId, locale);
      if (!site) return null;

      // If locale is specified, flatten the localized content to top-level
      if (locale) {
        const { getLocalizedFields } = await import('@/services/LocalizationService');
        const { SITE_TRANSLATABLE_FIELDS } = await import('@/entities/Site');
        const localizedFields = getLocalizedFields(site, locale, [...SITE_TRANSLATABLE_FIELDS]);

        // Apply localized fields to the site and remove locales to avoid sending
        // unnecessary data to client (and prevent Timestamp serialization issues)
        const { locales, ...siteWithoutLocales } = site;
        site = {
          ...siteWithoutLocales,
          ...localizedFields,
        };
      }

      return site;
    };

    if (opts?.cached) {
      const cacheKey = [`site-record-${siteId}`, locale ? `locale-${locale}` : 'default'];
      const cachedFn = unstable_cache(fetcher, cacheKey, {
        revalidate: 3600,
        tags: ['site-info', `site-${siteId}`],
      });
      return cachedFn();
    }

    return fetcher();
  }

  async getDescription(siteId: string, opts?: GetOptions): Promise<{
    locales: Record<string, { title?: string; content?: string }>;
  }> {
    const fetcher = async () => {
      const site = await this.fetchSite(siteId);
      if (!site) {
        throw new SiteNotFoundError(siteId);
      }

      // Build description from locales (if description fields exist)
      const locales: Record<string, { title?: string; content?: string }> = {};
      for (const [locale, content] of Object.entries(site.locales || {})) {
        const desc: { title?: string; content?: string } = {};
        if ((content as any).descriptionTitle) desc.title = (content as any).descriptionTitle;
        if ((content as any).descriptionContent) desc.content = (content as any).descriptionContent;
        if (desc.title || desc.content) {
          locales[locale] = desc;
        }
      }

      return { locales };
    };

    if (opts?.cached) {
      const cachedFn = unstable_cache(fetcher, [`site-description-${siteId}`], {
        revalidate: 3600,
        tags: ['site-description', `site-${siteId}`],
      });
      return cachedFn();
    }

    return fetcher();
  }

  async updateSiteContent(params: UpdateSiteContentParams): Promise<void> {
    const { siteId, name, aboutFamily, platformName, requestTranslations, supportedLocales } = params;
    const locale = storedLocale(params.locale);
    const docRef = this.siteDocRef(siteId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new SiteNotFoundError(siteId);
    }

    const site = this.deserializeSite(snap.id, snap.data() || {});
    const now = Timestamp.now();

    // Build content updates
    const contentUpdates: Record<string, any> = {};
    if (name !== undefined) contentUpdates.name = name;
    if (aboutFamily !== undefined) contentUpdates.aboutFamily = aboutFamily;
    if (platformName !== undefined) contentUpdates.platformName = platformName;

    // Save using generic LocalizationService and get updated state
    const nextSite = await saveLocalizedContent(docRef, site, locale, contentUpdates, 'manual', now);

    // Invalidate cache
    await this.revalidateSite(siteId);

    const localeTargetsSource = supportedLocales && supportedLocales.length ? supportedLocales : SUPPORTED_LOCALES;

    if (requestTranslations && TranslationService.isEnabled() && localeTargetsSource.length) {
      const targets: string[] = [];
      for (const targetLocale of localeTargetsSource.filter(isSupportedLocale)) {
        if (targetLocale === locale) continue; // Skip the locale we just updated
        if (nextSite.locales?.[targetLocale]) continue; // Skip if already exists
        targets.push(targetLocale);
      }

      if (targets.length) {
        void this.translateMissingLocales({
          siteId,
          localeTargets: targets,
          docRef,
          updatedSite: nextSite,
        });
      }
    }
  }

  async updateAbout(params: UpdateAboutParams): Promise<{ aboutTranslations: Record<string, string> }> {
    const { siteId, aboutFamily, supportedLocales, calendarSystems, defaultCalendarSystem } = params;
    const sourceLang = storedLocale(params.sourceLang);
    const docRef = this.siteDocRef(siteId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new SiteNotFoundError(siteId);
    }

    const site = this.deserializeSite(snap.id, snap.data() || {});
    const trimmed = aboutFamily.trim();
    const now = Timestamp.now();

    if ((calendarSystems !== undefined || defaultCalendarSystem !== undefined) && (!calendarSystems || !defaultCalendarSystem)) {
      throw new Error('calendarSystems and defaultCalendarSystem must be provided together');
    }

    if (calendarSystems !== undefined) {
      // Gregorian is mandatory for every site (Agla, 2026-09-17) - the admin only
      // chooses which ADDITIONAL systems are enabled, so it's forced into the set
      // here rather than trusted from the request. Without this, unchecking it in
      // site-settings (or a future caller that omits it) could leave a site with
      // zero calendar systems, which is exactly the create-event dead end fixed
      // the same day (famcircle: EventFormContent.tsx's client-side floor).
      const normalizedCalendarSystems = normalizeCalendarSystems([...calendarSystems, 'gregorian']);
      if (normalizedCalendarSystems.length === 0) {
        throw new Error('calendarSystems must include at least one supported calendar');
      }
      if (!isCalendarSystem(defaultCalendarSystem)) {
        throw new Error('defaultCalendarSystem must be one of the configured calendar systems');
      }
      if (!normalizedCalendarSystems.includes(defaultCalendarSystem)) {
        throw new Error('defaultCalendarSystem must be included in calendarSystems');
      }
      await docRef.update({
        calendarSystems: normalizedCalendarSystems,
        defaultCalendarSystem,
        updatedAt: now,
      });
    }

    // Save the aboutFamily in the sourceLang locale
    await saveLocalizedContent(
      docRef,
      site,
      sourceLang,
      { aboutFamily },
      'manual',
      now
    );

    const localeList = supportedLocales && supportedLocales.length ? supportedLocales : SUPPORTED_LOCALES;
    const translations: Record<string, string> = { [sourceLang]: aboutFamily };

    // Translate to other locales if enabled
    if (TranslationService.isEnabled() && trimmed) {
      for (const locale of localeList.filter(isSupportedLocale)) {
        if (locale === sourceLang) continue;

        try {
          translations[locale] = await TranslationService.translateText({
            text: aboutFamily,
            from: sourceLang,
            to: locale,
          });

          await saveLocalizedContent(
            docRef,
            site,
            locale,
            { aboutFamily: translations[locale] },
            'gpt',
            now
          );
        } catch (error) {
          console.error(`[site] failed to translate aboutFamily to ${locale}`, error);
          translations[locale] = aboutFamily;
        }
      }
    }

    await this.revalidateSite(siteId);
    return { aboutTranslations: translations };
  }

  async getSettings(siteId: string): Promise<{
    aboutFamily: string;
    sourceLang: string;
    defaultLocale: string | null;
    aboutTranslations: Record<string, string>;
    calendarSystems?: CalendarSystem[];
    defaultCalendarSystem?: CalendarSystem;
  }> {
    const site = await this.fetchSite(siteId);
    if (!site) {
      throw new SiteNotFoundError(siteId);
    }

    // Build aboutTranslations from locales
    const aboutTranslations: Record<string, string> = {};
    for (const [locale, content] of Object.entries(site.locales || {})) {
      if (content.aboutFamily) {
        aboutTranslations[locale] = content.aboutFamily;
      }
    }

    // Show the site's real content (its own defaultLocale), not a "most recently edited"
    // guess (Agla, 2026-07-24 - the "Arabic digest" incident, now caught a third call site:
    // this admin page was loading a stray locales.ar entry into the editor instead of the
    // real Hebrew text). Only fall back to the old heuristic when a site genuinely has no
    // defaultLocale configured yet.
    const { getMostRecentFieldVersion } = await import('@/services/LocalizationService');
    let sourceLang: string;
    let aboutFamilyValue: string;
    if (site.defaultLocale) {
      sourceLang = site.defaultLocale;
      aboutFamilyValue = site.locales?.[site.defaultLocale]?.aboutFamily || '';
    } else {
      const mostRecent = getMostRecentFieldVersion(site, 'aboutFamily');
      sourceLang = mostRecent?.locale || 'he';
      aboutFamilyValue = mostRecent?.value || '';
    }

    return {
      aboutFamily: aboutFamilyValue,
      sourceLang,
      defaultLocale: site.defaultLocale || null,
      aboutTranslations,
      calendarSystems: site.calendarSystems,
      defaultCalendarSystem: site.defaultCalendarSystem,
    };
  }

  /**
   * The site's configured primary language (ISite.defaultLocale doc comment) - explicit,
   * admin-set, used as the fallback whenever a MEMBER has no language preference of their
   * own. Deliberately separate from updateAbout/sourceLang, which is about the aboutFamily
   * translation pipeline, not this.
   */
  async updateDefaultLocale(siteId: string, defaultLocale: string): Promise<void> {
    await this.siteDocRef(siteId).update({ defaultLocale, updatedAt: Timestamp.now() });
    await this.revalidateSite(siteId);
  }

  async getIdByDomain(domain: string, opts?: GetOptions): Promise<string | null> {
    const fetcher = async () => {
      const snap = await this.domainMappingRef(domain).get();
      if (!snap.exists) return null;
      const data = snap.data();
      return (data?.siteId as string) || null;
    };

    if (opts?.cached) {
      const cachedFn = unstable_cache(fetcher, [`domain-mapping-${domain}`], {
        revalidate: 3600,
        tags: ['domainMappings', `domain-${domain}`],
      });
      return cachedFn();
    }

    return fetcher();
  }

  // famcircle#97: admin-provisioned site creation. Per docs/FAMILYCORE_SITE_CREATION.md's
  // security notes - never let a caller pick a taken domain, since domainMappings is the
  // ONLY thing standing between a new domain and NEXT_SITE_ID's fallback rendering the
  // Aglamaz family's private site (see FamilyCore's docs/multi-site-concept.md landmine #1).
  async createDomainMapping(domain: string, siteId: string, opts: { isPrimary?: boolean; createdBy?: string } = {}): Promise<void> {
    const normalizedDomain = domain.toLowerCase().trim();
    const ref = this.domainMappingRef(normalizedDomain);
    const existing = await ref.get();
    if (existing.exists) {
      throw new Error(`Domain ${normalizedDomain} is already assigned to another site`);
    }
    await ref.set({
      siteId,
      isPrimary: opts.isPrimary ?? false,
      createdAt: Timestamp.now(),
      ...(opts.createdBy ? { createdBy: opts.createdBy } : {}),
    });
  }

  async getDomainBySiteId(siteId: string, opts?: GetOptions): Promise<string | null> {
    const fetcher = async () => {
      const snapshot = await this.getDb()
        .collection('domainMappings')
        .where('siteId', '==', siteId)
        .get();

      if (snapshot.empty) return null;
      if (snapshot.docs.length === 1) return snapshot.docs[0].id;

      // Multiple domains map to this siteId (e.g. a leftover local-dev entry
      // alongside the real production domain) - an unordered query has no
      // guaranteed pick here, so prefer the doc explicitly marked isPrimary,
      // then fall back to excluding obviously-non-production hosts, rather
      // than letting Firestore's arbitrary order decide what goes into a
      // real user-facing email link (famcircle: 2026-09-15, Agla-reported).
      const isNonProdHost = (domain: string) =>
        domain.endsWith('.local') || domain === 'localhost' || domain.startsWith('localhost:');

      const primary = snapshot.docs.find((d) => d.data().isPrimary === true);
      if (primary) return primary.id;

      const prodCandidates = snapshot.docs.filter((d) => !isNonProdHost(d.id));
      return (prodCandidates[0] ?? snapshot.docs[0]).id;
    };

    if (opts?.cached) {
      const cachedFn = unstable_cache(fetcher, [`site-domain-${siteId}`], {
        revalidate: 3600,
        tags: ['domainMappings', `site-${siteId}-domain`],
      });
      return cachedFn();
    }

    return fetcher();
  }

  async revalidateSite(siteId: string) {
    revalidateTag(`site-${siteId}`, 'max');
    revalidateTag('site-info', 'max');
    revalidateTag('site-description', 'max');
  }

  async updateOwner(siteId: string, ownerUid: string): Promise<void> {
    const docRef = this.siteDocRef(siteId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new SiteNotFoundError(siteId);
    }
    await docRef.update({ ownerUid, updatedAt: Timestamp.now() });
    await this.revalidateSite(siteId);
  }

  private async fetchSite(siteId: string, locale?: string): Promise<ISite | null> {
    const docRef = this.siteDocRef(siteId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return null;
    }
    let site = this.deserializeSite(snap.id, snap.data() || {});

    if (locale) {
      try {
        site = await this.ensureLocale(site, docRef, locale);
      } catch (error) {
        if (error instanceof TranslationDisabledError) {
          throw error;
        }
        console.error(`[site] failed to ensure locale ${locale} for site ${siteId}`, error);
      }
    }

    return site;
  }

  private deserializeSite(id: string, data: FirebaseFirestore.DocumentData): ISite {
    const plain: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value instanceof Timestamp) {
        plain[key] = value.toDate().toISOString();
      } else {
        plain[key] = value;
      }
    }

    return {
      id,
      ownerUid: (plain.ownerUid as string) || '',
      createdAt: plain.createdAt,
      updatedAt: plain.updatedAt,
      isDemo: plain.isDemo === true ? true : undefined,
      defaultLocale: (plain.defaultLocale as string) || undefined,
      // Both were previously dropped here, silently - blogAutogenEnabled could never come
      // back true through get()/fetchSite() (F7-A, famcircle#119 fix). sendSettings MUST
      // survive deserialization or every cron reading it via an already-fetched ISite
      // (rather than a fresh getSendSettings() call) would see it as always-unset.
      blogAutogenEnabled: plain.blogAutogenEnabled === true ? true : undefined,
      sendSettings: (plain.sendSettings as ISite['sendSettings']) || undefined,
      calendarSystems: Array.isArray(plain.calendarSystems)
        ? normalizeCalendarSystems(plain.calendarSystems)
        : undefined,
      defaultCalendarSystem: isCalendarSystem(plain.defaultCalendarSystem)
        ? plain.defaultCalendarSystem
        : undefined,
      locales: (plain.locales as ISite['locales']) || {},
    } as ISite;
  }

  /**
   * F7-A (famcircle#119): resolves the effective on/off state for every send type from an
   * ALREADY-FETCHED site - the one function every cron route and the admin API call, so
   * there is exactly one place that decides what fires (no shadow config). Thin wrapper
   * around the standalone `resolveSendSettingsForSite` (below) so callers that already
   * hold a SiteRepository instance don't need a second import.
   */
  resolveSendSettings(site: ISite): Record<SendType, boolean> {
    return resolveSendSettingsForSite(site);
  }

  async getSendSettings(siteId: string): Promise<Record<SendType, boolean>> {
    const site = await this.fetchSite(siteId);
    if (!site) {
      throw new SiteNotFoundError(siteId);
    }
    return this.resolveSendSettings(site);
  }

  async updateSendSetting(siteId: string, type: SendType, enabled: boolean): Promise<void> {
    const docRef = this.siteDocRef(siteId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new SiteNotFoundError(siteId);
    }
    // Dotted-key path via .update() - NOT .set(merge:true), which does not nest dotted
    // string keys (famcircle#105 landmine).
    await docRef.update({ [`sendSettings.${type}.enabled`]: enabled, updatedAt: Timestamp.now() });
    await this.revalidateSite(siteId);
  }

  private async ensureLocale(
    site: ISite,
    docRef: FirebaseFirestore.DocumentReference,
    locale: string,
  ): Promise<ISite> {
    if (!TranslationService.isEnabled()) {
      throw new TranslationDisabledError(locale);
    }

    try {
      const { ensureLocale } = await import('@/services/LocalizationService');
      const { SITE_TRANSLATABLE_FIELDS } = await import('@/entities/Site');

      const updatedSite = await ensureLocale(
        site,
        docRef,
        locale,
        [...SITE_TRANSLATABLE_FIELDS]
      );

      // Revalidate cache if content was translated
      if (updatedSite !== site) {
        await this.revalidateSite(site.id);
      }

      return updatedSite;
    } catch (error) {
      console.error(`[site] failed to ensure locale ${locale} for site ${site.id}`, error);
      // On error, return original site
      return site;
    }
  }

  async listAll(): Promise<ISite[]> {
    const db = this.getDb();
    const snap = await db.collection('sites').get();
    return snap.docs.map(doc => this.deserializeSite(doc.id, doc.data() || {}));
  }

  async listAllSiteIds(): Promise<string[]> {
    const db = this.getDb();
    const snap = await db.collection('sites').get();
    return snap.docs.map(doc => doc.id);
  }

  private async translateMissingLocales(params: {
    siteId: string;
    localeTargets: string[];
    docRef: FirebaseFirestore.DocumentReference;
    updatedSite: ISite;
  }) {
    const { siteId, localeTargets, docRef, updatedSite } = params;
    const { getMostRecentFieldVersion } = await import('@/services/LocalizationService');

    for (const targetLocale of localeTargets) {
      try {
        console.log('[site-translation] start', { siteId, to: targetLocale });

        // For each field, find the most recent version to translate from
        const nameSource = getMostRecentFieldVersion(updatedSite, 'name');
        const aboutSource = getMostRecentFieldVersion(updatedSite, 'aboutFamily');
        const platformSource = getMostRecentFieldVersion(updatedSite, 'platformName');

        const translatedFields: Record<string, any> = {};

        translatedFields.name = await TranslationService.translateText({
          text: nameSource?.value,
          from: nameSource?.locale,
          to: targetLocale,
        });

        translatedFields.aboutFamily = await TranslationService.translateText({
          text: aboutSource?.value,
          from: aboutSource?.locale,
          to: targetLocale,
        });

        translatedFields.platformName = await TranslationService.translateText({
          text: platformSource?.value,
          from: platformSource?.locale,
          to: targetLocale,
        });

        // Save translated content with 'gpt' source
        const { saveLocalizedContent } = await import('@/services/LocalizationService');
        await saveLocalizedContent(
          docRef,
          updatedSite,
          targetLocale,
          translatedFields,
          'gpt',
          Timestamp.now()
        );
        await this.revalidateSite(siteId);
        console.log('[site-translation] complete', { siteId, to: targetLocale });
      } catch (error) {
        console.error(`Background site translation failed for ${siteId} to ${targetLocale}:`, error);
      }
    }
  }
}
