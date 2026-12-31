// Web preview only: the language choice in the browser's storage. It never holds a login.
import type { DeviceStorage } from './language';

export const deviceStorage: DeviceStorage = {
  get: (key) => window.localStorage.getItem(key),
  set: (key, value) => window.localStorage.setItem(key, value),
};
