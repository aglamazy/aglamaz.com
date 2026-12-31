// Web preview only: React Native's direction switch does nothing in a browser. This one behaves as on
// the phone: forceRTL counts from the next start on, and until then the page stays as it is.
import type { DirectionManager } from './language';

const KEY = 'famcircle.preview.rtl';
const isRTL = window.localStorage.getItem(KEY) === 'true';
document.documentElement.dir = isRTL ? 'rtl' : 'ltr';

export const direction: DirectionManager = {
  isRTL,
  allowRTL() {},
  forceRTL(force) {
    window.localStorage.setItem(KEY, String(force));
  },
};
