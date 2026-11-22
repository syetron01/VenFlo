import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import BillingCheckout from './BillingCheckout';
import BillingOverview from './BillingOverview';
import authReducer from '../../store/authSlice';
import { billingApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', () => ({
  billingApi: {
    getPlans: vi.fn(),
    getStatus: vi.fn(),
    createCheckout: vi.fn(),
    confirmCheckout: vi.fn(),
    cancelSubscription: vi.fn(),
  },
  authApi: {},
  adminApi: {},
}));

const freeUser = {
  User_ID: 7,
  User_FirstName: 'Alex',
  User_LastName: 'Reyes',
  User_Email: 'alex@example.com',
  User_Company: 'VenFlo Events',
  User_Tier: 'free',
};

const plansPayload = {
  plans: [
    {
      id: 'premium_monthly',
      name: 'Premium Monthly',
      tier: 'premium',
      billing_cycle: 'monthly',
      duration_days: 30,
      amount_centavos: 49900,
      currency: 'PHP',
      badge: 'Flexible',
      description: 'Monthly access',
      features: ['Unlimited active projects'],
    },
    {
      id: 'premium_annual',
      name: 'Premium Annual',
      tier: 'premium',
      billing_cycle: 'annual',
      duration_days: 365,
      amount_centavos: 479000,
      currency: 'PHP',
      badge: 'Save 20%',
      description: 'Annual access',
      features: ['Unlimited active projects', '2 months free'],
    },
  ],
  payment_methods: [
    { id: 'gcash', label: 'GCash', description: 'E-wallet', category: 'e-wallet' },
    { id: 'card', label: 'Credit / Debit Card', description: 'Visa/Mastercard', category: 'card' },
  ],
  sandbox: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  billingApi.getPlans.mockResolvedValue(plansPayload);
  billingApi.getStatus.mockResolvedValue({
    tier: 'free',
    sandbox: true,
    subscription: null,
    transactions: [],
  });
});

function mount(ui, user = freeUser) {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      projects: () => ({ projects: [] }),
    },
    preloadedState: {
      auth: { ...authReducer(undefined, { type: 'init' }), currentUser: user },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>
  );
  return store;
}

it('completes a sandbox purchase on BillingCheckout and renders the custom Uiverse payment alert', async () => {
  billingApi.createCheckout.mockResolvedValue({
    checkout_mode: 'mock',
    plan: plansPayload.plans[1],
    transaction: {
      Pay_ID: 101,
      Pay_Reference: 'VF-PAY-20261122-TEST0001',
      Pay_Plan: 'premium_annual',
      Pay_Method: 'card',
      Pay_AmountCentavos: 479000,
      Pay_Currency: 'PHP',
      Pay_Status: 'pending',
    },
  });
  billingApi.confirmCheckout.mockResolvedValue({
    detail: 'Payment confirmed. Premium is now active.',
    tier: 'premium',
    transaction: {
      Pay_ID: 101,
      Pay_Reference: 'VF-PAY-20261122-TEST0001',
      Pay_Status: 'paid',
    },
  });

  const store = mount(<BillingCheckout />);

  await screen.findByText('Premium Annual');
  fireEvent.click(screen.getByRole('button', { name: /Premium Annual/i }));
  fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/i }));

  fireEvent.click(screen.getByRole('button', { name: /Credit \/ Debit Card/i }));
  fireEvent.change(screen.getByLabelText(/Card Number/i), { target: { value: '4242424242424242' } });
  fireEvent.change(screen.getByLabelText(/Expiry \(MM\/YY\)/i), { target: { value: '1228' } });
  fireEvent.change(screen.getByLabelText(/CVV/i), { target: { value: '123' } });
  fireEvent.click(screen.getByRole('button', { name: /Proceed to Payment/i }));

  await screen.findByText('Authorize Payment');
  expect(screen.getByText('VF-PAY-20261122-TEST0001')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Simulate Successful Payment/i }));

  await waitFor(() => expect(store.getState().auth.currentUser.User_Tier).toBe('premium'));
  expect(billingApi.confirmCheckout).toHaveBeenCalledWith('VF-PAY-20261122-TEST0001', 'paid');
  const alertBtn = await screen.findByRole('button', { name: /Payment successful/i });
  expect(alertBtn).toHaveClass('vf-pay-alert-container--active');
  expect(screen.getByText('Payment Paid!')).toBeInTheDocument();
  expect(screen.getByText('Payment confirmed. Premium is now active.')).toBeInTheDocument();
});

