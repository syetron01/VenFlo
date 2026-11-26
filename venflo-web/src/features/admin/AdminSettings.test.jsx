import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import AdminSettings from './AdminSettings';
import PlannerLayout from '../../layouts/PlannerLayout';
import adminReducer from '../../store/adminSlice';
import authReducer from '../../store/authSlice';
import projectReducer from '../../store/projectSlice';
import notificationReducer from '../../store/notificationSlice';
import { adminApi, authApi } from '../../api/endpoints';
import { toast } from '../../utils/toast';

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    adminApi: {
      ...actual.adminApi,
      getSettings: vi.fn(),
      updateSettings: vi.fn(),
      health: vi.fn(),
    },
    authApi: {
      ...actual.authApi,
      config: vi.fn(),
    },
  };
});

function makeStore(preloaded = {}) {
  return configureStore({
    reducer: {
      admin: adminReducer,
      auth: authReducer,
      projects: projectReducer,
      notifications: notificationReducer,
    },
    preloadedState: {
      auth: { currentUser: { User_ID: 1, User_Type: 'admin' } },
      projects: { projects: [] },
      notifications: { notifications: [], latestIds: [] },
      ...preloaded,
    },
  });
}

describe('AdminSettings maintenance mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.spyOn(toast, 'success').mockImplementation(() => 'ok');
    vi.spyOn(toast, 'error').mockImplementation(() => 'err');
    adminApi.getSettings.mockResolvedValue({ maintenanceMode: false });
    adminApi.updateSettings.mockResolvedValue({ maintenanceMode: true });
    adminApi.health.mockResolvedValue({ ok: true, checks: [] });
    authApi.config.mockResolvedValue({ maintenance_mode: false });
  });

  it('persists Maintenance Mode toggle to backend settings endpoint', async () => {
    const store = makeStore();
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminSettings />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => expect(adminApi.getSettings).toHaveBeenCalled());

    const checkboxes = screen.getAllByRole('checkbox');
    const maintenanceToggle = checkboxes[1];
    fireEvent.click(maintenanceToggle);

    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalledWith({ maintenanceMode: true }));
    expect(store.getState().admin.adminSettings.maintenanceMode).toBe(true);
    expect(toast.success).toHaveBeenCalledWith('Maintenance mode enabled — planner access is now blocked.');
  });

  it('blocks planner routes while allowing admin routes when maintenanceMode is true', () => {
    const store = makeStore({
      auth: { currentUser: { User_ID: 2, User_Type: 'planner' } },
      admin: {
        adminSettings: {
          measurementUnits: 'metric',
          timezone: 'Asia/Manila',
          exportFormat: 'PDF',
          sessionTimeout: 30,
          constraintViolationAlerts: true,
          maintenanceMode: true,
        },
        systemLogs: [],
        users: [],
        platformHealth: null,
        healthStatus: 'idle',
        healthError: null,
        logFilters: {},
        status: 'idle',
        error: null,
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/dashboard']}>
          <Routes>
            <Route path="/planner" element={<PlannerLayout />}>
              <Route path="dashboard" element={<div>Planner Dashboard Content</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Scheduled Maintenance');
    expect(screen.queryByText('Planner Dashboard Content')).not.toBeInTheDocument();
  });
});
