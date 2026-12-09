import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';

import AdminProfile from './AdminProfile';
import * as authSlice from '../../store/authSlice';
import { authApi } from '../../api/endpoints';
import { toast } from '../../utils/toast';

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      twoFactorInfo: vi.fn(),
      twoFactorStatus: vi.fn(),
    },
  };
});

function renderAdminProfile() {
  const store = configureStore({
    reducer: {
      auth: (
        state = {
          currentUser: {
            User_ID: 1,
            User_FirstName: 'System',
            User_LastName: 'Admin',
            User_Email: 'admin@venflo.com',
            User_Type: 'admin',
            User_CreatedAt: '2026-01-14T00:00:00Z',
            User_LastLogin: '2026-12-07T00:00:00Z',
            User_Preferences: { timezone: 'Asia/Manila', dateFormat: 'Mon D, YYYY' },
          },
        }
      ) => state,
    },
  });

  return {
    store,
    ...render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/admin/profile']}>
          <AdminProfile />
        </MemoryRouter>
      </Provider>
    ),
  };
}

describe('AdminProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(toast, 'success').mockImplementation(() => 'ok');
    vi.spyOn(toast, 'error').mockImplementation(() => 'err');
    authApi.twoFactorInfo.mockResolvedValue({
      rule: 'the Asia/Manila 12-hour clock + day',
      example: '3:56 on 3 Nov is 3563',
    });
    authApi.twoFactorStatus.mockResolvedValue({ enabled: false, mode: 'fallback', enrolled_at: null });
  });

  it('renders System Admin identity without personal First/Last Name inputs or duplicate password card', async () => {
    renderAdminProfile();

    expect(screen.getByRole('heading', { name: 'System Admin Profile' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/First Name/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Last Name/i)).not.toBeInTheDocument();
    expect(screen.queryByTitle('Change avatar')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('System Admin')).toBeDisabled();
    expect(screen.getByText('Change Admin Password')).toBeInTheDocument();
    expect(screen.getByText('Authenticator App (TOTP 2FA)')).toBeInTheDocument();
  });

  it('updates contact email via updateProfileAsync', async () => {
    const profileSpy = vi.spyOn(authSlice, 'updateProfileAsync').mockImplementation((payload) => () => {
      const action = { type: 'auth/updateProfileAsync/fulfilled', payload };
      return Promise.resolve(action);
    });

    try {
      renderAdminProfile();

      fireEvent.change(screen.getByLabelText(/Admin Email Address/i), {
        target: { value: 'sysadmin@venflo.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Update Admin Account' }));

      await waitFor(() => {
        expect(profileSpy).toHaveBeenCalledWith({ User_Email: 'sysadmin@venflo.com' });
      });
      expect(toast.success).toHaveBeenCalled();
    } finally {
      profileSpy.mockRestore();
    }
  });

  it('saves Display & Appearance Preferences (dateFormat, timeFormat, theme) via updatePreferencesAsync', async () => {
    const prefsSpy = vi.spyOn(authSlice, 'updatePreferencesAsync').mockImplementation((payload) => () => {
      const action = { type: 'auth/updatePreferencesAsync/fulfilled', payload };
      return Promise.resolve(action);
    });

    try {
      renderAdminProfile();

      expect(screen.queryByLabelText(/Time Zone/i)).not.toBeInTheDocument();
      expect(screen.getByText('Live Format Preview')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('radio', { name: /YYYY-MM-DD/i }));
      fireEvent.click(screen.getByRole('radio', { name: /24-hour/i }));
      fireEvent.click(screen.getByRole('radio', { name: /Teal/i }));
      expect(document.documentElement.dataset.theme).toBe('teal');

      fireEvent.click(screen.getByRole('button', { name: 'Save Preferences' }));

      await waitFor(() => {
        expect(prefsSpy).toHaveBeenCalledWith({
          dateFormat: 'YYYY-MM-DD',
          timeFormat: '24h',
          theme: 'teal',
        });
      });
      expect(toast.success).toHaveBeenCalledWith('Display preferences saved.');
    } finally {
      prefsSpy.mockRestore();
      delete document.documentElement.dataset.theme;
    }
  });
});
