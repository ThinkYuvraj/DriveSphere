import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import { doc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';

const PRIMARY_APP_NAME = '[DEFAULT]';
const LINKER_APP_NAME = 'drivesphere-account-linker';

const primaryApp =
  getApps().find((a) => a.name === PRIMARY_APP_NAME) ?? initializeApp(firebaseConfig);
const linkerApp =
  getApps().find((a) => a.name === LINKER_APP_NAME) ??
  initializeApp(firebaseConfig, LINKER_APP_NAME);

export const auth = getAuth(primaryApp);
export const firestore = getFirestore(primaryApp);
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
let recaptchaVerifierInstance: RecaptchaVerifier | null = null;

export function getInMemoryPrimaryDriveToken(): string | null {
  return inMemoryPrimaryDriveToken;
}

export function clearInMemoryTokens(): void {
  inMemoryPrimaryDriveToken = null;
}

export async function syncUserProfileToFirestore(user: User): Promise<void> {
  try {
    await setDoc(
      doc(firestore, 'users', user.uid),
      {
        uid: user.uid,
        email: user.email ?? null,
        phoneNumber: user.phoneNumber ?? null,
        displayName: user.displayName ?? null,
        photoURL: user.photoURL ?? null,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    // Non-blocking if Firestore database or rules aren't provisioned/deployed yet
    console.warn('Firestore user profile sync skipped:', err);
  }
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

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName?.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  await syncUserProfileToFirestore(cred.user);
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await syncUserProfileToFirestore(cred.user);
  return cred.user;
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
  await syncUserProfileToFirestore(result.user);
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
    accessToken,
  };
}

export async function sendPhoneOtp(
  phoneNumber: string,
  containerId = 'recaptcha-container'
): Promise<ConfirmationResult> {
  if (recaptchaVerifierInstance) {
    recaptchaVerifierInstance.clear();
    recaptchaVerifierInstance = null;
  }
  recaptchaVerifierInstance = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });
  return signInWithPhoneNumber(auth, phoneNumber, recaptchaVerifierInstance);
}

export async function verifyPhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<User> {
  const result = await confirmationResult.confirm(otpCode);
  await syncUserProfileToFirestore(result.user);
  return result.user;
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
  if (recaptchaVerifierInstance) {
    recaptchaVerifierInstance.clear();
    recaptchaVerifierInstance = null;
  }
  await signOut(auth);
}
