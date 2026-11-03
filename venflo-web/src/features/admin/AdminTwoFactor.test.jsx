import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminTwoFactor from './AdminTwoFactor';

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

it('keeps the derivation on the signed-in admin panel only', () => {
  const info = {
    rule: 'hour + minutes + day, 12-hour clock without AM/PM',
    example: '3:56 on Nov 3 is 3563',
  };
  render(<MemoryRouter><AdminTwoFactor info={info} /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Admin sign-in security' })).toBeInTheDocument();
  expect(screen.getByText(/hour \+ minutes \+ day/i)).toBeInTheDocument();
  expect(screen.getByText(/ADMIN_PASSWORD/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Verification code')).toBeNull();
});

it('falls back to a generic note when the admin-only info is unavailable', () => {
  render(<MemoryRouter><AdminTwoFactor /></MemoryRouter>);
  expect(screen.getByText(/requires the server-configured password/i)).toBeInTheDocument();
});
