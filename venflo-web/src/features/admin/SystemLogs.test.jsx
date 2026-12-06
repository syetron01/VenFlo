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
    SysL_Module: 'Projects',
    SysL_Event: 'Project created',
    SysL_Severity: 'info',
    SysL_UserID: 7,
    SysL_IP: '10.0.0.5',
    SysL_Detail: 'Created Convention Hall',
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
  it('separates System Events from User Activity and labels null source as System', () => {
    renderSystemLogs();

    expect(screen.getByText('Unhandled server error')).toBeInTheDocument();
    expect(screen.getByText('Project created')).toBeInTheDocument();
    expect(screen.getByText('System')).toBeInTheDocument();
    expect(screen.getByText('Jane Planner')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /System Events/i }));
    expect(screen.getByText('Unhandled server error')).toBeInTheDocument();
    expect(screen.queryByText('Project created')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /User Activity/i }));
    expect(screen.getByText('Project created')).toBeInTheDocument();
    expect(screen.queryByText('Unhandled server error')).not.toBeInTheDocument();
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

    fireEvent.click(screen.getByText('Project created'));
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
});
