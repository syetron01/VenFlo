import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import authReducer, { fetchProfile } from '../../store/authSlice';
import { ProtectedRoute, PublicRoute } from './RouteGuards';
import { getToken } from '../../api/client';

vi.mock('../../api/client', async () => {
  const actual = await vi.importActual('../../api/client');
  return {
    ...actual,
    getToken: vi.fn(),
    clearToken: vi.fn(),
  };
});

function createAuthStore(preloadedAuth = {}) {
  return configureStore({
    reducer: { auth: authReducer },
    preloadedState: {
      auth: {
        currentUser: null,
        isAuthenticated: false,
        is2FAVerified: false,
        is2FARequired: false,
        challengeToken: null,
        remember: false,
        blockedInfo: null,
        users: [],
        status: 'idle',
        error: null,
        ...preloadedAuth,
      },
    },
  });
}

function renderRoutes(store, initialPath) {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<PublicRoute><div>Login Page</div></PublicRoute>} />
          <Route path="/planner" element={<ProtectedRoute requiredRole="planner"><div>Planner Dashboard</div></ProtectedRoute>} />
          <Route path="/planner/projects/:id/editor" element={<ProtectedRoute requiredRole="planner"><div>Project Editor 119</div></ProtectedRoute>} />
          <Route path="/admin/logs" element={<ProtectedRoute requiredRole="admin"><div>Admin Logs</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

describe('RouteGuards session restore on refresh and deep links', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps planner deep link /planner/projects/119/editor while auth is idle with a token and renders it after fetchProfile', async () => {
    getToken.mockReturnValue('valid-planner-token');
    const store = createAuthStore({ status: 'idle' });
    const { container } = renderRoutes(store, '/planner/projects/119/editor');

    // First render (before App useEffect dispatches fetchProfile) must wait, not redirect to /login
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument();

    store.dispatch({ type: fetchProfile.pending.type });
    expect(container).toBeEmptyDOMElement();

    store.dispatch({
      type: fetchProfile.fulfilled.type,
      payload: { User_ID: 7, User_Email: 'planner@venflo.com', User_Type: 'planner' },
    });

    await waitFor(() => {
      expect(screen.getByText('Project Editor 119')).toBeInTheDocument();
    });
    expect(screen.queryByText('Planner Dashboard')).not.toBeInTheDocument();
  });

  it('keeps admin deep link /admin/logs while auth is idle with a token and renders it after fetchProfile', async () => {
    getToken.mockReturnValue('valid-admin-token');
    const store = createAuthStore({ status: 'idle' });
    const { container } = renderRoutes(store, '/admin/logs');

    expect(container).toBeEmptyDOMElement();

    store.dispatch({
      type: fetchProfile.fulfilled.type,
      payload: { User_ID: 1, User_Email: 'admin@venflo.com', User_Type: 'admin' },
    });

    await waitFor(() => {
      expect(screen.getByText('Admin Logs')).toBeInTheDocument();
    });
  });

  it('redirects to /login when fetchProfile rejects on an expired token', async () => {
    getToken.mockReturnValue('expired-token');
    const store = createAuthStore({ status: 'idle' });
    renderRoutes(store, '/planner/projects/119/editor');

    store.dispatch({ type: fetchProfile.rejected.type, payload: 'Session expired' });

    await waitFor(() => {
      expect(screen.getByText('Login Page')).toBeInTheDocument();
    });
  });

  it('redirects immediately to /login when no token is present', () => {
    getToken.mockReturnValue(null);
    const store = createAuthStore({ status: 'idle' });
    renderRoutes(store, '/planner/projects/119/editor');

    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });
});
