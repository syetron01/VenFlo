import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminTwoFactor from './AdminTwoFactor';
import { authApi } from '../../api/endpoints';
import { firebaseChangePassword } from '../../config/firebase';
import { toast } from '../../utils/toast';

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
      changeAdminPassword: vi.fn(),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(toast, 'success').mockImplementation(() => 'ok');
});

it('presents the challenge as a sent one-time code', () => {
  render(<AdminTwoFactor challenge signIn destination="ad•••@venflo.com" onVerified={vi.fn()} onCancel={vi.fn()} />);
  expect(screen.getByRole('heading', { name: 'Verify your identity' })).toBeInTheDocument();
  expect(screen.getByText('OTP sent')).toBeInTheDocument();
  expect(screen.getByText(/ad.*@venflo\.com/)).toBeInTheDocument();
  // The clock derivation must not be exposed on the challenge screen.
  expect(screen.queryByText(/hour \+ minutes \+ day/i)).toBeNull();
  expect(screen.queryByText(/Manila now/i)).toBeNull();
});

it('validates the code shape before calling the server', async () => {
  const onVerified = vi.fn();
  render(<AdminTwoFactor challenge signIn onVerified={onVerified} onCancel={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter the verification code');
  expect(onVerified).not.toHaveBeenCalled();
});

it('submits the typed code and reports a rejection', async () => {
  const onVerified = vi.fn().mockRejectedValue('That code is incorrect or has expired.');
  render(<AdminTwoFactor challenge signIn onVerified={onVerified} onCancel={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '3563' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(onVerified).toHaveBeenCalledWith('3563');
  expect(await screen.findByRole('alert')).toHaveTextContent('incorrect or has expired');
});

it('clears the field and confirms a resend', () => {
  render(<AdminTwoFactor challenge signIn onVerified={vi.fn()} onCancel={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '3563' } });
  fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
  expect(screen.getByText(/A new one-time code was sent/)).toBeInTheDocument();
  expect(screen.getByLabelText('Verification code')).toHaveValue('');
});

it('renders Change Admin Password form on the signed-in admin panel and validates inputs', async () => {
  render(<MemoryRouter><AdminTwoFactor /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Admin sign-in security' })).toBeInTheDocument();
  expect(screen.getByText('2FA Enabled')).toBeInTheDocument();
  expect(screen.getByText('Change Admin Password')).toBeInTheDocument();
  expect(screen.queryByLabelText('Verification code')).toBeNull();

  // Empty submission
  fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/Enter your current password/i);

  // Weak password
  fireEvent.change(screen.getByLabelText('Current Password'), { target: { value: 'OldPass123!' } });
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'short' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/at least 8 characters/i);

  // Mismatch
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'NewPass2026!' } });
  fireEvent.change(screen.getByLabelText('Confirm New Password'), { target: { value: 'Different1!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/do not match/i);
  expect(authApi.changeAdminPassword).not.toHaveBeenCalled();
});

it('submits a valid password update and clears fields on success', async () => {
  firebaseChangePassword.mockResolvedValue(undefined);
  authApi.changeAdminPassword.mockResolvedValue({ status: 'ok' });
  render(<MemoryRouter><AdminTwoFactor /></MemoryRouter>);

  fireEvent.change(screen.getByLabelText('Current Password'), { target: { value: 'OldPass123!' } });
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'NewPass2026!' } });
  fireEvent.change(screen.getByLabelText('Confirm New Password'), { target: { value: 'NewPass2026!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

  await waitFor(() => {
    expect(firebaseChangePassword).toHaveBeenCalledWith('OldPass123!', 'NewPass2026!');
  });
  await waitFor(() => {
    expect(authApi.changeAdminPassword).toHaveBeenCalledWith({
      firebase_updated: true,
    });
  });
  expect(toast.success).toHaveBeenCalledWith('Admin password updated successfully.');
  expect(screen.getByLabelText('Current Password')).toHaveValue('');
  expect(screen.getByLabelText('New Password')).toHaveValue('');
  expect(screen.getByLabelText('Confirm New Password')).toHaveValue('');
});
