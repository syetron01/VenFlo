import { createSlice } from '@reduxjs/toolkit';
import { mockNotifications } from '../data/mockData';

const initialState = {
  notifications: [...mockNotifications],
};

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
});

export const { markRead, markAllRead, addNotification, deleteNotification } = notificationSlice.actions;
export default notificationSlice.reducer;
