import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import authReducer from '../../store/authSlice';
import { authApi } from '../../api/endpoints';
import Login from './Login';
import TwoFA from './TwoFA';
import { ProtectedRoute, PublicRoute } from './RouteGuards';

vi.mock('../../config/firebase', () => ({
  isFirebaseConfigured: false,
  firebaseSignIn: vi.fn(),
  firebaseSignUp: vi.fn(),
  firebaseResetPassword: vi.fn(),
  firebaseSignOut: vi.fn(() => Promise.resolve()),
  getFreshFirebaseToken: vi.fn(),
}));
vi.mock('../../api/endpoints', () => ({
  authApi: { devLogin: vi.fn(), verify2FA: vi.fn() },
  adminApi: {},
}));

const admin = { User_ID: 7, User_Type: 'admin', User_Email: 'admin@example.com' };
const planner = { User_ID: 8, User_Type: 'planner', User_Email: 'planner@example.com' };

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); });
const initial = () => authReducer(undefined, { type: 'init' });

function mount(path = '/login', auth = initial()) {
  const store = configureStore({ reducer: { auth: authReducer }, preloadedState: { auth } });
  render(<Provider store={store}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
    <Route path="/2fa" element={<TwoFA />} />
    <Route path="/admin/*" element={<ProtectedRoute requiredRole="admin"><h1>Admin workspace</h1></ProtectedRoute>} />
    <Route path="/planner" element={<ProtectedRoute requiredRole="planner"><h1>Planner workspace</h1></ProtectedRoute>} />
  </Routes></MemoryRouter></Provider>);
  return store;
}

async function signIn(email, password = 'secret') {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in', exact: true }));
}

it('asks the admin for the time code and only then opens the admin workspace', async () => {
  authApi.devLogin.mockResolvedValue({ requires_2fa: true, challenge_token: 'challenge-1', user: admin });
  authApi.verify2FA.mockResolvedValue({ token: 'session-1', user: admin });
  const store = mount();
  await signIn('admin@example.com');
  expect(await screen.findByRole('heading', { name: 'Verify your identity' })).toBeInTheDocument();
  expect(screen.queryByText('Admin workspace')).toBeNull();
  expect(store.getState().auth).toMatchObject({
    isAuthenticated: false, is2FARequired: true, is2FAVerified: false, challengeToken: 'challenge-1',
  });
  fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '3563' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(await screen.findByText('Admin workspace')).toBeInTheDocument();
  expect(authApi.verify2FA).toHaveBeenCalledWith({ challengeToken: 'challenge-1', code: '3563' });
  expect(sessionStorage.getItem('venflo_token')).toBe('session-1');
});

it('shows the server message when the clock code is rejected', async () => {
  authApi.devLogin.mockResolvedValue({ requires_2fa: true, challenge_token: 'challenge-2', user: admin });
  authApi.verify2FA.mockRejectedValue(new Error('That code is incorrect or has expired.'));
  mount();
  await signIn('admin@example.com');
  fireEvent.change(await screen.findByLabelText('Verification code'), { target: { value: '0000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('incorrect or has expired');
});

it('sends planners straight into the planner workspace', async () => {
  authApi.devLogin.mockResolvedValue({ token: 'planner-token', user: planner });
  mount();
  await signIn('planner@example.com');
  expect(await screen.findByText('Planner workspace')).toBeInTheDocument();
});
