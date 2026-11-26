import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { adminApi, authApi } from '../api/endpoints';

const initialState = {
  systemLogs: [],   // hydrated by fetchLogs
  // One account's audit trail, hydrated on demand by fetchUserLogs. Separate
  // from systemLogs because that list is capped at 200 platform-wide entries
  // and would silently truncate an individual account's history.
  userLogs: [],
  userLogsStatus: 'idle',
  userGeminiUsage: null,
  userGeminiUsageStatus: 'idle',
  logFilters: { severity: '', module: '', dateRange: '', preset: '' },
  adminSettings: {
    measurementUnits: 'metric',
    timezone: 'Asia/Manila',
    exportFormat: 'PDF',
    sessionTimeout: 30,
    maintenanceMode: false,
    constraintViolationAlerts: true,
    ipAllowlisting: false,
    alertThreshold: { severity: 'critical', count: 5, window: 'Per hour', notify: 'Email + In-app' },
    geminiDailyRequestLimit: null,
    geminiMonthlyTokenLimit: null,
  },
  // Admin-only platform diagnostics. A failed refresh keeps the previous
  // report so the UI can still show the last real result (marked stale).
  platformHealth: null,
  healthStatus: 'idle',   // idle | loading | succeeded | failed
  healthError: null,
  geminiUsage: null,
  geminiUsageStatus: 'idle', // idle | loading | succeeded | failed
  geminiUsageError: null,
  status: 'idle',
  error: null,
};

/* ---------- Normalizer: API SysLog_ → mock SysL_ ---------- */

function normalizeLog(apiLog) {
  return {
    SysL_ID: apiLog.SysLog_ID,
    SysL_UserID: apiLog.SysLog_Source,
    SysL_Severity: apiLog.SysLog_Severity,
    SysL_Module: apiLog.SysLog_Module,
    SysL_Event: apiLog.SysLog_Event,
    SysL_Detail: apiLog.SysLog_Detail,
    SysL_IP: apiLog.SysLog_IPAddress,
    SysL_CreatedAt: apiLog.SysLog_Timestamp,
  };
}

/* ---------- Async thunks ---------- */

