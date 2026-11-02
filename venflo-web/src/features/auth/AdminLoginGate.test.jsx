import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import authReducer, { fetchProfile, loginUser, verify2FA } from '../../store/authSlice';
import { authApi } from '../../api/endpoints';
import Login from './Login';
import TwoFA from './TwoFA';
import { ProtectedRoute, PublicRoute } from './RouteGuards';
import { ADMIN_DEMO_CODE } from '../../utils/adminDemo2FA';

vi.mock('../../api/endpoints', () => ({ authApi: { devLogin: vi.fn() }, adminApi: {} }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,preview') } }));
const admin = { User_ID: 7, User_Type: 'admin', User_2FAEnabled: false, User_Email: 'admin@example.com' };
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

async function signIn(user) {
  authApi.devLogin.mockResolvedValue({ token: 'demo-token', user });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.User_Email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'demo-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in', exact: true }));
}

it('requires the admin demo check after login even when the stored 2FA flag is false', async () => {
  const store = mount();
  await signIn(admin);
  expect(await screen.findByRole('heading', { name: 'Verify your sign-in' })).toBeInTheDocument();
  expect(screen.queryByText('Admin workspace')).toBeNull();
  expect(store.getState().auth).toMatchObject({ isAuthenticated: false, is2FARequired: true, is2FAVerified: false });
  fireEvent.change(screen.getByLabelText('Six-digit verification code'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to admin' }));
  expect(screen.getByRole('alert')).toHaveTextContent('does not match');
  expect(store.getState().auth.isAuthenticated).toBe(false);
  fireEvent.change(screen.getByLabelText('Six-digit verification code'), { target: { value: ADMIN_DEMO_CODE } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to admin' }));
  expect(await screen.findByText('Admin workspace')).toBeInTheDocument();
  expect(store.getState().auth).toMatchObject({ isAuthenticated: true, is2FARequired: false, is2FAVerified: true });
  expect(store.getState().auth.currentUser.User_2FAEnabled).toBe(false);
});

it('blocks direct admin URLs and can cancel the pending sign-in', async () => {
  sessionStorage.setItem('venflo_token', 'demo-token');
  const state = authReducer(initial(), fetchProfile.fulfilled(admin, 'restore'));
  const store = mount('/admin/settings', state);
  expect(await screen.findByText('Demo sign-in')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Log in', exact: true })).toBeInTheDocument();
  expect(store.getState().auth).toMatchObject({ currentUser: null, isAuthenticated: false, is2FAVerified: false, is2FARequired: false });
  expect(sessionStorage.getItem('venflo_token')).toBeNull();
});

it('keeps planner sign-in unchanged and cannot verify an absent admin challenge', async () => {
  const store = mount();
  await signIn(planner);
  expect(await screen.findByText('Planner workspace')).toBeInTheDocument();
  expect(store.getState().auth.is2FARequired).toBe(false);
  expect(authReducer(initial(), verify2FA({ code: ADMIN_DEMO_CODE })).isAuthenticated).toBe(false);
});

it('rechecks a restored admin session, preserves same-session completion, and resets on a fresh login', () => {
  let state = authReducer(initial(), fetchProfile.fulfilled(admin, 'restore'));
  expect(state.is2FARequired).toBe(true);
  state = authReducer(state, verify2FA({ code: '123456' }));
  expect(state.is2FARequired).toBe(true);
  state = authReducer(state, verify2FA({ code: ADMIN_DEMO_CODE }));
  state = authReducer(state, fetchProfile.fulfilled(admin, 'profile-refresh'));
  expect(state.is2FARequired).toBe(false);
  state = authReducer(state, loginUser.fulfilled(admin, 'fresh-login'));
  expect(state.is2FARequired).toBe(true);
  state = authReducer(state, verify2FA({ code: ADMIN_DEMO_CODE }));
  state = authReducer(state, fetchProfile.fulfilled({ ...admin, User_ID: 99 }, 'other-user'));
  expect(state.is2FARequired).toBe(true);
});
