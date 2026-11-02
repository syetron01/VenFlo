import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import AdminTwoFactor, { PREVIEW_CODE } from './AdminTwoFactor';
import TwoFA from '../auth/TwoFA';
import authReducer from '../../store/authSlice';

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,sample') } }));
beforeEach(() => vi.clearAllMocks());
function setup() {
  render(<MemoryRouter><AdminTwoFactor /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Preview setup' }));
}

it('previews authenticator enrollment, validates a code, and never claims 2FA is enabled', async () => {
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Continue', exact: true }));
  expect(await screen.findByAltText(/Not valid for authenticator enrollment/)).toBeInTheDocument();
  expect(screen.getByText('VENFLO-DEMO-NOT-ENROLLABLE')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to code' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check preview code' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter all six digits');
  fireEvent.change(screen.getByLabelText('Six-digit verification code'), { target: { value: '111111' } });
  fireEvent.click(screen.getByRole('button', { name: 'Check preview code' }));
  expect(screen.getByRole('alert')).toHaveTextContent('does not match');
  fireEvent.change(screen.getByLabelText('Six-digit verification code'), { target: { value: PREVIEW_CODE } });
  fireEvent.click(screen.getByRole('button', { name: 'Check preview code' }));
  expect(screen.getByRole('heading', { name: 'Preview complete' })).toHaveFocus();
  expect(screen.getByText(/Your account and sign-in status have not changed/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to security' }));
  expect(screen.getByText('Not connected')).toBeInTheDocument();
});

it('validates the SMS preview number and resets cancelled setup', () => {
  setup();
  fireEvent.click(screen.getByRole('radio', { name: /Text message/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Preview text-message code' }));
  expect(screen.getByRole('alert')).toHaveTextContent('country code');
  fireEvent.change(screen.getByLabelText('Phone number with country code'), { target: { value: '+63 917 555 0123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview text-message code' }));
  expect(screen.getByText(/ending in 0123/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel setup' }));
  fireEvent.click(screen.getByRole('button', { name: 'Preview setup' }));
  expect(screen.getByRole('radio', { name: /Authenticator app/ })).toBeChecked();
});

it('handles expired preview codes and restarts the challenge without authenticating', () => {
  const state = { ...authReducer(undefined, { type: 'init' }), currentUser: { User_ID: 7, User_Type: 'admin' }, is2FAVerified: true, isAuthenticated: true };
  const store = configureStore({ reducer: { auth: authReducer }, preloadedState: { auth: state } });
  render(<Provider store={store}><MemoryRouter><TwoFA /></MemoryRouter></Provider>);
  fireEvent.change(screen.getByLabelText('Six-digit verification code'), { target: { value: PREVIEW_CODE } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview an expired code' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check preview code' }));
  expect(screen.getByRole('alert')).toHaveTextContent('expired');
  fireEvent.click(screen.getByRole('button', { name: 'Reset preview code' }));
  fireEvent.change(screen.getByLabelText('Six-digit verification code'), { target: { value: PREVIEW_CODE } });
  fireEvent.click(screen.getByRole('button', { name: 'Check preview code' }));
  expect(screen.getByRole('heading', { name: 'Preview complete' })).toBeInTheDocument();
  expect(store.getState().auth).toEqual(state);
});
