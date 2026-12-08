import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../../store/authSlice';
import projectReducer from '../../store/projectSlice';
import BillingOverview from './BillingOverview';
import { billingApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', async () => {
  const actual = await vi.importActual('../../api/endpoints');
  return {
    ...actual,
    billingApi: {
      ...actual.billingApi,
      getStatus: vi.fn(),
    },
  };
});

describe('BillingOverview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders monthly usage and quotas for premium users without ReferenceError', async () => {
    billingApi.getStatus.mockResolvedValue({
      sandbox: true,
      tier: 'premium',
      subscription: { status: 'active', price_centavos: 149900 },
      transactions: [],
      usage: {
        reset_label: 'Jan 1',
        items: [
          { key: 'simulations', label: 'Crowd Simulations', used: 4, limit: 30 },
        ],
      },
    });

    const store = configureStore({
      reducer: { auth: authReducer, projects: projectReducer },
      preloadedState: {
        auth: {
          currentUser: { User_ID: 1, User_Tier: 'premium', User_Name: 'Test User' },
          isAuthenticated: true,
          token: 'tok',
          users: [],
          loading: false,
          error: null,
        },
        projects: {
          projects: [],
          placements: {},
          loading: false,
          error: null,
        },
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <BillingOverview />
        </MemoryRouter>
      </Provider>,
    );

    await waitFor(() => expect(screen.getByText('Monthly Usage & Quotas')).toBeInTheDocument());
    expect(screen.getByText('Resets Jan 1')).toBeInTheDocument();
    expect(screen.getByText('Crowd Simulations')).toBeInTheDocument();
    expect(screen.getByText('4 / 30')).toBeInTheDocument();
  });
});
