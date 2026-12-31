import * as SecureStore from 'expo-secure-store';
import type { DeviceStorage } from './language';

// The phone's own store, which the app has already; its plain calls write before they return.
export const deviceStorage: DeviceStorage = {
  get: (key) => SecureStore.getItem(key),
  set: (key, value) => SecureStore.setItem(key, value),
};
