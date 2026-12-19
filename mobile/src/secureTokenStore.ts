import * as SecureStore from 'expo-secure-store';
import type { TokenPair, TokenStore } from '@/shared/auth/session';

const KEY = 'famcircle.tokenPair';

/** The token pair lives only in the device keystore (expo-secure-store). */
export const secureTokenStore: TokenStore = {
  async load() {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as TokenPair) : null;
  },
  async save(pair) {
    await SecureStore.setItemAsync(KEY, JSON.stringify(pair));
  },
  async clear() {
    await SecureStore.deleteItemAsync(KEY);
  },
};
