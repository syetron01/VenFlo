import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdminLayout from '../../layouts/AdminLayout';
import AdminNotifications from './AdminNotifications';
import notificationReducer from '../../store/notificationSlice';
import { notificationApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', () => ({
  notificationApi: {
    list: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn(), remove: vi.fn(),
  },
}));
vi.mock('../../store/authSlice', () => ({
  logout: () => ({ type: 'auth/logout' }),
  fetchUsers: () => ({ type: 'auth/fetchUsers' }),
}));
vi.mock('../../store/adminSlice', () => ({
  fetchLogs: () => ({ type: 'admin/fetchLogs' }),
  fetchAdminSettings: () => ({ type: 'admin/fetchAdminSettings' }),
  fetchPlatformHealth: () => ({ type: 'admin/fetchPlatformHealth' }),
}));
vi.mock('../../store/complianceSlice', () => ({
  fetchRules: () => ({ type: 'compliance/fetchRules' }),
}));

const update = {
  Notif_ID: 21,
  User_ID: 7,
  Notif_Title: 'Fire Code Rules Updated',
  Notif_Message: 'A rule threshold changed.',
  Notif_Type: 'regulatory',
  Notif_Severity: 'warning',
  Notif_Action: 'Review Rules',
  Notif_ActionLink: '/admin/fire-code-rules',
  Notif_ReadFlag: false,
  Notif_CreatedAt: '2026-10-31T01:00:00Z',
};

function renderAdmin(initialRoute = '/admin/dashboard') {
  const store = configureStore({
    reducer: {
      auth: (state = { currentUser: { User_ID: 7, User_FirstName: 'A', User_LastName: 'Admin', User_Email: 'a@example.com' } }) => state,
      notifications: notificationReducer,
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="dashboard" element={<div>Dashboard page</div>} />
            <Route path="notifications" element={<AdminNotifications />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  return store;
}

describe('admin notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notificationApi.list.mockResolvedValue([update, { ...update, Notif_ID: 99, User_ID: 8, Notif_Title: 'Another user update' }]);
    notificationApi.markRead.mockResolvedValue({});
    notificationApi.markAllRead.mockResolvedValue({});
    notificationApi.remove.mockResolvedValue(null);
  });

  it('opens the signed-in admin feed and clears the unread badge after acknowledgement', async () => {
    renderAdmin();
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    fireEvent.click(bell);
    expect(await screen.findByText('Fire Code Rules Updated')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard page')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Review Rules/ })).toHaveAttribute('href', '/admin/fire-code-rules');
    expect(screen.queryByText('Another user update')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(notificationApi.markRead).toHaveBeenCalledWith(21));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument());
    expect(screen.getByText('You are all caught up.')).toBeInTheDocument();
  });

  it('marks all read and deletes an item through the API', async () => {
    notificationApi.list.mockResolvedValue([update, { ...update, Notif_ID: 22, Notif_Title: 'Another update' }]);
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(notificationApi.markAllRead).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByText('You are all caught up.')).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    await waitFor(() => expect(notificationApi.remove).toHaveBeenCalledWith(21));
    await waitFor(() => expect(screen.queryByText('Fire Code Rules Updated')).not.toBeInTheDocument());
  });

  it('shows a retry action when loading fails', async () => {
    notificationApi.list.mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValueOnce([]);
    renderAdmin('/admin/notifications');
    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No notifications yet.')).toBeInTheDocument();
  });
});
