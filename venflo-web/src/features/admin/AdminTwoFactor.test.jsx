import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import AdminTwoFactor from './AdminTwoFactor';
import { authApi } from '../../api/endpoints';
import { firebaseChangePassword } from '../../config/firebase';
import { toast } from '../../utils/toast';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,FAKEQR'),
  },
}));

vi.mock('../../config/firebase', () => ({
  isFirebaseConfigured: true,
  firebaseChangePassword: vi.fn(),
}));

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      twoFactorStatus: vi.fn(),
      setup2FA: vi.fn(),
      confirm2FA: vi.fn(),
      disable2FA: vi.fn(),
      changeAdminPassword: vi.fn(),
    },
  };
});

function renderWithStore(ui) {
  const store = configureStore({
    reducer: {
      auth: (state = { currentUser: { User_ID: 1, User_Email: 'admin@venflo.com', User_Preferences: {} } }) => state,
    },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(toast, 'success').mockImplementation(() => 'ok');
  authApi.twoFactorStatus.mockResolvedValue({ enabled: false, mode: 'fallback', enrolled_at: null });
});

it('presents the challenge for an authenticator app verification code', () => {
  renderWithStore(
    <AdminTwoFactor challenge signIn destination="ad•••@venflo.com" onVerified={vi.fn()} onCancel={vi.fn()} />
  );
  expect(screen.getByRole('heading', { name: 'Verify your identity' })).toBeInTheDocument();
  expect(screen.getByText('Authenticator 2FA')).toBeInTheDocument();
  expect(screen.getByText(/ad.*@venflo\.com/)).toBeInTheDocument();
  expect(screen.queryByText(/hour \+ minutes \+ day/i)).toBeNull();
});

it('validates the code shape before calling the server', async () => {
  const onVerified = vi.fn();
  renderWithStore(<AdminTwoFactor challenge signIn onVerified={onVerified} onCancel={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter the verification code');
  expect(onVerified).not.toHaveBeenCalled();
});

it('submits the typed 6-digit TOTP code and reports a rejection', async () => {
  const onVerified = vi.fn().mockRejectedValue('That code is incorrect or has expired.');
  renderWithStore(<AdminTwoFactor challenge signIn onVerified={onVerified} onCancel={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(onVerified).toHaveBeenCalledWith('123456');
  expect(await screen.findByRole('alert')).toHaveTextContent('incorrect or has expired');
});

it('enrolls Authenticator App via QR code and 6-digit confirmation', async () => {
  authApi.setup2FA.mockResolvedValue({
    secret: 'JBSWY3DPEHPK3PXP',
    otpauth_uri: 'otpauth://totp/VenFlo:admin@venflo.com?secret=JBSWY3DPEHPK3PXP&issuer=VenFlo',
  });
  authApi.confirm2FA.mockResolvedValue({
    enabled: true,
    mode: 'totp',
    enrolled_at: '2026-12-09T06:50:00Z',
  });

  renderWithStore(<AdminTwoFactor />);

  const setupBtn = await screen.findByRole('button', { name: 'Set Up Authenticator App' });
  fireEvent.click(setupBtn);

  expect(await screen.findByAltText('Authenticator 2FA QR code')).toBeInTheDocument();
  expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(/Enter 6-digit code to confirm/i), { target: { value: '482910' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify & Enable 2FA' }));

  await waitFor(() => expect(authApi.confirm2FA).toHaveBeenCalledWith('482910'));
  expect(await screen.findByText('2FA Active')).toBeInTheDocument();
  expect(toast.success).toHaveBeenCalledWith('Authenticator 2FA is now active on System Admin.');
});

it('validates and submits Change Admin Password via Firebase + backend audit', async () => {
  firebaseChangePassword.mockResolvedValue(undefined);
  authApi.changeAdminPassword.mockResolvedValue({ status: 'ok' });

  renderWithStore(<AdminTwoFactor />);

  fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/Enter your current password/i);

  fireEvent.change(screen.getByLabelText('Current Password'), { target: { value: 'OldPass123!' } });
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'NewPass2026!' } });
  fireEvent.change(screen.getByLabelText('Confirm New Password'), { target: { value: 'NewPass2026!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

  await waitFor(() => expect(firebaseChangePassword).toHaveBeenCalledWith('OldPass123!', 'NewPass2026!'));
  await waitFor(() => expect(authApi.changeAdminPassword).toHaveBeenCalledWith({ firebase_updated: true }));
  expect(toast.success).toHaveBeenCalledWith('Admin password updated successfully.');
});
