import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import {
  EmailAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

let cachedAuth = null;
let analyticsInitStarted = false;

export function getFirebaseApp() {
  if (!isFirebaseConfigured) return null;
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

export function getFirebaseAuth() {
  if (!isFirebaseConfigured) return null;
  if (cachedAuth) return cachedAuth;
  const app = getFirebaseApp();
  cachedAuth = getAuth(app);
  if (!analyticsInitStarted && typeof window !== 'undefined' && firebaseConfig.measurementId) {
    analyticsInitStarted = true;
    isAnalyticsSupported()
      .then((supported) => {
        if (supported) getAnalytics(app);
      })
      .catch(() => {});
  }
  return cachedAuth;
}

export function formatFirebaseAuthError(err) {
  const code = err?.code || '';
  const rawMessage = err?.message || '';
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
    case 'auth/requires-recent-login':
      return 'Please sign out and sign in again before changing your password.';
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

export async function firebaseSignIn(email, password, { remember = true } = {}) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase is not configured.');
  try {
    await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const idToken = await cred.user.getIdToken();
    return { user: cred.user, idToken };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function firebaseSignUp(email, password, displayName = '') {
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

export async function firebaseResetPassword(email) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase is not configured.');
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function firebaseChangePassword(currentPassword, newPassword) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase is not configured.');
  const user = auth.currentUser;
  if (!user?.email) {
    throw new Error('Your sign-in session has expired. Please sign out and sign in again.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  } catch (err) {
    const code = err?.code || '';
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/invalid-login-credentials' ||
      /INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD/i.test(err?.message || '')
    ) {
      throw new Error('Current password is incorrect.');
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function firebaseRequestEmailChange(currentPassword, newEmail) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase is not configured.');
  const user = auth.currentUser;
  if (!user?.email) {
    throw new Error('Your sign-in session has expired. Please sign out and sign in again.');
  }
  const targetEmail = String(newEmail || '').trim();
  if (!targetEmail || !targetEmail.includes('@')) {
    throw new Error('Enter a valid email address.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await verifyBeforeUpdateEmail(user, targetEmail);
  } catch (err) {
    const code = err?.code || '';
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/invalid-login-credentials' ||
      /INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD/i.test(err?.message || '')
    ) {
      throw new Error('Current password is incorrect.');
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function firebaseSignOut() {
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth);
}

export async function getFreshFirebaseToken() {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}
