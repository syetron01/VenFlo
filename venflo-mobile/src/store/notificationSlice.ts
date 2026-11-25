import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { notificationApi } from '../api/endpoints';
import type { NotificationApplyResult, NotificationOut } from '../api/types';

interface NotificationState {
  notifications: NotificationOut[];
  pendingReadIds: number[];
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: NotificationState = {
  notifications: [],
  pendingReadIds: [],
  status: 'idle',
  error: null,
};

export const fetchNotifications = createAsyncThunk(
  'notifications/fetchNotifications',
  async (_: void, { rejectWithValue }) => {
    try {
      return await notificationApi.list();
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const markReadAsync = createAsyncThunk(
  'notifications/markReadAsync',
  async (notifId: number, { rejectWithValue }) => {
    try {
      await notificationApi.markRead(notifId);
      return notifId;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const markAllReadAsync = createAsyncThunk(
  'notifications/markAllReadAsync',
  async (_: void, { rejectWithValue }) => {
    try {
      await notificationApi.markAllRead();
      return true;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const deleteNotificationAsync = createAsyncThunk(
  'notifications/deleteNotificationAsync',
  async (notifId: number, { rejectWithValue }) => {
    try {
      await notificationApi.remove(notifId);
      return notifId;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const clearReadNotificationsAsync = createAsyncThunk(
  'notifications/clearReadNotificationsAsync',
  async (_: void, { rejectWithValue }) => {
    try {
      const res = await notificationApi.clearRead();
      return res?.deleted ?? 0;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

/** Regulatory updates only — re-checks the selected projects against current rules. */
export const applyRegulatoryAsync = createAsyncThunk(
  'notifications/applyRegulatoryAsync',
  async (params: { notifId: number; projectIds: number[] }, { rejectWithValue }) => {
    try {
      return await notificationApi.apply(params.notifId, params.projectIds);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

const notificationSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchNotifications.fulfilled, (state, action: PayloadAction<NotificationOut[]>) => {
        state.status = 'succeeded';
        const pendingSet = new Set(state.pendingReadIds);
        state.notifications = action.payload.map((n) =>
          pendingSet.has(n.Notif_ID) ? { ...n, Notif_ReadFlag: true } : n
        );
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load notifications';
      })
      .addCase(markReadAsync.pending, (state, action) => {
        if (!state.pendingReadIds.includes(action.meta.arg)) {
          state.pendingReadIds.push(action.meta.arg);
        }
        state.error = null;
      })
      .addCase(markReadAsync.fulfilled, (state, action: PayloadAction<number>) => {
        state.pendingReadIds = state.pendingReadIds.filter((id) => id !== action.payload);
        const n = state.notifications.find((n) => n.Notif_ID === action.payload);
        if (n) n.Notif_ReadFlag = true;
      })
      .addCase(markReadAsync.rejected, (state, action) => {
        state.pendingReadIds = state.pendingReadIds.filter((id) => id !== action.meta.arg);
        state.error = (action.payload as string) || 'Could not acknowledge notification.';
      })
      .addCase(markAllReadAsync.fulfilled, (state) => {
        state.notifications.forEach((n) => {
          n.Notif_ReadFlag = true;
        });
      })
      .addCase(deleteNotificationAsync.fulfilled, (state, action: PayloadAction<number>) => {
        state.notifications = state.notifications.filter((n) => n.Notif_ID !== action.payload);
      })
      .addCase(clearReadNotificationsAsync.fulfilled, (state) => {
        state.notifications = state.notifications.filter((n) => !n.Notif_ReadFlag);
      })
      .addCase(applyRegulatoryAsync.fulfilled, (state, action: PayloadAction<NotificationApplyResult>) => {
        const updated = action.payload.notification;
        const index = state.notifications.findIndex((n) => n.Notif_ID === updated.Notif_ID);
        if (index !== -1) state.notifications[index] = updated;
      });
  },
});

export default notificationSlice.reducer;
