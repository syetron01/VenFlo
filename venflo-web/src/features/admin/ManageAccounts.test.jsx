import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import ManageAccounts from './ManageAccounts';
import * as authSlice from '../../store/authSlice';

const USERS = [
  {
    User_ID: 1,
    User_FirstName: 'Super',
    User_LastName: 'Admin',
    User_Email: 'admin@venflo.com',
    User_Type: 'admin',
    User_Tier: 'premium',
    User_Status: 'active',
  },
  {
    User_ID: 2,
    User_FirstName: 'Other',
    User_LastName: 'Admin',
    User_Email: 'admin2@venflo.com',
    User_Type: 'admin',
    User_Tier: 'premium',
    User_Status: 'active',
  },
  {
    User_ID: 3,
    User_FirstName: 'Jane',
    User_LastName: 'Planner',
    User_Email: 'jane@venflo.com',
    User_Type: 'planner',
    User_Tier: 'free',
    User_Status: 'flagged',
  },
  {
    User_ID: 4,
    User_FirstName: 'Mark',
    User_LastName: 'Events',
    User_Email: 'mark@venflo.com',
    User_Type: 'planner',
    User_Tier: 'premium',
    User_Status: 'blocked',
  },
];

function renderManageAccounts({ userLogs = [], userGeminiUsage = null } = {}) {
  const store = configureStore({
    reducer: {
      auth: (state = { users: USERS, currentUser: USERS[0] }) => state,
      admin: (
        state = {
          userLogs,
          userLogsStatus: 'succeeded',
          userGeminiUsage,
          userGeminiUsageStatus: 'succeeded',
        }
      ) => state,
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/admin/accounts']}>
        <ManageAccounts />
      </MemoryRouter>
    </Provider>
  );
}

describe('ManageAccounts', () => {
  it('displays only Event Planners and omits Role filter, New Account, and Reassign Role', () => {
    renderManageAccounts();

    expect(screen.getByText('Jane Planner')).toBeInTheDocument();
    expect(screen.getByText('Mark Events')).toBeInTheDocument();
    expect(screen.queryByText('Other Admin')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /new account/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /all roles/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reassign role/i })).not.toBeInTheDocument();
  });

  it('allows approving a flagged planner', async () => {
    const updateSpy = vi.spyOn(authSlice, 'updateUserAsync').mockReturnValue(() => {
      const p = Promise.resolve();
      p.unwrap = () => Promise.resolve();
      return p;
    });

    try {
      renderManageAccounts();

      expect(screen.queryByRole('button', { name: /set premium|set free/i })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith({ userId: 3, data: { User_Status: 'active' } });
      });
    } finally {
      updateSpy.mockRestore();
    }
  });

  it('opens Block Account modal and submits reason, duration, and notes', async () => {
    const updateSpy = vi.spyOn(authSlice, 'updateUserAsync').mockReturnValue(() => {
      const p = Promise.resolve();
      p.unwrap = () => Promise.resolve();
      return p;
    });

    try {
      renderManageAccounts();

      fireEvent.click(screen.getByRole('button', { name: 'Block' }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      // Submitting without a reason shows validation error.
      fireEvent.click(screen.getByRole('button', { name: 'Confirm Block' }));
      expect(screen.getByRole('alert')).toHaveTextContent(/provide a reason/i);

      fireEvent.click(screen.getByRole('button', { name: '3 Days' }));
      fireEvent.change(screen.getByPlaceholderText(/explain why/i), {
        target: { value: 'Repeated policy breach' },
      });
      fireEvent.change(screen.getByPlaceholderText(/optional instructions/i), {
        target: { value: 'Email admin@venflo.com to appeal.' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Confirm Block' }));

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith({
          userId: 3,
          data: {
            User_Status: 'blocked',
            block_reason: 'Repeated policy breach',
            block_duration_hours: 72,
            block_notes: 'Email admin@venflo.com to appeal.',
          },
        });
      });
    } finally {
      updateSpy.mockRestore();
    }
  });

  it('opens Unblock Account modal and submits optional unblock reason', async () => {
    const updateSpy = vi.spyOn(authSlice, 'updateUserAsync').mockReturnValue(() => {
      const p = Promise.resolve();
      p.unwrap = () => Promise.resolve();
      return p;
    });

    try {
      renderManageAccounts();

      fireEvent.click(screen.getByRole('button', { name: 'Unblock' }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Current Suspension')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Appeal approved' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm Unblock' }));

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith({
          userId: 4,
          data: {
            User_Status: 'active',
            unblock_reason: 'Appeal approved',
          },
        });
      });
    } finally {
      updateSpy.mockRestore();
    }
  });

  it('renders practical Audit Trail modal with category filters, search, and account context', async () => {
    const logs = [
      {
        SysL_ID: 1,
        SysL_Event: 'Project created — Custom',
        SysL_Detail: "'Christmas Party'",
        SysL_Module: 'Projects',
        SysL_Severity: 'info',
        SysL_CreatedAt: '2026-12-07T07:00:00Z',
      },
      {
        SysL_ID: 2,
        SysL_Event: 'Failed login attempts detected',
        SysL_Detail: '3 invalid attempts',
        SysL_Module: 'Security',
        SysL_Severity: 'warning',
        SysL_CreatedAt: '2026-12-07T07:10:00Z',
      },
    ];
    const gemini = {
      today: { requests: 2, totalTokens: 450 },
      month: { requests: 5, totalTokens: 1200 },
      allTime: { requests: 5, totalTokens: 1200 },
      byFeature: [{ feature: 'Layout AI', requests: 5, totalTokens: 1200 }],
    };

    renderManageAccounts({ userLogs: logs, userGeminiUsage: gemini });

    const auditButtons = screen.getAllByRole('button', { name: 'Audit Trail' });
    fireEvent.click(auditButtons[0]);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Jane Planner');
    expect(dialog).toHaveTextContent('2 req today (450 tok)');
    expect(dialog).toHaveTextContent('Showing 2 of 2 events');

    fireEvent.click(screen.getByRole('tab', { name: 'Security & Admin (1)' }));
    expect(dialog).toHaveTextContent('Failed login attempts detected');
    expect(dialog).not.toHaveTextContent('Project created — Custom');

    fireEvent.click(screen.getByRole('tab', { name: 'All (2)' }));
    fireEvent.change(screen.getByPlaceholderText(/Filter events or details/i), {
      target: { value: 'Christmas' },
    });
    expect(dialog).toHaveTextContent('Project created — Custom');
    expect(dialog).not.toHaveTextContent('Failed login attempts detected');
  });
});
