// Web preview only: takes the place of googleLogin.ts and never logs anybody in.
import { PreviewOnlyError } from './previewStandIn.web';

export async function signInWithGoogle(): Promise<boolean> {
  throw new PreviewOnlyError();
}

export async function signOut(): Promise<void> {}
