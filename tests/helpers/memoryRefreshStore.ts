// In-memory stand-in for RefreshTokenRepository (famcircle#207 tests). It runs the same
// decideRefreshUse rule as the Firestore transaction, and does its read-decide-write with
// no await in between, which gives the same one-winner guarantee as that transaction.
import { decideRefreshUse, RefreshTokenRecord, RefreshTokenUse } from '../../src/repositories/RefreshTokenRepository';

export class MemoryRefreshStore {
  readonly records = new Map<string, RefreshTokenRecord>();
  nowMs = Date.now();

  async put(jti: string, userId: string): Promise<void> {
    this.records.set(jti, { userId, state: 'active' });
  }

  async consume(jti: string, userId: string, graceMs: number): Promise<RefreshTokenUse> {
    const record = this.records.get(jti) ?? null;
    const use = decideRefreshUse(record, userId, this.nowMs, graceMs);
    if (use === 'fresh') this.records.set(jti, { ...record!, state: 'used', usedAtMs: this.nowMs });
    if (use === 'reused') this.revokeAllSync(userId);
    return use;
  }

  async revoke(jti: string): Promise<void> {
    const record = this.records.get(jti);
    if (record) this.records.set(jti, { ...record, state: 'revoked' });
  }

  async revokeAll(userId: string): Promise<void> {
    this.revokeAllSync(userId);
  }

  private revokeAllSync(userId: string): void {
    for (const [jti, record] of this.records) {
      if (record.userId === userId) this.records.set(jti, { ...record, state: 'revoked' });
    }
  }
}
