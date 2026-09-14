import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { notificationApi } from '../api/endpoints';
import type { NotificationOut } from '../api/types';

interface NotificationState {
  notifications: NotificationOut[];
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: NotificationState = {
  notifications: [],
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
        state.notifications = action.payload;
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load notifications';
      })
      .addCase(markReadAsync.fulfilled, (state, action: PayloadAction<number>) => {
        const n = state.notifications.find((n) => n.Notif_ID === action.payload);
        if (n) n.Notif_ReadFlag = true;
      })
      .addCase(markAllReadAsync.fulfilled, (state) => {
        state.notifications.forEach((n) => {
          n.Notif_ReadFlag = true;
        });
      })
      .addCase(deleteNotificationAsync.fulfilled, (state, action: PayloadAction<number>) => {
        state.notifications = state.notifications.filter((n) => n.Notif_ID !== action.payload);
      });
  },
});

export default notificationSlice.reducer;
