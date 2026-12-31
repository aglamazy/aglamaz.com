import { storedLocale } from '@/utils/storedLocale';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { initAdmin } from '../firebase/admin';
import type { AnniversaryEvent, AnniversaryType } from '@/entities/Anniversary';
import { formatHebrewDisplay, formatHebrewKey, findGregorianForHebrewKeyInYear, resolveHebrewOccurrenceForMonth } from '@/utils/hebrew';
import { ConfigRepository } from '@/repositories/ConfigRepository';
import { isCalendarSystem, type CalendarSystem } from '@/utils/calendarSystems';

export function isJewishCalendarSystem(calendarSystem?: CalendarSystem | null): calendarSystem is 'jewish' {
  return calendarSystem === 'jewish';
}

export function resolveCalendarSystem(
  calendarSystem?: CalendarSystem,
  useHebrew?: boolean,
  existing?: CalendarSystem,
): CalendarSystem | undefined {
  if (isCalendarSystem(calendarSystem)) {
    return calendarSystem;
  }
  if (useHebrew === true) {
    return 'jewish';
  }
  if (useHebrew === false) {
    return 'gregorian';
  }
  return existing;
}

export function clearHebrewFields(payload: Record<string, any>) {
  payload.useHebrew = FieldValue.delete();
  payload.hebrewDate = FieldValue.delete();
  payload.hebrewKey = FieldValue.delete();
  payload.hebrewOccurrences = FieldValue.delete();
}

export class AnniversaryRepository {
  private readonly collection = 'anniversaries';
  private readonly config = new ConfigRepository();

  private getDb() {
    initAdmin();
    return getFirestore();
  }

  async create(eventData: {
    siteId: string;
    ownerId: string;
    name: string;
    description?: string;
    type: AnniversaryType;
    date: Date;
    isAnnual: boolean;
    createdBy: string;
    imageUrl?: string;
    calendarSystem?: CalendarSystem;
    useHebrew?: boolean;
    locale: string;
    honoreeMemberId?: string;
    honoreeEmail?: string;
  }): Promise<AnniversaryEvent> {
    const db = this.getDb();
    const locale = storedLocale(eventData.locale);
    const now = Timestamp.now();
    const eventDate = Timestamp.fromDate(eventData.date);
    const calendarSystem = resolveCalendarSystem(eventData.calendarSystem, eventData.useHebrew);

    // Build locales structure for the name field
    const localeData: any = {
      name: eventData.name,
      name$meta: {
        source: 'manual',
        updatedAt: now,
      }
    };

    const base: any = {
      siteId: eventData.siteId,
      ownerId: eventData.ownerId,
      name: eventData.name, // Keep for backward compatibility
      description: eventData.description || '',
      type: eventData.type,
      date: eventDate,
      month: eventData.date.getMonth(),
      day: eventData.date.getDate(),
      year: eventData.date.getFullYear(),
      isAnnual: eventData.isAnnual,
      deletedAt: null,
      imageUrl: eventData.imageUrl || '',
      locales: {
        [locale]: localeData
      },
      createdAt: now,
    };
    if (calendarSystem) {
      base.calendarSystem = calendarSystem;
    }
    // Mutually exclusive - a member link always wins over a raw email if both are somehow sent.
    if (eventData.honoreeMemberId) {
      base.honoreeMemberId = eventData.honoreeMemberId;
    } else if (eventData.honoreeEmail) {
      base.honoreeEmail = eventData.honoreeEmail;
    }
    if (isJewishCalendarSystem(calendarSystem)) {
      base.useHebrew = true;
      base.hebrewDate = formatHebrewDisplay(eventData.date);
      base.hebrewKey = formatHebrewKey(eventData.date);
      // Precompute occurrences up to horizon year
      const hebHorizonYear = await this.config.getHorizonYear(eventData.siteId);
      const startYear = eventData.date.getFullYear();
      const endYear = Math.max(hebHorizonYear, startYear);
      const occurrences: Array<{ year: number; month: number; day: number; date: any }> = [];
      for (let y = startYear; y <= endYear; y++) {
        const g = findGregorianForHebrewKeyInYear(base.hebrewKey, y);
        if (g) {
          occurrences.push({ year: y, month: g.getMonth(), day: g.getDate(), date: Timestamp.fromDate(g) });
        }
      }
      base.hebrewOccurrences = occurrences;
    }
    const ref = await db.collection(this.collection).add(base);
    const doc = await ref.get();
    return { id: doc.id, ...doc.data() } as AnniversaryEvent;
  }

