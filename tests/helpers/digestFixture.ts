// Made-up digest data for the digest tests.
import type { DigestCadence } from '../../src/repositories/DigestSendRepository';
import type { CadenceDigestPayload, DigestEventWithPhotos } from '../../src/services/DigestCompilerService';
import type { DigestMailOptions } from '../../src/services/DigestMailTemplates';

export const ORIGIN = 'https://family.example.test';

export function digestEvent(
  id: string, type: string, name: string, [year, month, day]: [number, number, number],
  rest: { description?: string; photoUrls?: string[]; isPublic?: boolean } = {},
): DigestEventWithPhotos {
  return {
    event: { id, siteId: 'site-a', ownerId: 'o', name, type, year, month, day, isAnnual: true, date: null, createdAt: null, description: rest.description } as any,
    photoUrls: rest.photoUrls ?? [],
    blessingPageSlug: `${id}-page`,
    blessingPageIsPublic: rest.isPublic ?? false,
  };
}

export function digestPhoto(id: string, description?: string) {
  return {
    id, siteId: 'site-a', createdBy: 'u', description, createdAt: null, deletedAt: null,
    date: { toDate: () => new Date(2026, 11, 20) }, imagesWithDimensions: [{ url: `stored:${id}`, width: 5000, height: 3000 }],
  } as any;
}

/** A week or month around 1 January 2027: one past event, two coming months. */
export function digestPayload(rest: Partial<CadenceDigestPayload> = {}): CadenceDigestPayload {
  return {
    siteId: 'site-a',
    pastRange: { startDate: new Date(2026, 11, 25), endDate: new Date(2027, 0, 1) },
    comingRange: { startDate: new Date(2027, 0, 1), endDate: new Date(2027, 1, 1) },
    pastEvents: [digestEvent('sarah', 'death', 'Sarah', [2026, 11, 28], { description: 'A quiet visit.', photoUrls: ['stored:sarah'] })],
    comingEvents: [
      digestEvent('moshe', 'birthday', 'Moshe', [2027, 0, 5], { photoUrls: ['stored:lost', 'stored:moshe'] }),
      digestEvent('dan', 'wedding', 'Dan & Mira', [2027, 1, 1]),
    ],
    photos: [digestPhoto('sea', 'At the sea'), digestPhoto('garden')],
    ...rest,
  };
}

export const EMPTY = { pastEvents: [], comingEvents: [], photos: [] };

export function picturesOf(...ids: string[]) {
  return new Map(ids.map((id) => [`stored:${id}`, { url: `https://store.example.test/${id}_400x400.jpg`, width: 400, height: 240 }]));
}

export function digestOptions(cadence: DigestCadence, locale: string, rest: Partial<DigestMailOptions> = {}): DigestMailOptions {
  return {
    to: 'member@example.test', siteName: 'Example Family', siteBaseUrl: ORIGIN, locale, cadence,
    digest: digestPayload(), pictures: picturesOf('sarah', 'moshe', 'sea', 'garden'), recipientName: 'Dana',
    calendarUrl: `${ORIGIN}/app/calendar`, galleryUrl: `${ORIGIN}/app/photos`, manageUrl: `${ORIGIN}/app/manage-preferences`,
    readOnlyToken: 'entry', emailTrackingClickToken: 'count',
    ...rest,
  };
}
