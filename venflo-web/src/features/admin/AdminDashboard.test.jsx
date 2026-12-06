import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import AdminDashboard from './AdminDashboard';
import * as adminSlice from '../../store/adminSlice';
import * as authSlice from '../../store/authSlice';
import * as complianceSlice from '../../store/complianceSlice';

const HEALTH_REPORT = {
  status: 'healthy',
  checkedAt: new Date().toISOString(),
  checks: [
    { id: 'api', label: 'API Availability', status: 'healthy', durationMs: 1, message: 'Requests are being served.', details: { provider: 'DigitalOcean' } },
    { id: 'frontend', label: 'Frontend Availability', status: 'healthy', durationMs: 12, message: 'Vercel frontend is online (HTTP 200).', details: { provider: 'Vercel' } },
    { id: 'database', label: 'Database Connectivity', status: 'healthy', durationMs: 2, message: 'Read-only ping succeeded.', details: { provider: 'Supabase' } },
    { id: 'fire_code_rules', label: 'Fire Code Rule Loading', status: 'healthy', durationMs: 3, message: '8 active rules loaded.', details: { activeRuleCount: 8 } },
  ],
  notMeasured: [],
};

function makeStore({ users = [], systemLogs = [], fireCodeRules = [] } = {}) {
  return configureStore({
    reducer: {
      auth: (state = { users, currentUser: null }) => state,
      admin: (state = { systemLogs, platformHealth: HEALTH_REPORT, healthStatus: 'succeeded', healthError: null }) => state,
      compliance: (state = { fireCodeRules }) => state,
    },
  });
}

function renderDashboard(props) {
  return render(
    <Provider store={makeStore(props)}>
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    </Provider>
  );
}

function log(id, severity, createdAt, event = 'Event') {
  return { SysL_ID: id, SysL_Severity: severity, SysL_CreatedAt: createdAt, SysL_Event: event, SysL_Module: 'Auth Service' };
}

describe('AdminDashboard labels', () => {
  it('counts only active users in the Active Users card', () => {
    renderDashboard({
      users: [
        { User_ID: 1, User_Status: 'active' },
        { User_ID: 2, User_Status: 'active' },
        { User_ID: 3, User_Status: 'flagged' },
        { User_ID: 4, User_Status: 'blocked' },
      ],
    });

    const card = screen.getByText('Active Users').parentElement;
    expect(card).toHaveTextContent('2');
    expect(card).not.toHaveTextContent('4');
  });

  it('counts only today\'s logs for the events-today meta', () => {
    const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    renderDashboard({
      systemLogs: [
        log(1, 'info', new Date().toISOString()),
        log(2, 'info', oneWeekAgo),
        log(3, 'info', oneWeekAgo),
      ],
    });

    expect(screen.getByText('1 event today')).toBeInTheDocument();
  });

  it('hides the Needs review pill when there are no critical logs', () => {
    renderDashboard({ systemLogs: [log(1, 'info', new Date().toISOString())] });

    expect(screen.queryByText('Needs review')).not.toBeInTheDocument();
    expect(screen.getByText('Clear')).toBeInTheDocument();
  });

  it('shows the Needs review pill when a critical log exists', () => {
    renderDashboard({ systemLogs: [log(1, 'critical', new Date().toISOString())] });

    expect(screen.getByText('Needs review')).toBeInTheDocument();
    expect(screen.queryByText('Clear')).not.toBeInTheDocument();
  });

  it('renders only one Refresh button for all dashboard sections and refreshes everything on click', async () => {
    const healthSpy = vi.spyOn(adminSlice, 'fetchPlatformHealth').mockReturnValue({ type: 'test/health' });
    const geminiSpy = vi.spyOn(adminSlice, 'fetchGeminiUsage').mockReturnValue({ type: 'test/gemini' });
    const logsSpy = vi.spyOn(adminSlice, 'fetchLogs').mockReturnValue({ type: 'test/logs' });
    const usersSpy = vi.spyOn(authSlice, 'fetchUsers').mockReturnValue({ type: 'test/users' });
    const rulesSpy = vi.spyOn(complianceSlice, 'fetchRules').mockReturnValue({ type: 'test/rules' });

    try {
      renderDashboard();

      const refreshButtons = screen.getAllByRole('button', { name: /refresh/i });
      expect(refreshButtons).toHaveLength(1);

      fireEvent.click(refreshButtons[0]);

      await waitFor(() => {
        expect(healthSpy).toHaveBeenCalledTimes(1);
        expect(geminiSpy).toHaveBeenCalledTimes(1);
        expect(logsSpy).toHaveBeenCalledTimes(1);
        expect(usersSpy).toHaveBeenCalledTimes(1);
        expect(rulesSpy).toHaveBeenCalledTimes(1);
      });
    } finally {
      healthSpy.mockRestore();
      geminiSpy.mockRestore();
      logsSpy.mockRestore();
      usersSpy.mockRestore();
      rulesSpy.mockRestore();
    }
  });

  it('opens and closes the Log Details modal with Escape', () => {
    renderDashboard({
      systemLogs: [log(1, 'critical', new Date().toISOString(), 'Server Panic')],
    });

    fireEvent.click(screen.getByRole('button', { name: 'View Details' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