  async getEventsForMonth(siteId: string, month: number, year: number, locale?: string): Promise<AnniversaryEvent[]> {
    const db = this.getDb();
    const snapshot = await db
      .collection(this.collection)
      .where('siteId', '==', siteId)
      .where('month', '==', month)
      .where('deletedAt', '==', null)
      .orderBy('day', 'asc')
      .get();
    const eventsBase = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as AnniversaryEvent[];

    // Fetch Hebrew-marked events separately (all months) and map using precomputed occurrences
    const hebSnap = await db
      .collection(this.collection)
      .where('siteId', '==', siteId)
      .where('useHebrew', '==', true)
      .where('deletedAt', '==', null)
      .get();
    const hebEventsAll = hebSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as AnniversaryEvent[];
    const hebEventsForMonth: AnniversaryEvent[] = [];
    for (const ev of hebEventsAll) {
      if (!ev.isAnnual) continue;
      const original = { originalDate: ev.date, originalMonth: ev.month, originalDay: ev.day, originalYear: ev.year };
      // Recomputed fresh from hebrewKey every call, never trusting the precomputed
      // hebrewOccurrences cache - see resolveHebrewOccurrenceForMonth's doc comment
      // (famcircle#120: a stale cache entry silently misfired "today" reminders on the
      // wrong day with nothing in the read path to catch it).
      const occ = resolveHebrewOccurrenceForMonth(ev, month, year);
      if (!occ) continue;
      // The originally-entered date is always known directly and must be visible
      // regardless of whether the lazy hebrewOccurrences horizon has reached this
      // year yet - it is occurrence zero, not something "computed on demand".
      if (ev.month === month && ev.year === year) {
        hebEventsForMonth.push({ ...ev, ...original } as any);
        continue;
      }
      hebEventsForMonth.push({
        ...ev,
        month: occ.month,
        day: occ.day,
        year: occ.year,
        date: Timestamp.fromDate(new Date(occ.year, occ.month, occ.day)),
        ...original,
      } as any);
    }

    let events = [...eventsBase.filter(e => !e.useHebrew), ...hebEventsForMonth];
    events = events.filter(e => e.isAnnual || e.year === year).sort((a, b) => a.day - b.day);

    // Apply localization if locale is specified
    if (locale) {
      const { ensureLocale, getLocalizedFields } = await import('@/services/LocalizationService');
      const localizedEvents: AnniversaryEvent[] = [];
      for (const event of events) {
        try {
          const docRef = db.collection(this.collection).doc(event.id);
          const ensured = await ensureLocale(event, docRef, locale, ['name']);
          const localized = getLocalizedFields(ensured, locale, ['name']);
          localizedEvents.push({ ...ensured, name: localized.name });
        } catch (error) {
          console.error(`[AnniversaryRepository] Failed to localize event ${event.id}:`, error);
          localizedEvents.push(event);
        }
      }
      return localizedEvents;
    }

    return events;
  }

  /**
   * Case-insensitive substring match on `name`, across every event on the site regardless
   * of month/year - powers both the calendar search box and the add-event duplicate-name
   * warning, so a family member can find an existing event before creating a near-duplicate.
   * Sites here are family-scale (dozens of events, not thousands), so a full-collection
   * fetch + in-memory filter is simpler and fine - no search infra needed.
   */
  async searchByName(siteId: string, query: string, locale?: string, limit = 8): Promise<AnniversaryEvent[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const db = this.getDb();
    const snapshot = await db
      .collection(this.collection)
      .where('siteId', '==', siteId)
      .where('deletedAt', '==', null)
      .get();
    const events = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as AnniversaryEvent[];

    const normalizedQuery = trimmed.toLowerCase();
    const matches = events
      .filter((e) => e.name?.toLowerCase().includes(normalizedQuery))
      .sort((a, b) => {
        const aPrefix = a.name.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
        const bPrefix = b.name.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
        return a.name.localeCompare(b.name);
      })
      .slice(0, limit);

    if (!locale) return matches;

    const { ensureLocale, getLocalizedFields } = await import('@/services/LocalizationService');
    const localized: AnniversaryEvent[] = [];
    for (const event of matches) {
      try {
        const docRef = db.collection(this.collection).doc(event.id);
        const ensured = await ensureLocale(event, docRef, locale, ['name']);
        const fields = getLocalizedFields(ensured, locale, ['name']);
        localized.push({ ...ensured, name: fields.name });
      } catch (error) {
        console.error(`[AnniversaryRepository] Failed to localize search result ${event.id}:`, error);
        localized.push(event);
      }
    }
    return localized;
  }

