import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { initAdmin } from '@/firebase/admin';
import {
  DEFAULT_PREFERENCES,
  normalizeCadence,
  normalizePreferences,
  type NotificationPreferences,
} from '@/repositories/NotificationPreferencesRepository.utils';

export type {
  MagazineCadence,
  NotificationPreferences,
  UnifiedMagazineCadence,
} from '@/repositories/NotificationPreferencesRepository.utils';

export class NotificationPreferencesRepository {
  private readonly collection = 'notificationPreferences';

  constructor(private readonly db?: Firestore) {}

  private getDb(): Firestore {
    if (this.db) {
      return this.db;
    }
    initAdmin();
    return getFirestore();
  }

  private docRef(memberId: string) {
    return this.getDb().collection(this.collection).doc(memberId);
  }

  async get(memberId: string, siteId: string): Promise<NotificationPreferences> {
    const snap = await this.docRef(memberId).get();
    if (!snap.exists) {
      return { memberId, siteId, ...DEFAULT_PREFERENCES };
    }
    return normalizePreferences(memberId, siteId, snap.data());
  }

  async update(
    memberId: string,
    siteId: string,
    updates: Partial<Pick<NotificationPreferences, 'magazineCadence' | 'inDayRemindersEnabled'>>,
  ): Promise<NotificationPreferences> {
    const current = await this.get(memberId, siteId);
    const next = {
      memberId,
      siteId,
      magazineCadence:
        updates.magazineCadence !== undefined ? normalizeCadence(updates.magazineCadence) : current.magazineCadence,
      inDayRemindersEnabled: updates.inDayRemindersEnabled ?? current.inDayRemindersEnabled,
      updatedAt: Timestamp.now(),
    };
    await this.docRef(memberId).set(next);
    return next;
  }

  /** Removes the stored record. Until the member record is gone too, the member is back on the defaults (weekly digest, reminders on). */
  async delete(memberId: string): Promise<void> {
    await this.docRef(memberId).delete();
  }
}

export const notificationPreferencesRepository = new NotificationPreferencesRepository();
