const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { configureStore } = require('@reduxjs/toolkit');

function load(file, imports = {}, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(
    code,
    {
      exports,
      console,
      Error,
      Promise,
      Set,
      ...globals,
      require: (name) => {
        if (!(name in imports)) return require(name);
        const value = imports[name];
        return value && 'default' in value ? { __esModule: true, ...value } : value;
      },
    }
  );
  return exports;
}

test('mobile authSlice signs in via Firebase ID token and cleans up failed signup', async () => {
  const stored = new Map();
  let deleted = false;
  const calls = [];

  const firebaseStub = {
    isFirebaseConfigured: true,
    firebaseSignIn: async (email, password) => {
      calls.push(['signIn', email, password]);
      return { idToken: 'mobile-fb-id-token', user: { uid: 'firebase-uid-maria' } };
    },
    firebaseSignUp: async (email, password, displayName) => {
      calls.push(['signUp', email, password, displayName]);
      return {
        idToken: 'mobile-signup-tok',
        user: { uid: 'fb-mobile-new', delete: async () => { deleted = true; } },
      };
    },
    firebaseSignOut: async () => {},
  };

  const clientStub = {
    setToken: async (token, mode) => {
      stored.set('token', token);
      stored.set('mode', mode);
    },
    clearToken: async () => {
      stored.clear();
    },
  };

  const apiStub = {
    authApi: {
      login: async ({ idToken }) => {
        calls.push(['apiLogin', idToken]);
        return {
          token: idToken,
          requires_2fa: false,
          user: { User_ID: 1, User_Email: 'planner@venflo.com', User_Type: 'planner' },
        };
      },
      register: async () => {
        throw new Error('Email already registered');
      },
    },
  };

  const slice = load('src/store/authSlice.ts', {
    '../api/endpoints': apiStub,
    '../api/client': clientStub,
    '../config/firebase': firebaseStub,
  });

  const store = configureStore({ reducer: { auth: slice.default } });
  await store.dispatch(slice.loginUser({ email: 'planner@venflo.com', password: 'password123' })).unwrap();

  assert.equal(store.getState().auth.isAuthenticated, true);
  assert.equal(stored.get('token'), 'mobile-fb-id-token');
  assert.equal(stored.get('mode'), 'firebase');
  assert.deepEqual(calls[0], ['signIn', 'planner@venflo.com', 'password123']);
  assert.deepEqual(calls[1], ['apiLogin', 'mobile-fb-id-token']);

  const regRes = await store.dispatch(
    slice.registerUser({ firstName: 'Ana', lastName: 'Lim', email: 'ana@venflo.com', password: 'Password123!' })
  );
  assert.equal(regRes.meta.requestStatus, 'rejected');
  assert.equal(deleted, true);
});

test('mobile authSlice keeps user signed out and clears token after registration', async () => {
  const stored = new Map([['token', 'stale'], ['mode', 'session']]);
  let signedOut = 0;

  const firebaseStub = {
    isFirebaseConfigured: true,
    firebaseSignIn: async () => ({ idToken: 'unused', user: { uid: 'u1' } }),
    firebaseSignUp: async () => ({
      idToken: 'signup-tok',
      user: { uid: 'fb-new-mobile', delete: async () => {} },
    }),
    firebaseSignOut: async () => { signedOut += 1; },
  };

  const clientStub = {
    setToken: async (token, mode) => {
      stored.set('token', token);
      stored.set('mode', mode);
    },
    clearToken: async () => {
      stored.clear();
    },
  };

  const apiStub = {
    authApi: {
      register: async () => ({
        User_ID: 42,
        User_Email: 'new@venflo.com',
        User_Type: 'planner',
      }),
    },
  };

  const slice = load('src/store/authSlice.ts', {
    '../api/endpoints': apiStub,
    '../api/client': clientStub,
    '../config/firebase': firebaseStub,
  });

  const store = configureStore({ reducer: { auth: slice.default } });
  const result = await store.dispatch(
    slice.registerUser({ firstName: 'New', lastName: 'User', email: 'new@venflo.com', password: 'Password123!' })
  ).unwrap();

  assert.equal(result.User_Email, 'new@venflo.com');
  assert.equal(store.getState().auth.isAuthenticated, false);
  assert.equal(store.getState().auth.currentUser, null);
  assert.equal(stored.size, 0);
  assert.equal(signedOut, 1);
});

test('mobile client refreshes Firebase ID token only when auth mode is firebase', async () => {
  const storeMap = new Map();
  const client = load('src/api/client.ts', {
    'expo-secure-store': {
      getItemAsync: async (k) => storeMap.get(k) ?? null,
      setItemAsync: async (k, v) => { storeMap.set(k, v); },
      deleteItemAsync: async (k) => { storeMap.delete(k); },
    },
    'expo-file-system': { File: class {}, Paths: { cache: '' } },
    'expo/fetch': { fetch: async () => ({}) },
    './config': { API_BASE: 'http://localhost:8000' },
    '../utils/debugLog': {
      logDebug: () => {},
      logErrorAndShip: () => {},
      registerDebugTokenReader: () => {},
    },
  });

  client.setTokenProvider(async () => 'fresh-mobile-fb-token');
  await client.setToken('stale-fb-token', 'firebase');
  assert.equal(await client.getAuthToken(), 'fresh-mobile-fb-token');

  await client.setToken('dev-uid-123', 'session');
  assert.equal(await client.getAuthToken(), 'dev-uid-123');
});

test('mobile formatFirebaseAuthError maps wrong-password and credential errors clearly', async () => {
  const mod = load(
    'src/config/firebase.ts',
    {
      'firebase/app': { getApp: () => ({}), getApps: () => [], initializeApp: () => ({}) },
      'firebase/auth': {
        createUserWithEmailAndPassword: async () => ({}),
        getAuth: () => ({}),
        sendPasswordResetEmail: async () => {},
        signInWithEmailAndPassword: async () => {
          const err = new Error('Firebase: Error (auth/invalid-credential).');
          err.code = 'auth/invalid-credential';
          throw err;
        },
        signOut: async () => {},
        updateProfile: async () => {},
      },
    },
    { process: { env: { EXPO_PUBLIC_FIREBASE_API_KEY: 'k', EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'd', EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'p' } } }
  );

  assert.equal(mod.formatFirebaseAuthError({ code: 'auth/wrong-password' }), 'Incorrect email or password.');
  assert.equal(mod.formatFirebaseAuthError({ code: 'auth/invalid-credential' }), 'Incorrect email or password.');
  assert.equal(mod.formatFirebaseAuthError({ message: 'INVALID_LOGIN_CREDENTIALS' }), 'Incorrect email or password.');
  await assert.rejects(() => mod.firebaseSignIn('planner@venflo.com', 'wrongpass'), /Incorrect email or password\./);
});

test('mobile emailValidation sanitizes disallowed characters and rejects invalid emails', () => {
  const emailValidation = load('src/utils/emailValidation.ts');

  assert.equal(emailValidation.sanitizeEmailInput(' ana lim@venflo.com '), 'analim@venflo.com');
  assert.equal(emailValidation.isValidEmail('ana.lim+work@venflo.com'), true);
  assert.equal(emailValidation.isValidEmail('a@b.c'), false);
  assert.equal(emailValidation.isValidEmail('user@domain.123'), false);
  assert.equal(emailValidation.isValidEmail('user..name@example.com'), false);
  assert.equal(emailValidation.isValidEmail('user@-example.com'), false);
  assert.equal(emailValidation.getEmailValidationError(''), 'Enter your email address.');
});
