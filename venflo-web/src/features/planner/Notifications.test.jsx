import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import Notifications from './Notifications';
import notificationReducer from '../../store/notificationSlice';
import complianceReducer from '../../store/complianceSlice';
import authReducer from '../../store/authSlice';
import projectReducer from '../../store/projectSlice';
import { complianceApi, notificationApi } from '../../api/endpoints';
import { toast } from '../../utils/toast';

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    notificationApi: {
      ...actual.notificationApi,
      markRead: vi.fn(),
      clearRead: vi.fn(),
      list: vi.fn(),
    },
    complianceApi: {
      ...actual.complianceApi,
      listRules: vi.fn(),
    },
  };
});

function renderNotifications(notifs) {
  const store = configureStore({
    reducer: {
      notifications: notificationReducer,
      compliance: complianceReducer,
      auth: authReducer,
      projects: projectReducer,
    },
    preloadedState: {
      auth: { currentUser: { User_ID: 7, User_Type: 'planner' } },
      projects: { projects: [] },
      notifications: {
        notifications: notifs.map((n) => ({
          ...n,
          Notif_UserID: 7,
          Notif_IsRead: n.Notif_ReadFlag,
          Notif_Type: n.Notif_Severity,
          Notif_Kind: n.Notif_Type,
        })),
        applyResults: {},
        latestIds: [],
        pendingReadIds: [],
        acknowledgedIds: [],
        status: 'succeeded',
        error: null,
      },
    },
  });

  return {
    store,
    ...render(
      <Provider store={store}>
        <MemoryRouter>
          <Notifications />
        </MemoryRouter>
      </Provider>
    ),
  };
}

describe('Notifications acknowledge and filters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(toast, 'success').mockImplementation(() => 't1');
    vi.spyOn(toast, 'error').mockImplementation(() => 't2');
    complianceApi.listRules.mockResolvedValue([]);
  });

  it('acknowledges an unread regulatory notification, refreshes rules, and updates state', async () => {
    notificationApi.markRead.mockResolvedValue({
      Notif_ID: 11,
      Notif_Type: 'regulatory',
      Notif_ReadFlag: true,
    });

    const { store } = renderNotifications([
      {
        Notif_ID: 11,
        Notif_Title: 'Fire Code Rules Updated',
        Notif_Type: 'regulatory',
        Notif_Severity: 'warning',
        Notif_Message: 'Minimum Aisle Width updated.',
        Notif_ReadFlag: false,
        Notif_CreatedAt: new Date().toISOString(),
      },
    ]);

    const ackBtn = screen.getByRole('button', { name: 'Acknowledge' });
    fireEvent.click(ackBtn);

    await waitFor(() => expect(notificationApi.markRead).toHaveBeenCalledWith(11));
    await waitFor(() => expect(complianceApi.listRules).toHaveBeenCalled());
    expect(await screen.findByText(/Acknowledged/)).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith('Regulatory update acknowledged.');
    expect(store.getState().notifications.notifications[0].Notif_IsRead).toBe(true);
  });

  it('surfaces an error toast when acknowledging fails', async () => {
    notificationApi.markRead.mockRejectedValue(new Error('Server unreachable'));

    renderNotifications([
      {
        Notif_ID: 12,
        Notif_Title: 'Fire Code Rules Updated',
        Notif_Type: 'regulatory',
        Notif_Severity: 'warning',
        Notif_Message: 'Exit width updated.',
        Notif_ReadFlag: false,
        Notif_CreatedAt: new Date().toISOString(),
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Server unreachable'));
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeInTheDocument();
  });

  it('combines kind filter with search query without bypassing search', () => {
    renderNotifications([
      {
        Notif_ID: 21,
        Notif_Title: 'Aisle Width Rule Update',
        Notif_Type: 'regulatory',
        Notif_Severity: 'warning',
        Notif_Message: 'Updated to 1.2m',
        Notif_ReadFlag: false,
        Notif_CreatedAt: new Date().toISOString(),
      },
      {
        Notif_ID: 22,
        Notif_Title: 'Exit Sign Rule Update',
        Notif_Type: 'regulatory',
        Notif_Severity: 'warning',
        Notif_Message: 'Updated sign spacing',
        Notif_ReadFlag: false,
        Notif_CreatedAt: new Date().toISOString(),
      },
    ]);

    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'regulatory' } });
    fireEvent.change(screen.getByLabelText(/Search notifications/i), { target: { value: 'Aisle' } });

    expect(screen.getByText('Aisle Width Rule Update')).toBeInTheDocument();
    expect(screen.queryByText('Exit Sign Rule Update')).not.toBeInTheDocument();
  });

  it('defaults to Unread tab, switches to All, and clears read items', async () => {
    notificationApi.clearRead.mockResolvedValue({ deleted: 1 });
    const now = new Date().toISOString();

    const { store } = renderNotifications([
      {
        Notif_ID: 31,
        Notif_Title: 'Unread Sim',
        Notif_Type: 'simulation',
        Notif_Severity: 'info',
        Notif_Message: 'Run 1 done',
        Notif_ReadFlag: false,
        Notif_CreatedAt: now,
      },
      {
        Notif_ID: 32,
        Notif_Title: 'Old Read Sim',
        Notif_Type: 'simulation',
        Notif_Severity: 'info',
        Notif_Message: 'Old run done',
        Notif_ReadFlag: true,
        Notif_CreatedAt: now,
      },
    ]);

    expect(screen.getByText('Unread Sim')).toBeInTheDocument();
    expect(screen.queryByText('Old Read Sim')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /All/i }));
    expect(screen.getByText('Old Read Sim')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear Read \(1\)/i }));
    await waitFor(() => expect(notificationApi.clearRead).toHaveBeenCalled());
    await waitFor(() => expect(store.getState().notifications.notifications).toHaveLength(1));
  });

  it('paginates long lists with Show more', () => {
    const now = new Date().toISOString();
    const many = Array.from({ length: 20 }, (_, i) => ({
      Notif_ID: 100 + i,
      Notif_Title: `Alert #${i + 1}`,
      Notif_Type: 'simulation',
      Notif_Severity: 'info',
      Notif_Message: `Body ${i + 1}`,
      Notif_ReadFlag: false,
      Notif_CreatedAt: now,
    }));

    renderNotifications(many);
    expect(screen.getByText('Alert #15')).toBeInTheDocument();
    expect(screen.queryByText('Alert #16')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show more \(5 remaining\)/i }));
    expect(screen.getByText('Alert #20')).toBeInTheDocument();
  });
});
