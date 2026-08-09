import { createSlice } from '@reduxjs/toolkit';
import { mockUsers } from '../data/mockData';

const initialState = {
  currentUser: null,
  isAuthenticated: false,
  is2FAVerified: false,
  is2FARequired: false,
  users: [...mockUsers],
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    login(state, action) {
      const { email, password } = action.payload;
      const user = state.users.find(
        (u) => u.User_Email === email && u.User_Password === password
      );
      if (user) {
        if (user.User_Role === 'admin' && user.User_2FAEnabled) {
          state.is2FARequired = true;
          state.currentUser = user;
        } else {
          state.currentUser = { ...user };
          state.isAuthenticated = true;
          state.is2FAVerified = true;
        }
      }
    },
    verify2FA(state, action) {
      const { code } = action.payload;
      // Mock: any 6-digit code works
      if (code.length === 6) {
        state.is2FAVerified = true;
        state.isAuthenticated = true;
        state.is2FARequired = false;
      }
    },
    register(state, action) {
      const newUser = {
        User_ID: `u${state.users.length + 1}`,
        ...action.payload,
        User_Role: 'planner',
        User_Tier: 'free',
        User_Status: 'active',
        User_2FAEnabled: false,
        User_Avatar: null,
        User_CreatedAt: new Date().toISOString(),
        User_LastLogin: new Date().toISOString(),
        User_Preferences: {
          language: 'en',
          timezone: 'Asia/Manila',
          dateFormat: 'MM/DD/YYYY',
          units: 'metric',
          realTimeAuditor: true,
          notifications: { push: true, email: true, sms: false },
          digestFrequency: 'daily',
        },
        User_EngineConfig: {
          ruleSensitivity: 'standard',
          occupancyBuffer: 10,
          simulationSpeed: 1.0,
          defaultZoneDistribution: 'uniform',
        },
      };
      state.users.push(newUser);
      state.currentUser = { ...newUser };
      state.isAuthenticated = true;
      state.is2FAVerified = true;
    },
    logout(state) {
      state.currentUser = null;
      state.isAuthenticated = false;
      state.is2FAVerified = false;
      state.is2FARequired = false;
    },
    updateProfile(state, action) {
      if (state.currentUser) {
        Object.assign(state.currentUser, action.payload);
        const idx = state.users.findIndex((u) => u.User_ID === state.currentUser.User_ID);
        if (idx >= 0) Object.assign(state.users[idx], action.payload);
      }
    },
    changePassword(state, action) {
      if (state.currentUser) {
        const idx = state.users.findIndex((u) => u.User_ID === state.currentUser.User_ID);
        if (idx >= 0) state.users[idx].User_Password = action.payload;
      }
    },
    updatePreferences(state, action) {
      if (state.currentUser) {
        state.currentUser.User_Preferences = { ...state.currentUser.User_Preferences, ...action.payload };
        const idx = state.users.findIndex((u) => u.User_ID === state.currentUser.User_ID);
        if (idx >= 0) state.users[idx].User_Preferences = state.currentUser.User_Preferences;
      }
    },
    updateEngineConfig(state, action) {
      if (state.currentUser) {
        state.currentUser.User_EngineConfig = { ...state.currentUser.User_EngineConfig, ...action.payload };
        const idx = state.users.findIndex((u) => u.User_ID === state.currentUser.User_ID);
        if (idx >= 0) state.users[idx].User_EngineConfig = state.currentUser.User_EngineConfig;
      }
    },
    upgradeTier(state) {
      if (state.currentUser) {
        state.currentUser.User_Tier = 'premium';
        const idx = state.users.findIndex((u) => u.User_ID === state.currentUser.User_ID);
        if (idx >= 0) state.users[idx].User_Tier = 'premium';
      }
    },
    blockUser(state, action) {
      const idx = state.users.findIndex((u) => u.User_ID === action.payload);
      if (idx >= 0) state.users[idx].User_Status = state.users[idx].User_Status === 'blocked' ? 'active' : 'blocked';
    },
    flagUser(state, action) {
      const idx = state.users.findIndex((u) => u.User_ID === action.payload);
      if (idx >= 0) state.users[idx].User_Status = 'flagged';
    },
    deleteUser(state, action) {
      state.users = state.users.filter((u) => u.User_ID !== action.payload);
    },
  },
});

export const {
  login, verify2FA, register, logout,
  updateProfile, changePassword, updatePreferences,
  updateEngineConfig, upgradeTier,
  blockUser, flagUser, deleteUser,
} = authSlice.actions;

export default authSlice.reducer;
