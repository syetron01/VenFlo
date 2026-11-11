import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

let cachedAuth: Auth | null = null;

export function getFirebaseAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  if (cachedAuth) return cachedAuth;
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code || '';
  const rawMessage = (err as Error | null)?.message || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/missing-password':
      return 'Enter your password.';
    case 'auth/missing-email':
    case 'auth/invalid-email':
      return 'That is not a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your VenFlo administrator.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Please wait a moment or reset your password.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is disabled for this Firebase project.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase. Check your connection and try again.';
    default:
      if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|auth\/invalid-credential/i.test(rawMessage)) {
        return 'Incorrect email or password.';
      }
      return rawMessage || 'Authentication failed. Please try again.';
  }
}

export async function firebaseSignIn(
  email: string,
  password: string
): Promise<{ user: FirebaseUser; idToken: string }> {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase is not configured.');
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const idToken = await cred.user.getIdToken();
    return { user: cred.user, idToken };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function firebaseSignUp(
  email: string,
  password: string,
  displayName = ''
): Promise<{ user: FirebaseUser; idToken: string }> {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase is not configured.');
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName) {
      await updateProfile(cred.user, { displayName });
    }
    const idToken = await cred.user.getIdToken();
    return { user: cred.user, idToken };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function firebaseResetPassword(email: string): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase is not configured.');
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function firebaseSignOut(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth);
}

export async function getFreshFirebaseToken(): Promise<string | null> {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  if (typeof (auth as unknown as { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
    await (auth as unknown as { authStateReady: () => Promise<void> }).authStateReady();
  }
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}
