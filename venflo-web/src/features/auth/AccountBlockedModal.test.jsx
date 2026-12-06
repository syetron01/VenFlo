import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import AccountBlockedModal from './AccountBlockedModal';

function renderModal(props) {
  const store = configureStore({
    reducer: { auth: (state = { currentUser: null }) => state },
  });
  return render(
    <Provider store={store}>
      <AccountBlockedModal {...props} />
    </Provider>
  );
}

describe('AccountBlockedModal', () => {
  it('renders permanent suspension details and calls onConfirm', () => {
    const onConfirm = vi.fn();
    renderModal({
      blockedInfo: {
        code: 'ACCOUNT_BLOCKED',
        reason: 'Policy violation',
        notes: 'Contact admin@venflo.com',
        isPermanent: true,
        blockedUntil: null,
        blockedAt: '2026-12-07T03:00:00Z',
      },
      onConfirm,
    });

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('Account Suspended')).toBeInTheDocument();
    expect(screen.getByText('Policy violation')).toBeInTheDocument();
    expect(screen.getByText('Permanent')).toBeInTheDocument();
    expect(screen.getByText('Contact admin@venflo.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign out & return to login/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders timed suspension label in login mode', () => {
    renderModal({
      mode: 'login',
      blockedInfo: {
        code: 'ACCOUNT_BLOCKED',
        reason: 'Suspicious activity',
        isPermanent: false,
        blockedUntil: '2026-12-14T03:00:00Z',
      },
      onConfirm: vi.fn(),
    });

    expect(screen.getByText(/until/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to Sign In' })).toBeInTheDocument();
  });
});
