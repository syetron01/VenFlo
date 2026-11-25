import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { notificationApi } from '../api/endpoints';
import { fetchRules } from './complianceSlice';

const initialState = {
  notifications: [],   // hydrated by fetchNotifications
  // Regulatory-update results, keyed by notification id. Session-only: after a
  // reload the re-checked projects carry the updated score instead.
  applyResults: {},
  // Ids that arrived in the most recent poll — drives the arrival animation.
  latestIds: [],
  pendingReadIds: [],
  acknowledgedIds: [],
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
    // The DB kind (regulatory/simulation/...) drives behaviour; severity
    // drives the colour grouping, so the two are kept apart.
    Notif_Kind: apiNotif.Notif_Type,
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

/* Leaving the Layout Editor is the moment the saved layout's verdict matters:
   autosave has been running throughout, so one check here catches what the
   planner just built. The server raises the critical notification; the editor
   only needs the result to decide whether to say so. */
export const reportLayoutExitAsync = createAsyncThunk(
  'notifications/reportLayoutExitAsync',
  async (projectId, { rejectWithValue }) => {
    try {
      return await notificationApi.layoutExit(projectId);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const markReadAsync = createAsyncThunk(
  'notifications/markReadAsync',
  async (arg, { rejectWithValue, dispatch, getState }) => {
    const notifId = typeof arg === 'object' && arg !== null ? arg.notifId : arg;
    const existing = getState()?.notifications?.notifications?.find((n) => n.Notif_ID === notifId);
    const isRegulatory = (typeof arg === 'object' && arg !== null ? arg.isRegulatory : false)
      || existing?.Notif_Kind === 'regulatory'
      || existing?.Notif_Type === 'regulatory';
    try {
      const updated = await notificationApi.markRead(notifId);
      if (isRegulatory || updated?.Notif_Type === 'regulatory') {
        dispatch(fetchRules());
      }
      return { notifId, updated };
    } catch (err) {
      return rejectWithValue(err.message || 'Could not acknowledge notification.');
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

export const clearReadNotificationsAsync = createAsyncThunk(
  'notifications/clearReadNotificationsAsync',
  async (_, { rejectWithValue }) => {
    try {
      const res = await notificationApi.clearRead();
      return res?.deleted ?? 0;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const applyRegulatoryAsync = createAsyncThunk(
  'notifications/applyRegulatoryAsync',
  async ({ notifId, projectIds }, { rejectWithValue, dispatch }) => {
    try {
      const res = await notificationApi.applyRegulatory(notifId, projectIds);
      // Applying is the moment the planner adopts the new thresholds, so the
      // rule copy the compliance screens read must not stay on the old values
      // until the next reload.
      dispatch(fetchRules());
      return { notifId, ...res };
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
        const previous = state.notifications;
        state.status = 'succeeded';
        const pendingSet = new Set(state.pendingReadIds);
        state.notifications = action.payload.map((n) => (
          pendingSet.has(n.Notif_ID) ? { ...n, Notif_IsRead: true, Notif_ReadFlag: true } : n
        ));
        // Which rows are new to this session, so the list can animate only the
        // arrivals instead of replaying everything on each poll. Empty on the
        // first load: the whole list is not "new".
        if (!previous.length) {
          state.latestIds = [];
          return;
        }
        const known = new Set(previous.map((n) => n.Notif_ID));
        state.latestIds = action.payload
          .filter((n) => !known.has(n.Notif_ID))
          .map((n) => n.Notif_ID);
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load notifications';
      })
      .addCase(markReadAsync.pending, (state, action) => {
        const arg = action.meta.arg;
        const notifId = typeof arg === 'object' && arg !== null ? arg.notifId : arg;
        if (!state.pendingReadIds.includes(notifId)) state.pendingReadIds.push(notifId);
        state.error = null;
      })
      .addCase(markReadAsync.fulfilled, (state, action) => {
        const { notifId } = action.payload;
        state.pendingReadIds = state.pendingReadIds.filter((id) => id !== notifId);
        if (!state.acknowledgedIds.includes(notifId)) state.acknowledgedIds.push(notifId);
        const n = state.notifications.find((item) => item.Notif_ID === notifId);
        if (n) {
          n.Notif_IsRead = true;
          n.Notif_ReadFlag = true;
        }
      })
      .addCase(markReadAsync.rejected, (state, action) => {
        const arg = action.meta.arg;
        const notifId = typeof arg === 'object' && arg !== null ? arg.notifId : arg;
        state.pendingReadIds = state.pendingReadIds.filter((id) => id !== notifId);
        state.error = action.payload || 'Could not update notification.';
      })
      .addCase(markAllReadAsync.fulfilled, (state) => {
        state.notifications.forEach((n) => {
          n.Notif_IsRead = true;
          n.Notif_ReadFlag = true;
        });
      })
      .addCase(deleteNotificationAsync.fulfilled, (state, action) => {
        state.notifications = state.notifications.filter((n) => n.Notif_ID !== action.payload);
      })
      .addCase(clearReadNotificationsAsync.fulfilled, (state) => {
        state.notifications = state.notifications.filter((n) => !n.Notif_IsRead);
      })
      .addCase(applyRegulatoryAsync.fulfilled, (state, action) => {
        const { notifId, applied, results, new_critical: newCritical } = action.payload;
        const n = state.notifications.find((item) => item.Notif_ID === notifId);
        if (n) {
          n.Notif_IsRead = true;
          n.Notif_ReadFlag = true;   // applying acknowledges the update
        }
        state.applyResults[notifId] = { applied, results, newCritical };
      });
  },
});

export const { markRead, markAllRead, addNotification, deleteNotification } = notificationSlice.actions;
export default notificationSlice.reducer;