  async getById(id: string, locale?: string): Promise<AnniversaryEvent | null> {
    const db = this.getDb();
    const doc = await db.collection(this.collection).doc(id).get();
    if (!doc.exists) return null;

    const event = { id: doc.id, ...doc.data() } as AnniversaryEvent;

    // If locale is specified, ensure and apply localization
    if (locale) {
      const { ensureLocale, getLocalizedFields } = await import('@/services/LocalizationService');
      try {
        const docRef = db.collection(this.collection).doc(id);
        const ensured = await ensureLocale(event, docRef, locale, ['name']);
        const localized = getLocalizedFields(ensured, locale, ['name']);
        return { ...ensured, name: localized.name };
      } catch (error) {
        console.error(`[AnniversaryRepository] Failed to localize ${id}:`, error);
        return event;
      }
    }

    return event;
  }

  async update(id: string, updates: {
    name?: string;
    description?: string;
    type?: 'birthday' | 'death' | 'wedding';
    date?: Date;
    isAnnual?: boolean;
    imageUrl?: string;
    calendarSystem?: CalendarSystem;
    useHebrew?: boolean;
    locale?: string;
    /** undefined = leave untouched; null = clear; string = set. Setting one always clears the other (mutually exclusive). */
    honoreeMemberId?: string | null;
    honoreeEmail?: string | null;
  }): Promise<void> {
    const db = this.getDb();
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Anniversary ${id} not found`);
    }

    if (!updates.locale) {
      throw new Error('locale is required for update');
    }
    const locale = storedLocale(updates.locale);
    const data: any = {};

    // Handle localized name field
    if (updates.name !== undefined) {
      data.name = updates.name; // Keep for backward compatibility

      // Update locales structure using LocalizationService
      const docRef = db.collection(this.collection).doc(id);
      const { saveLocalizedContent } = await import('@/services/LocalizationService');
      await saveLocalizedContent(
        docRef,
        existing,
        locale,
        { name: updates.name },
        'manual',
        Timestamp.now()
      );
    }

    // Handle non-localized fields
    if (updates.type !== undefined) data.type = updates.type;
    if (updates.isAnnual !== undefined) data.isAnnual = updates.isAnnual;
    if (updates.imageUrl !== undefined) data.imageUrl = updates.imageUrl;
    if (updates.description !== undefined) data.description = updates.description;
    const existingCalendarSystem = resolveCalendarSystem((existing as any).calendarSystem, (existing as any).useHebrew, undefined);
    const nextCalendarSystem = resolveCalendarSystem(updates.calendarSystem, updates.useHebrew, existingCalendarSystem);
    if (updates.calendarSystem !== undefined) {
      data.calendarSystem = updates.calendarSystem;
    } else if (updates.useHebrew !== undefined) {
      data.calendarSystem = nextCalendarSystem;
    }
    if (updates.date) {
      const eventDate = Timestamp.fromDate(updates.date);
      data.date = eventDate;
      data.month = updates.date.getMonth();
      data.day = updates.date.getDate();
      data.year = updates.date.getFullYear();
      if (isJewishCalendarSystem(nextCalendarSystem)) {
        data.useHebrew = true;
        data.hebrewDate = formatHebrewDisplay(updates.date);
        data.hebrewKey = formatHebrewKey(updates.date);
        // Recompute occurrences up to horizon
        const hebHorizonYear = await this.config.getHorizonYear(existing.siteId);
        const startYear = updates.date.getFullYear();
        const endYear = Math.max(hebHorizonYear, startYear);
        const occurrences: Array<{ year: number; month: number; day: number; date: any }> = [];
        for (let y = startYear; y <= endYear; y++) {
          const g = findGregorianForHebrewKeyInYear(data.hebrewKey, y);
          if (g) {
            occurrences.push({ year: y, month: g.getMonth(), day: g.getDate(), date: Timestamp.fromDate(g) });
          }
        }
        data.hebrewOccurrences = occurrences;
      } else if (updates.calendarSystem !== undefined || updates.useHebrew !== undefined || (existing as any).useHebrew) {
        clearHebrewFields(data);
      }
    }
    if (updates.useHebrew !== undefined && !updates.date) {
      if (isJewishCalendarSystem(nextCalendarSystem) && existing.date) {
        const d = (existing.date as Timestamp).toDate();
        data.hebrewDate = formatHebrewDisplay(d);
        data.hebrewKey = formatHebrewKey(d);
        // compute occurrences up to horizon
        const hebHorizonYear = await this.config.getHorizonYear(existing.siteId);
        const startYear = d.getFullYear();
        const endYear = Math.max(hebHorizonYear, startYear);
        const occurrences: Array<{ year: number; month: number; day: number; date: any }> = [];
        for (let y = startYear; y <= endYear; y++) {
          const g = findGregorianForHebrewKeyInYear(data.hebrewKey, y);
          if (g) {
            occurrences.push({ year: y, month: g.getMonth(), day: g.getDate(), date: Timestamp.fromDate(g) });
          }
        }
        data.hebrewOccurrences = occurrences;
        data.useHebrew = true;
      } else if (updates.calendarSystem !== undefined || updates.useHebrew !== undefined || (existing as any).useHebrew) {
        clearHebrewFields(data);
      }
    }
    if (updates.honoreeMemberId !== undefined) {
      data.honoreeMemberId = updates.honoreeMemberId;
      data.honoreeEmail = null;
    } else if (updates.honoreeEmail !== undefined) {
      data.honoreeEmail = updates.honoreeEmail;
      data.honoreeMemberId = null;
    }

    await db.collection(this.collection).doc(id).update(data);
  }

  async delete(id: string): Promise<void> {
    const db = this.getDb();
    await db.collection(this.collection).doc(id).update({
      deletedAt: Timestamp.now(),
    });
  }

  // Ensure horizon covers the requested year; if not, extend and backfill occurrences for Hebrew events
  async ensureHebrewHorizonForYear(siteId: string, targetYear: number): Promise<void> {
    const hebHorizonYear = await this.config.getHorizonYear(siteId);
    if (targetYear <= hebHorizonYear) return;
    const db = this.getDb();
    const hebSnap = await db
      .collection(this.collection)
      .where('siteId', '==', siteId)
      .where('useHebrew', '==', true)
      .get();
    const batch = db.batch();
    const currentYear = new Date().getFullYear();
    for (const doc of hebSnap.docs) {
      const ev = { id: doc.id, ...doc.data() } as any;
      const key = ev.hebrewKey as string | undefined;
      if (!key || ev.isAnnual === false) continue;
      const existing: Array<{ year: number; month: number; day: number; date: any }> = Array.isArray(ev.hebrewOccurrences) ? ev.hebrewOccurrences : [];
      const existingYears = new Set(existing.map((o) => o.year));
      const eventYear = ev.date ? (ev.date as Timestamp).toDate().getFullYear() : currentYear;
      const start = eventYear;
      const additions: Array<{ year: number; month: number; day: number; date: any }> = [];
      for (let y = start; y <= targetYear; y++) {
        if (existingYears.has(y)) continue;
        const g = findGregorianForHebrewKeyInYear(key, y);
        if (g) additions.push({ year: y, month: g.getMonth(), day: g.getDate(), date: Timestamp.fromDate(g) });
      }
      if (additions.length > 0) {
        const ref = db.collection(this.collection).doc(ev.id);
        batch.update(ref, { hebrewOccurrences: [...existing, ...additions] });
      }
    }
    await batch.commit();
    await this.config.setHorizonYear(siteId, targetYear);
  }
}
