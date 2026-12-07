import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const PRIMARY_APP_NAME = '[DEFAULT]';
const LINKER_APP_NAME = 'drivesphere-account-linker';

const primaryApp =
  getApps().find((a) => a.name === PRIMARY_APP_NAME) ?? initializeApp(firebaseConfig);
const linkerApp =
  getApps().find((a) => a.name === LINKER_APP_NAME) ??
  initializeApp(firebaseConfig, LINKER_APP_NAME);

export const auth = getAuth(primaryApp);
const linkerAuth = getAuth(linkerApp);

function createDriveGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/drive');
  const params: Record<string, string> = {
    prompt: 'select_account',
    include_granted_scopes: 'true',
  };
  if (loginHint) {
    params.login_hint = loginHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

let inMemoryPrimaryDriveToken: string | null = null;

export function getInMemoryPrimaryDriveToken(): string | null {
  return inMemoryPrimaryDriveToken;
}

export function clearInMemoryTokens(): void {
  inMemoryPrimaryDriveToken = null;
}

export function subscribeAuthState(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      inMemoryPrimaryDriveToken = null;
    }
    callback(user);
  });
}

export async function getFreshIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export async function signInPrimaryWithGoogle(): Promise<{
  user: User;
  idToken: string;
  accessToken: string | null;
}> {
  const provider = createDriveGoogleProvider();
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken ?? null;
  inMemoryPrimaryDriveToken = accessToken;
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
    accessToken,
  };
}

export async function connectAdditionalGoogleAccount(
  loginHint?: string
): Promise<{ accessToken: string; email: string | null }> {
  const provider = createDriveGoogleProvider(loginHint);
  const result = await signInWithPopup(linkerAuth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  const email = result.user.email;
  await signOut(linkerAuth).catch(() => {});

  if (!accessToken) {
    throw new Error('Google Drive authorization did not return an access token. Please try again.');
  }
  return { accessToken, email };
}

export async function logoutUser(): Promise<void> {
  inMemoryPrimaryDriveToken = null;
  await signOut(auth);
}
