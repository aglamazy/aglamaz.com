// The one way from a site and a date to the digest's mail options. The real send, the admin's
// check and the dev page all come through here, so they cannot show different digests.
import type { ISite } from '@/entities/Site';
import type { DigestCadence } from '@/repositories/DigestSendRepository';
import { DigestCompilerService, type CadenceDigestPayload, type DigestEventWithPhotos } from '@/services/DigestCompilerService';
import type { DigestMailOptions } from '@/services/DigestMailTemplates';
import { resolveDigestSiteName } from '@/services/DigestTemplateService';
import { translateDigestContent } from '@/services/DigestTranslationService';
import { resolveFamilyMailLocale, type FamilyMailLocale } from '@/services/FamilyMailTemplates';
import { mailPictureService, type MailPictureFile } from '@/services/MailPictureService';
import { AppRoute } from '@/utils/urls';
import { getUrl } from '@/utils/serverUrls';

/** The digest is compiled in this language; what the family typed is translated from it at send time. */
const SOURCE_LOCALE: FamilyMailLocale = 'he';

export interface DigestReader {
  to: string;
  locale: string;
  recipientName?: string;
  readOnlyToken?: string;
  emailTrackingClickToken?: string;
}

async function findPictures(digest: CadenceDigestPayload): Promise<Map<string, MailPictureFile>> {
  const pictures = new Map<string, MailPictureFile>();
  const find = async (url: string | undefined): Promise<boolean> => {
    if (!url) return false;
    const file = pictures.get(url) ?? await mailPictureService.find(url);
    if (file) pictures.set(url, file);
    return file !== null;
  };
  await Promise.all([
    ...digest.photos.map((photo) => find(photo.imagesWithDimensions?.[0]?.url)),
    // An event shows one picture: its first that a mail can hold.
    ...[...digest.pastEvents, ...digest.comingEvents].map(async ({ photoUrls }) => {
      for (const url of photoUrls) if (await find(url)) return;
    }),
  ]);
  return pictures;
}

async function translateDigest(digest: CadenceDigestPayload, locale: FamilyMailLocale): Promise<CadenceDigestPayload> {
  if (locale === SOURCE_LOCALE) return digest;
  const entries = [...digest.pastEvents, ...digest.comingEvents];
  const { events, photos } = await translateDigestContent({
    events: entries.map(({ event }) => ({ name: event.name, description: event.description })),
    photos: digest.photos.map((photo) => ({ caption: (photo as { description?: string }).description })),
  }, locale, { sourceLocale: SOURCE_LOCALE });
  const translated: DigestEventWithPhotos[] = entries.map((entry, i) => ({
    ...entry, event: { ...entry.event, name: events[i].name, description: events[i].description },
  }));
  return {
    ...digest,
    pastEvents: translated.slice(0, digest.pastEvents.length),
    comingEvents: translated.slice(digest.pastEvents.length),
    photos: digest.photos.map((photo, i) => ({ ...photo, description: photos[i].caption })),
  };
}

/** Compiles once; the returned function gives each reader's options, translating once per language. */
export async function prepareDigestMail(
  siteId: string,
  cadence: DigestCadence,
  referenceDate: Date,
  site: ISite,
): Promise<(reader: DigestReader) => Promise<DigestMailOptions>> {
  // The site's stored address, never the caller's host.
  const [calendarUrl, galleryUrl, manageUrl] = await Promise.all([
    getUrl(AppRoute.APP_CALENDAR, siteId),
    getUrl(AppRoute.APP_PHOTOS, siteId),
    getUrl(AppRoute.APP_MANAGE_PREFERENCES, siteId),
  ]);
  const compiler = new DigestCompilerService();
  const digest = cadence === 'monthly'
    ? await compiler.compileMonthlyDigest(siteId, referenceDate, { locale: SOURCE_LOCALE })
    : await compiler.compileWeeklyDigest(siteId, referenceDate, { locale: SOURCE_LOCALE });
  const pictures = await findPictures(digest);
  const byLocale = new Map<FamilyMailLocale, Promise<CadenceDigestPayload>>();

  return async (reader) => {
    const locale = resolveFamilyMailLocale(reader.locale);
    let translated = byLocale.get(locale);
    if (!translated) byLocale.set(locale, translated = translateDigest(digest, locale));
    return {
      ...reader, locale, cadence, digest: await translated, pictures, calendarUrl, galleryUrl, manageUrl,
      siteName: resolveDigestSiteName(site, locale, siteId),
      siteBaseUrl: new URL(calendarUrl).origin,
    };
  };
}
