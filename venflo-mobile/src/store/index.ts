import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import projectReducer from './projectSlice';
import complianceReducer from './complianceSlice';
import simulationReducer from './simulationSlice';
import notificationReducer from './notificationSlice';
import kbReducer from './kbSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    projects: projectReducer,
    compliance: complianceReducer,
    simulation: simulationReducer,
    notifications: notificationReducer,
    kb: kbReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
