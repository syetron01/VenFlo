import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { mockNotifications } from '../data/mockData';
import { notificationApi } from '../api/endpoints';

const initialState = {
  notifications: [...mockNotifications],
  status: 'idle',
  error: null,
};

/* ---------- Normalizer: API shape → frontend mock shape ---------- */

function normalizeNotification(apiNotif) {
  return {
    ...apiNotif,
    Notif_UserID: apiNotif.User_ID,
    Notif_IsRead: apiNotif.Notif_ReadFlag,
    // Components use Notif_Type as the severity bucket (critical/warning/info)
    Notif_Type: apiNotif.Notif_Severity,
  };
}

/* ---------- Async thunks (real API) ---------- */

export const fetchNotifications = createAsyncThunk(
  'notifications/fetchNotifications',
  async (_, { rejectWithValue }) => {
    try {
      const notifications = await notificationApi.list();
      return notifications.map(normalizeNotification);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const markReadAsync = createAsyncThunk(
  'notifications/markReadAsync',
  async (notifId, { rejectWithValue }) => {
    try {
      await notificationApi.markRead(notifId);
      return notifId;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const markAllReadAsync = createAsyncThunk(
  'notifications/markAllReadAsync',
  async (_, { rejectWithValue }) => {
    try {
      await notificationApi.markAllRead();
      return true;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const deleteNotificationAsync = createAsyncThunk(
  'notifications/deleteNotificationAsync',
  async (notifId, { rejectWithValue }) => {
    try {
      await notificationApi.remove(notifId);
      return notifId;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const notificationSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    markRead(state, action) {
      const n = state.notifications.find((n) => n.Notif_ID === action.payload);
      if (n) n.Notif_IsRead = true;
    },
    markAllRead(state) {
      state.notifications.forEach((n) => { n.Notif_IsRead = true; });
    },
    addNotification(state, action) {
      state.notifications.unshift({
        Notif_ID: `n${Date.now()}`,
        ...action.payload,
        Notif_IsRead: false,
        Notif_CreatedAt: new Date().toISOString(),
      });
    },
    deleteNotification(state, action) {
      state.notifications = state.notifications.filter((n) => n.Notif_ID !== action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.notifications = action.payload;
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load notifications';
      })
      .addCase(markReadAsync.fulfilled, (state, action) => {
        const n = state.notifications.find((n) => n.Notif_ID === action.payload);
        if (n) n.Notif_IsRead = true;
      })
      .addCase(markAllReadAsync.fulfilled, (state) => {
        state.notifications.forEach((n) => { n.Notif_IsRead = true; });
      })
      .addCase(deleteNotificationAsync.fulfilled, (state, action) => {
        state.notifications = state.notifications.filter((n) => n.Notif_ID !== action.payload);
      });
  },
});

export const { markRead, markAllRead, addNotification, deleteNotification } = notificationSlice.actions;
export default notificationSlice.reducer;
