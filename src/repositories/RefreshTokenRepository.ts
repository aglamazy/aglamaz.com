import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { initAdmin } from '@/firebase/admin';

export type RefreshTokenUse = 'fresh' | 'grace' | 'reused' | 'missing';
export type RefreshTokenState = 'active' | 'used' | 'revoked';

/** What the store holds per jti (famcircle#207). The token itself is never stored. */
export interface RefreshTokenRecord {
  userId: string;
  state: RefreshTokenState;
  usedAtMs?: number;
}

/**
 * Pure decision for presenting a refresh jti (famcircle#207 items 2, 3, 10). Shared by the
 * Firestore transaction below and the unit tests' in-memory store, so the tests exercise
 * the same rule production runs.
 */
export function decideRefreshUse(
  record: RefreshTokenRecord | null,
  userId: string,
  nowMs: number,
  graceMs: number,
): RefreshTokenUse {
  if (!record || record.userId !== userId || record.state === 'revoked') return 'missing';
  if (record.state === 'used') {
    if (record.usedAtMs === undefined) return 'reused';
    return nowMs - record.usedAtMs <= graceMs ? 'grace' : 'reused';
  }
  return 'fresh';
}

const FIRESTORE_BATCH_LIMIT = 500;

/** Server-only, persistent refresh-token state; reached only through firebase-admin. */
export class RefreshTokenRepository {
  private readonly collection = 'refreshTokens';

  private db() {
    initAdmin();
    return getFirestore();
  }

  async put(jti: string, userId: string, expiresAt: Date): Promise<void> {
    await this.db().collection(this.collection).doc(jti).set({
      userId,
      expiresAt: Timestamp.fromDate(expiresAt),
      state: 'active',
    });
  }

  /** Marks a fresh jti used in a transaction, so two concurrent rotations cannot both pass. */
  async consume(jti: string, userId: string, graceMs: number): Promise<RefreshTokenUse> {
    const db = this.db();
    const col = db.collection(this.collection);
    return db.runTransaction(async (tx) => {
      const ref = col.doc(jti);
      const snap = await tx.get(ref);
      const data = snap.exists ? snap.data() : undefined;
      const record: RefreshTokenRecord | null = data
        ? { userId: data.userId, state: data.state, usedAtMs: (data.usedAt as Timestamp | undefined)?.toMillis() }
        : null;
      const nowMs = Date.now();
      const use = decideRefreshUse(record, userId, nowMs, graceMs);
      if (use === 'reused') {
        const all = await tx.get(col.where('userId', '==', userId));
        all.docs.forEach((doc) => tx.update(doc.ref, { state: 'revoked', revokedAt: FieldValue.serverTimestamp() }));
      } else if (use === 'fresh') {
        tx.update(ref, { state: 'used', usedAt: Timestamp.fromMillis(nowMs) });
      }
      return use;
    });
  }

  async revoke(jti: string): Promise<void> {
    // merge, not update: logging out with a token the store never held must not throw.
    await this.db()
      .collection(this.collection)
      .doc(jti)
      .set({ state: 'revoked', revokedAt: FieldValue.serverTimestamp() }, { merge: true });
  }

  async revokeAll(userId: string): Promise<void> {
    const docs = (await this.db().collection(this.collection).where('userId', '==', userId).get()).docs;
    await this.inBatches(docs.map((d) => d.ref), (batch, ref) =>
      batch.update(ref, { state: 'revoked', revokedAt: FieldValue.serverTimestamp() }),
    );
  }

  /** Count of expired entries; deletes them unless dryRun. Single-field filter on expiresAt. */
  async deleteExpired(now = new Date(), dryRun = false): Promise<number> {
    const docs = (
      await this.db().collection(this.collection).where('expiresAt', '<=', Timestamp.fromDate(now)).get()
    ).docs;
    if (!dryRun) await this.inBatches(docs.map((d) => d.ref), (batch, ref) => batch.delete(ref));
    return docs.length;
  }

  private async inBatches(
    refs: FirebaseFirestore.DocumentReference[],
    op: (batch: FirebaseFirestore.WriteBatch, ref: FirebaseFirestore.DocumentReference) => void,
  ): Promise<void> {
    for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
      const batch = this.db().batch();
      refs.slice(i, i + FIRESTORE_BATCH_LIMIT).forEach((ref) => op(batch, ref));
      await batch.commit();
    }
  }
}