it('renders BillingOverview with current status, billing account, upgrade CTA, and payment history', async () => {
  billingApi.getStatus.mockResolvedValue({
    tier: 'free',
    sandbox: true,
    subscription: null,
    transactions: [
      {
        Pay_ID: 88,
        Pay_Reference: 'VF-PAY-20261122-HIST0001',
        Pay_Plan: 'premium_monthly',
        Pay_Method: 'gcash',
        Pay_AmountCentavos: 49900,
        Pay_Status: 'failed',
        Pay_Meta: {
          billing_name: 'Alex Reyes',
          billing_email: 'alex@example.com',
          company: 'VenFlo Events',
        },
        Pay_CreatedAt: '2026-11-22T00:00:00Z',
      },
    ],
  });

  mount(<BillingOverview />);

  expect(await screen.findByText('Free Tier (₱0 / forever)')).toBeInTheDocument();
  expect(screen.getByText('Alex Reyes')).toBeInTheDocument();
  expect(screen.getByText('alex@example.com')).toBeInTheDocument();
  expect(screen.getByText('VF-PAY-20261122-HIST0001')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /Upgrade to Premium/i }).length).toBeGreaterThan(0);
});

it('renders the failed payment alert animation and retry options when payment fails', async () => {
  billingApi.createCheckout.mockResolvedValue({
    checkout_mode: 'mock',
    plan: plansPayload.plans[0],
    transaction: {
      Pay_ID: 102,
      Pay_Reference: 'VF-PAY-20261122-FAIL0002',
      Pay_Plan: 'premium_monthly',
      Pay_Method: 'card',
      Pay_AmountCentavos: 49900,
      Pay_Currency: 'PHP',
      Pay_Status: 'pending',
    },
  });
  billingApi.confirmCheckout.mockResolvedValue({
    detail: 'Payment failed.',
    tier: 'free',
    transaction: {
      Pay_ID: 102,
      Pay_Reference: 'VF-PAY-20261122-FAIL0002',
      Pay_Status: 'failed',
    },
  });

  const store = mount(<BillingCheckout />);

  await screen.findByRole('button', { name: /Premium Monthly/i });
  fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/i }));
  fireEvent.click(screen.getByRole('button', { name: /Credit \/ Debit Card/i }));
  fireEvent.change(screen.getByLabelText(/Card Number/i), { target: { value: '4242424242424242' } });
  fireEvent.change(screen.getByLabelText(/Expiry \(MM\/YY\)/i), { target: { value: '1228' } });
  fireEvent.change(screen.getByLabelText(/CVV/i), { target: { value: '123' } });
  fireEvent.click(screen.getByRole('button', { name: /Proceed to Payment/i }));

  await screen.findByText('Authorize Payment');
  fireEvent.click(screen.getByRole('button', { name: /Simulate Failure/i }));

  const failAlert = await screen.findByRole('button', { name: /Payment failed/i });
  expect(failAlert).toHaveClass('vf-pay-alert-container--active');
  expect(failAlert).toHaveClass('vf-pay-alert-container--failed');
  expect(screen.getByText('Payment Failed')).toBeInTheDocument();
  expect(screen.getByText(/Try again or use a different payment method/i)).toBeInTheDocument();
  expect(store.getState().auth.currentUser.User_Tier).toBe('free');
});
