import { createSlice } from '@reduxjs/toolkit';
import { mockSystemLogs } from '../data/mockData';

const initialState = {
  systemLogs: [...mockSystemLogs],
  logFilters: { severity: '', module: '', dateRange: '', preset: '' },
  adminSettings: {
    measurementUnits: 'metric',
    timezone: 'Asia/Manila',
    exportFormat: 'PDF',
    sessionTimeout: 30,
    maintenanceMode: false,
    constraintViolationAlerts: true,
    mandatory2FA: true,
    ipAllowlisting: false,
    engineHealth: {
      fireCodeConstraint: 'healthy',
      capacityOccupancy: 'healthy',
      egressPath: 'degraded',
      signageDisplay: 'healthy',
    },
  },
};

const adminSlice = createSlice({
  name: 'admin',
  initialState,
  reducers: {
    setLogFilters(state, action) {
      state.logFilters = { ...state.logFilters, ...action.payload };
    },
    addSystemLog(state, action) {
      state.systemLogs.unshift({
        SysL_ID: `sl${Date.now()}`,
        ...action.payload,
        SysL_CreatedAt: new Date().toISOString(),
      });
    },
    flushLogs(state) {
      state.systemLogs = [];
    },
    updateAdminSettings(state, action) {
      state.adminSettings = { ...state.adminSettings, ...action.payload };
    },
    toggleMaintenanceMode(state) {
      state.adminSettings.maintenanceMode = !state.adminSettings.maintenanceMode;
    },
  },
});

export const { setLogFilters, addSystemLog, flushLogs, updateAdminSettings, toggleMaintenanceMode } = adminSlice.actions;
export default adminSlice.reducer;
