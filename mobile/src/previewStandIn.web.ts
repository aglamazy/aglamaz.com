// The browser preview (npm run preview) has no Google sign-in and no device keystore. Metro takes
// the .web.ts files for the web build only, so the phone app holds none of this.

/** Stands in every web bundle and in no phone bundle; tests and the row's check look for it. */
export const PREVIEW_STAND_IN = 'famcircle-web-preview-stand-in';

/** Login works only on the phone: the screen shows this text under the button. */
export class PreviewOnlyError extends Error {
  constructor() {
    super('זו תצוגה מקדימה בדפדפן. ההתחברות עובדת רק בטלפון.');
    this.name = PREVIEW_STAND_IN;
  }
}
