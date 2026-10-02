import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import projectReducer from './projectSlice';
import assetReducer from './assetSlice';
import complianceReducer from './complianceSlice';
import notificationReducer from './notificationSlice';
import adminReducer from './adminSlice';
import simulationReducer from './simulationSlice';
import assistantReducer from './assistantSlice';
import reportsReducer from './reportsSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    projects: projectReducer,
    assets: assetReducer,
    compliance: complianceReducer,
    notifications: notificationReducer,
    admin: adminReducer,
    simulation: simulationReducer,
    assistant: assistantReducer,
    reports: reportsReducer,
  },
});
