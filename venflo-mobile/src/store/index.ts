import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import projectReducer from './projectSlice';
import complianceReducer from './complianceSlice';
import simulationReducer from './simulationSlice';
import notificationReducer from './notificationSlice';
import kbReducer from './kbSlice';
import reportsReducer from './reportsSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    projects: projectReducer,
    compliance: complianceReducer,
    simulation: simulationReducer,
    notifications: notificationReducer,
    kb: kbReducer,
    reports: reportsReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