export const fetchLogs = createAsyncThunk(
  'admin/fetchLogs',
  async (_, { rejectWithValue }) => {
    try {
      const logs = await adminApi.listLogs();
      return logs.map(normalizeLog);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchUserLogs = createAsyncThunk(
  'admin/fetchUserLogs',
  async (userId, { rejectWithValue }) => {
    try {
      const logs = await adminApi.listLogs({ userId });
      return logs.map(normalizeLog);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchUserGeminiUsage = createAsyncThunk(
  'admin/fetchUserGeminiUsage',
  async (userId, { rejectWithValue }) => {
    try {
      return await adminApi.getUserGeminiUsage(userId);
    } catch (err) {
      return rejectWithValue(err?.message || 'Failed to load user Gemini usage.');
    }
  }
);

export const flushLogsAsync = createAsyncThunk(
  'admin/flushLogsAsync',
  async (_, { rejectWithValue }) => {
    try {
      await adminApi.flushLogs();
      return true;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchMaintenanceStatus = createAsyncThunk(
  'admin/fetchMaintenanceStatus',
  async (_, { rejectWithValue }) => {
    try {
      const cfg = await authApi.config();
      return Boolean(cfg?.maintenance_mode);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchAdminSettings = createAsyncThunk(
  'admin/fetchAdminSettings',
  async (_, { rejectWithValue }) => {
    try {
      return await adminApi.getSettings();
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const updateAdminSettingsAsync = createAsyncThunk(
  'admin/updateAdminSettingsAsync',
  async (settings, { rejectWithValue }) => {
    try {
      return await adminApi.updateSettings(settings);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchPlatformHealth = createAsyncThunk(
  'admin/fetchPlatformHealth',
  async (_, { rejectWithValue }) => {
    try {
      return await adminApi.getPlatformHealth();
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        return rejectWithValue('Health check timed out. The server did not respond in time.');
      }
      return rejectWithValue(err?.message || 'Platform health check failed.');
    }
  }
);

export const fetchGeminiUsage = createAsyncThunk(
  'admin/fetchGeminiUsage',
  async (_, { rejectWithValue }) => {
    try {
      return await adminApi.getGeminiUsage();
    } catch (err) {
      return rejectWithValue(err?.message || 'Failed to load Gemini API usage.');
    }
  }
);

export const commitRuleAsync = createAsyncThunk(
  'admin/commitRuleAsync',
  async ({ ruleId, newValue }, { rejectWithValue }) => {
    try {
      return await adminApi.commitRule(ruleId, newValue);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const commitRulesAsync = createAsyncThunk(
  'admin/commitRulesAsync',
  async (updates, { rejectWithValue }) => {
    try {
      return await adminApi.commitRules(updates);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const rollbackRuleAsync = createAsyncThunk(
  'admin/rollbackRuleAsync',
  async (ruleId, { rejectWithValue }) => {
    try {
      return await adminApi.rollbackRule(ruleId);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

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
  extraReducers: (builder) => {
    builder
      .addCase(fetchLogs.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchLogs.fulfilled, (state, action) => {
        state.status = 'succeeded';
        if (action.payload.length > 0) {
          state.systemLogs = action.payload;
        }
      })
      .addCase(fetchLogs.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load logs';
      })
      .addCase(fetchUserLogs.pending, (state) => {
        state.userLogsStatus = 'loading';
        state.userLogs = [];
      })
      .addCase(fetchUserLogs.fulfilled, (state, action) => {
        state.userLogsStatus = 'succeeded';
        state.userLogs = action.payload;
      })
      .addCase(fetchUserLogs.rejected, (state, action) => {
        state.userLogsStatus = 'failed';
        state.error = action.payload || 'Failed to load the audit trail';
      })
      .addCase(fetchUserGeminiUsage.pending, (state) => {
        state.userGeminiUsageStatus = 'loading';
        state.userGeminiUsage = null;
      })
      .addCase(fetchUserGeminiUsage.fulfilled, (state, action) => {
        state.userGeminiUsageStatus = 'succeeded';
        state.userGeminiUsage = action.payload;
      })
      .addCase(fetchUserGeminiUsage.rejected, (state) => {
        state.userGeminiUsageStatus = 'failed';
        state.userGeminiUsage = null;
      })
      .addCase(flushLogsAsync.fulfilled, (state) => {
        state.systemLogs = [];
      })
      .addCase(fetchMaintenanceStatus.fulfilled, (state, action) => {
        state.adminSettings.maintenanceMode = Boolean(action.payload);
      })
      .addCase(fetchAdminSettings.fulfilled, (state, action) => {
        state.adminSettings = { ...state.adminSettings, ...action.payload };
      })
      .addCase(updateAdminSettingsAsync.fulfilled, (state, action) => {
        state.adminSettings = { ...state.adminSettings, ...action.payload };
      })
      .addCase(fetchPlatformHealth.pending, (state) => {
        state.healthStatus = 'loading';
        state.healthError = null;
      })
      .addCase(fetchPlatformHealth.fulfilled, (state, action) => {
        state.healthStatus = 'succeeded';
        state.platformHealth = action.payload;
        state.healthError = null;
      })
      .addCase(fetchPlatformHealth.rejected, (state, action) => {
        state.healthStatus = 'failed';
        state.healthError = action.payload || 'Platform health check failed.';
      })
      .addCase(fetchGeminiUsage.pending, (state) => {
        state.geminiUsageStatus = 'loading';
        state.geminiUsageError = null;
      })
      .addCase(fetchGeminiUsage.fulfilled, (state, action) => {
        state.geminiUsageStatus = 'succeeded';
        state.geminiUsage = action.payload;
        state.geminiUsageError = null;
      })
      .addCase(fetchGeminiUsage.rejected, (state, action) => {
        state.geminiUsageStatus = 'failed';
        state.geminiUsageError = action.payload || 'Failed to load Gemini API usage.';
      });
  },
});

export const { setLogFilters, addSystemLog, flushLogs, updateAdminSettings, toggleMaintenanceMode } = adminSlice.actions;
export default adminSlice.reducer;
