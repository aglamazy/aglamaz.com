// Web preview only: takes the place of secureTokenStore.ts and holds no token.
import type { TokenStore } from '@/shared/auth/session';
import { PreviewOnlyError } from './previewStandIn.web';

export const secureTokenStore: TokenStore = {
  async load() {
    return null;
  },
  async save() {
    throw new PreviewOnlyError();
  },
  async clear() {},
};
