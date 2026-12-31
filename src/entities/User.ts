import { apiFetchSilent } from '@/utils/apiFetch';
export type { IUser } from '@/shared/entities/User';
import type { IUser } from '@/shared/entities/User';

/** Web-only endpoint adapter; the user entity itself lives in shared. */
export class User {
  static async me(): Promise<IUser | null> {
    try {
      return await apiFetchSilent<IUser>('/api/auth/me');
    } catch {
      return null;
    }
  }
}
