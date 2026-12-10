import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SystemLogs from './SystemLogs';
import * as adminSlice from '../../store/adminSlice';

const SAMPLE_LOGS = [
  {
    SysL_ID: 1,
    SysL_CreatedAt: new Date().toISOString(),
    SysL_Module: 'API Server',
    SysL_Event: 'Unhandled server error',
    SysL_Severity: 'critical',
    SysL_UserID: null,
    SysL_IP: '127.0.0.1',
    SysL_Detail: 'GET /projects (RuntimeError)',
  },
  {
    SysL_ID: 2,
    SysL_CreatedAt: new Date().toISOString(),
    SysL_Module: 'Gemini AI',
    SysL_Event: 'Gemini API rate limit (HTTP 429)',
    SysL_Severity: 'critical',
    SysL_UserID: null,
    SysL_IP: null,
    SysL_Detail: 'assistant/chat',
  },
  {
    SysL_ID: 3,
    SysL_CreatedAt: new Date().toISOString(),
    SysL_Module: 'Manage Accounts',
    SysL_Event: 'Account blocked',
    SysL_Severity: 'warning',
    SysL_UserID: 7,
    SysL_IP: '10.0.0.5',
    SysL_Detail: 'Blocked planner',
  },
];

const SAMPLE_USERS = [
  {
    User_ID: 7,
    User_FirstName: 'Jane',
    User_LastName: 'Planner',
    User_Email: 'jane@venflo.com',
  },
];

function renderSystemLogs({ logs = SAMPLE_LOGS, users = SAMPLE_USERS } = {}) {
  const store = configureStore({
    reducer: {
      admin: (
        state = {
          systemLogs: logs,
          logFilters: { severity: '', module: '', dateRange: '', preset: '' },
        },
        action
      ) => {
        if (action.type === 'admin/setLogFilters') {
          return { ...state, logFilters: { ...state.logFilters, ...action.payload } };
        }
        return state;
      },
      auth: (state = { users, currentUser: { User_ID: 1, User_Preferences: {} } }) => state,
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/admin/logs']}>
        <Routes>
          <Route path="/admin/logs" element={<SystemLogs />} />
          <Route path="/admin/accounts" element={<div>Accounts Route</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

describe('SystemLogs', () => {
  it('filters by the 3 operational pillars', () => {
    renderSystemLogs();

    expect(screen.getByText('Unhandled server error')).toBeInTheDocument();
    expect(screen.getByText('Gemini API rate limit (HTTP 429)')).toBeInTheDocument();
    expect(screen.getByText('Account blocked')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /System & Infra/i }));
    expect(screen.getByText('Unhandled server error')).toBeInTheDocument();
    expect(screen.queryByText('Gemini API rate limit (HTTP 429)')).not.toBeInTheDocument();
    expect(screen.queryByText('Account blocked')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /AI & Engines/i }));
    expect(screen.getByText('Gemini API rate limit (HTTP 429)')).toBeInTheDocument();
    expect(screen.queryByText('Unhandled server error')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Security & Admin/i }));
    expect(screen.getByText('Account blocked')).toBeInTheDocument();
    expect(screen.queryByText('Gemini API rate limit (HTTP 429)')).not.toBeInTheDocument();
  });

  it('dispatches fetchLogs when Refresh is clicked', async () => {
    const fetchSpy = vi.spyOn(adminSlice, 'fetchLogs').mockReturnValue({ type: 'test/fetchLogs' });
    try {
      renderSystemLogs();
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('hides Escalate button for system logs and navigates for user logs', () => {
    renderSystemLogs();

    fireEvent.click(screen.getByText('Unhandled server error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Escalate to Manage Accounts/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByText('Account blocked'));
    fireEvent.click(screen.getByRole('button', { name: /Escalate to Manage Accounts/i }));
    expect(screen.getByText('Accounts Route')).toBeInTheDocument();
  });

  it('requires typing FLUSH and calls flushLogsAsync', async () => {
    const flushSpy = vi.spyOn(adminSlice, 'flushLogsAsync').mockReturnValue(() => {
      const p = Promise.resolve();
      p.unwrap = () => Promise.resolve();
      return p;
    });
    const fetchSpy = vi.spyOn(adminSlice, 'fetchLogs').mockReturnValue({ type: 'test/fetchLogs' });
    try {
      renderSystemLogs();
      fireEvent.click(screen.getByRole('button', { name: 'Flush Logs' }));
      const confirmBtn = screen.getByRole('button', { name: 'Flush All Logs' });
      expect(confirmBtn).toBeDisabled();

      fireEvent.change(screen.getByPlaceholderText('Type FLUSH'), { target: { value: 'FLUSH' } });
      expect(confirmBtn).toBeEnabled();
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(flushSpy).toHaveBeenCalledTimes(1);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      });
    } finally {
      flushSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  it('renders rich metadata, affected subject, diagnostic chips, and supports Prev/Next & Copy Details', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const richLogs = [
      {
        SysL_ID: 10,
        SysL_CreatedAt: new Date().toISOString(),
        SysL_Module: 'Manage Accounts',
        SysL_Event: 'Account status updated',
        SysL_Severity: 'warning',
        SysL_UserID: 1,
        SysL_Subject: 7,
        SysL_IP: '192.168.1.50',
        SysL_Detail: 'status: blocked · reason: policy_violation | actor: admin',
      },
      {
        SysL_ID: 11,
        SysL_CreatedAt: new Date().toISOString(),
        SysL_Module: 'Security',
        SysL_Event: 'Authenticator 2FA enabled',
        SysL_Severity: 'info',
        SysL_UserID: 1,
        SysL_Subject: null,
        SysL_IP: null,
        SysL_Detail: '',
      },
    ];
    const richUsers = [
      {
        User_ID: 1,
        User_FirstName: 'System',
        User_LastName: 'Admin',
        User_Email: 'admin@venflo.com',
        User_Role: 'admin',
      },
      ...SAMPLE_USERS,
    ];

    renderSystemLogs({ logs: richLogs, users: richUsers });

    fireEvent.click(screen.getByText('Account status updated'));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Log #10');
    expect(dialog).toHaveTextContent('Security & Admin');
    expect(dialog).toHaveTextContent('admin@venflo.com');
    expect(dialog).toHaveTextContent('Affected Account (Subject)');
    expect(dialog).toHaveTextContent('Jane Planner');
    expect(dialog).toHaveTextContent('jane@venflo.com');
    expect(dialog).toHaveTextContent('status: blocked');
    expect(dialog).toHaveTextContent('reason: policy_violation');
    expect(dialog).toHaveTextContent('actor: admin');
    expect(dialog).toHaveTextContent('1 of 2');

    const prevBtn = screen.getByRole('button', { name: /Prev/i });
    const nextBtn = screen.getByRole('button', { name: /Next/i });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Copy Details/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('Log #10 — Account status updated');
    expect(writeText.mock.calls[0][0]).toContain('Affected Account (Subject): Jane Planner (jane@venflo.com)');

    fireEvent.click(nextBtn);
    expect(screen.getByRole('dialog')).toHaveTextContent('Log #11');
    expect(screen.getByRole('dialog')).toHaveTextContent('2 of 2');
    expect(screen.getByRole('dialog')).toHaveTextContent('No extra diagnostic payload recorded.');
    expect(screen.getByRole('button', { name: /Next/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Prev/i })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Prev/i }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Log #10');
  });
});
