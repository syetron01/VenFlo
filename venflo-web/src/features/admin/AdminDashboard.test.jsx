import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import AdminDashboard from './AdminDashboard';

const HEALTH_REPORT = {
  status: 'healthy',
  checkedAt: new Date().toISOString(),
  checks: [
    { id: 'api', label: 'API Availability', status: 'healthy', durationMs: 1, message: 'Requests are being served.' },
    { id: 'database', label: 'Database Connectivity', status: 'healthy', durationMs: 2, message: 'Read-only ping succeeded.' },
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
});
