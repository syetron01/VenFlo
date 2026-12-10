import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';

const firebaseMocks = vi.hoisted(() => ({
  isFirebaseConfigured: true,
  firebaseSignIn: vi.fn(),
  firebaseSignUp: vi.fn(),
  firebaseResetPassword: vi.fn(),
  firebaseSignOut: vi.fn(() => Promise.resolve()),
  getFreshFirebaseToken: vi.fn(),
}));

vi.mock('../../config/firebase', () => firebaseMocks);
vi.mock('../../api/endpoints', () => ({
  authApi: {
    login: vi.fn(),
    devLogin: vi.fn(),
    register: vi.fn(),
    verify2FA: vi.fn(),
  },
  legalApi: {
    getDocuments: vi.fn(() => Promise.resolve({})),
  },
  adminApi: {},
}));

import authReducer, { registerUser } from '../../store/authSlice';
import { authApi } from '../../api/endpoints';
import { getAuthToken, setToken, setTokenProvider } from '../../api/client';
import Login from './Login';
import Register from './Register';
import { ProtectedRoute, PublicRoute } from './RouteGuards';

const planner = { User_ID: 1, User_Type: 'planner', User_Email: 'planner@venflo.com' };
const admin = { User_ID: 3, User_Type: 'admin', User_Email: 'admin@venflo.com' };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  setTokenProvider(null);
  firebaseMocks.isFirebaseConfigured = true;
});

