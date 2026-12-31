// Google login (Agla 180963): native Google sign-in (EAS build, not Expo Go), then a Firebase
// credential on an in-memory auth instance, then the FamCircle token pair from the server.
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { getApps, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, inMemoryPersistence, initializeAuth, signInWithCredential, type Auth } from 'firebase/auth';
import { createMobileAuth } from '@/shared/auth/session';
import { appConfig } from './config';
import { secureTokenStore } from './secureTokenStore';

let auth: Auth | null = null;

function firebaseAuth(): Auth {
  if (auth) return auth;
  const app = getApps()[0] ?? initializeApp(appConfig().firebase);
  auth = initializeAuth(app, { persistence: inMemoryPersistence });
  return auth;
}

/** Returns false when the user cancelled the Google screen. */
export async function signInWithGoogle(): Promise<boolean> {
  const config = appConfig();
  GoogleSignin.configure({ webClientId: config.googleWebClientId });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const result = await GoogleSignin.signIn();
  if (!isSuccessResponse(result)) return false;
  const googleIdToken = result.data.idToken;
  if (!googleIdToken) throw new Error('Google sign-in returned no ID token (check webClientId)');

  const credential = GoogleAuthProvider.credential(googleIdToken);
  const { user } = await signInWithCredential(firebaseAuth(), credential);
  const firebaseIdToken = await user.getIdToken();

  const pair = await createMobileAuth({ baseUrl: config.apiBaseUrl }).loginWithIdToken(firebaseIdToken);
  await secureTokenStore.save(pair);
  return true;
}

export async function signOut(): Promise<void> {
  await secureTokenStore.clear();
  await GoogleSignin.signOut();
  await firebaseAuth().signOut();
}