function mount(path = '/login') {
  const store = configureStore({ reducer: { auth: authReducer } });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
          <Route path="/planner" element={<ProtectedRoute requiredRole="planner"><h1>Planner workspace</h1></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute requiredRole="admin"><h1>Admin workspace</h1></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  return store;
}

it('demo account chips populate demo credentials without bypassing authentication', () => {
  mount('/login');
  fireEvent.click(screen.getByRole('button', { name: /Maria Santos/i }));
  expect(screen.getByLabelText('Email')).toHaveValue('planner@venflo.com');
  expect(screen.getByLabelText('Password')).toHaveValue('password123');

  fireEvent.click(screen.getByRole('button', { name: /System Admin/i }));
  expect(screen.getByLabelText('Email')).toHaveValue('admin@venflo.com');
  expect(screen.getByLabelText('Password')).toHaveValue('');
});

it('signs in planners via Firebase ID token and stores firebase auth mode', async () => {
  firebaseMocks.firebaseSignIn.mockResolvedValue({ idToken: 'fb-id-token-1', user: { uid: 'firebase-uid-maria' } });
  authApi.login.mockResolvedValue({ token: 'fb-id-token-1', requires_2fa: false, user: planner });

  mount('/login');
  fireEvent.click(screen.getByRole('button', { name: /Maria Santos/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Log in', exact: true }));

  expect(await screen.findByText('Planner workspace')).toBeInTheDocument();
  expect(firebaseMocks.firebaseSignIn).toHaveBeenCalledWith('planner@venflo.com', 'password123', { remember: false });
  expect(authApi.login).toHaveBeenCalledWith({ idToken: 'fb-id-token-1' });
  expect(sessionStorage.getItem('venflo_auth_mode')).toBe('firebase');
});

it('requires clock 2FA after Firebase sign-in for admin accounts', async () => {
  firebaseMocks.firebaseSignIn.mockResolvedValue({ idToken: 'admin-fb-tok', user: { uid: 'firebase-uid-admin' } });
  authApi.login.mockResolvedValue({ requires_2fa: true, challenge_token: 'chal-fb', user: admin });
  authApi.verify2FA.mockResolvedValue({ token: 'admin-session-jwt', user: admin });

  mount('/login');
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@venflo.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'VenFloAdmin!2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in', exact: true }));

  expect(await screen.findByRole('heading', { name: 'Verify your identity' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '3563' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));

  expect(await screen.findByText('Admin workspace')).toBeInTheDocument();
  expect(sessionStorage.getItem('venflo_token')).toBe('admin-session-jwt');
  expect(sessionStorage.getItem('venflo_auth_mode')).toBe('session');
});

it('keeps the 2FA modal open and displays the error when /auth/2fa/verify returns 401', async () => {
  firebaseMocks.firebaseSignIn.mockResolvedValue({ idToken: 'admin-fb-tok', user: { uid: 'firebase-uid-admin' } });
  authApi.login.mockResolvedValue({ requires_2fa: true, challenge_token: 'chal-fb', user: admin });
  authApi.verify2FA.mockRejectedValue(new Error('That code is incorrect or has expired.'));

  mount('/login');
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@venflo.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'VenFloAdmin!2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in', exact: true }));

  expect(await screen.findByRole('heading', { name: 'Verify your identity' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '111111' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('That code is incorrect or has expired.');
  expect(screen.getByRole('heading', { name: 'Verify your identity' })).toBeInTheDocument();
});

it('rolls back orphaned Firebase Auth user if backend registration fails', async () => {
  const deleteMock = vi.fn(() => Promise.resolve());
  firebaseMocks.firebaseSignUp.mockResolvedValue({
    idToken: 'signup-tok',
    user: { uid: 'fb-new-99', delete: deleteMock },
  });
  authApi.register.mockRejectedValue(new Error('Email already registered'));

  const store = configureStore({ reducer: { auth: authReducer } });
  const result = await store.dispatch(
    registerUser({ firstName: 'Ana', lastName: 'Lim', email: 'ana@venflo.com', password: 'Password123!' })
  );

  expect(result.meta.requestStatus).toBe('rejected');
  expect(result.payload).toBe('Email already registered');
  expect(deleteMock).toHaveBeenCalledTimes(1);
});

it('redirects to login instead of signing in after creating a new account', async () => {
  firebaseMocks.firebaseSignUp.mockResolvedValue({
    idToken: 'signup-tok',
    user: { uid: 'fb-new-100', delete: vi.fn() },
  });
  authApi.register.mockResolvedValue({
    User_ID: 100,
    User_Type: 'planner',
    User_Email: 'ana@venflo.com',
  });

  const store = mount('/register');
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Ana' } });
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Lim' } });
  fireEvent.change(screen.getByLabelText(/Middle initial/i), { target: { value: 'm' } });
  fireEvent.change(screen.getByLabelText(/Suffix/i), { target: { value: 'Jr.' } });
  fireEvent.change(screen.getByLabelText('Work email'), { target: { value: 'ana@venflo.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Password123!' } });
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Password123!' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  expect(await screen.findByText('Account created')).toBeInTheDocument();
  expect(authApi.register).toHaveBeenCalledWith(expect.objectContaining({
    firstName: 'Ana M.',
    lastName: 'Lim Jr.',
    email: 'ana@venflo.com',
  }));
  expect(screen.getByLabelText('Email')).toHaveValue('ana@venflo.com');
  expect(screen.queryByText('Planner workspace')).toBeNull();
  expect(store.getState().auth.isAuthenticated).toBe(false);
  expect(sessionStorage.getItem('venflo_token')).toBeNull();
  expect(localStorage.getItem('venflo_token')).toBeNull();
  expect(firebaseMocks.firebaseSignOut).toHaveBeenCalled();
});

it('sends a Firebase password reset email from Forgot password', async () => {
  firebaseMocks.firebaseResetPassword.mockResolvedValue();
  mount('/login');
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'planner@venflo.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
  fireEvent.click(screen.getByRole('button', { name: 'Send reset email' }));

  await waitFor(() => expect(firebaseMocks.firebaseResetPassword).toHaveBeenCalledWith('planner@venflo.com'));
  expect(await screen.findByText(/password reset link has been sent/i)).toBeInTheDocument();
});

it('refreshes Firebase ID tokens dynamically only when auth mode is firebase', async () => {
  setTokenProvider(async () => 'refreshed-fb-token');

  setToken('old-fb-token', { remember: true, mode: 'firebase' });
  expect(await getAuthToken()).toBe('refreshed-fb-token');

  setToken('admin-session-jwt', { remember: true, mode: 'session' });
  expect(await getAuthToken()).toBe('admin-session-jwt');
});

it('shows alert and inline password error on wrong Firebase password and clears when editing', async () => {
  firebaseMocks.firebaseSignIn.mockRejectedValue(new Error('Incorrect email or password.'));

  mount('/login');
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'planner@venflo.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in', exact: true }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
  const passwordInput = screen.getByLabelText('Password');
  expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
  expect(passwordInput).toHaveFocus();
  expect(screen.getByText(/Check your password, or use Forgot password below\./i)).toBeInTheDocument();

  fireEvent.change(passwordInput, { target: { value: 'password123' } });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(passwordInput).not.toHaveAttribute('aria-invalid');
});

it('sanitizes invalid characters and blocks invalid emails on registration', async () => {
  mount('/register');

  const emailInput = screen.getByLabelText('Work email');
  fireEvent.change(emailInput, { target: { value: 'ana lim@venflo.c' } });
  expect(emailInput).toHaveValue('analim@venflo.c');

  fireEvent.blur(emailInput);
  expect(screen.getByText('That is not a valid email address.')).toBeInTheDocument();
  expect(emailInput).toHaveAttribute('aria-invalid', 'true');

  fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Ana' } });
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Lim' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Password123!' } });
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Password123!' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  expect(authApi.register).not.toHaveBeenCalled();

  fireEvent.change(emailInput, { target: { value: 'ana..lim@venflo.com' } });
  expect(screen.getByText('That is not a valid email address.')).toBeInTheDocument();

  fireEvent.change(emailInput, { target: { value: 'ana.lim@venflo.com' } });
  expect(screen.queryByText('That is not a valid email address.')).toBeNull();
  expect(emailInput).not.toHaveAttribute('aria-invalid');
});
