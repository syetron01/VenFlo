import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { authApi, adminApi } from '../api/endpoints';
import { setToken, clearToken, getToken } from '../api/client';
import { ADMIN_DEMO_CODE, isAdminAccount } from '../utils/adminDemo2FA';

const initialState = {
  currentUser: null,
  isAuthenticated: false,
  is2FAVerified: false,
  is2FARequired: false,
  users: [],        // hydrated by fetchUsers (admin screens)
  status: 'idle',      // 'idle' | 'loading' | 'succeeded' | 'failed'
  error: null,
};

function acceptSignIn(state, user, preserveVerified = false) {
  const verified = preserveVerified && state.is2FAVerified && state.isAuthenticated
    && isAdminAccount(state.currentUser) && state.currentUser?.User_ID === user.User_ID;
  state.currentUser = { ...user, User_Role: user.User_Type || user.User_Role };
  state.is2FARequired = isAdminAccount(user) && !verified;
  state.is2FAVerified = !state.is2FARequired;
  state.isAuthenticated = !state.is2FARequired;
}

/* ---------- Async thunks (real API) ---------- */

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async ({ email, remember = false }, { rejectWithValue }) => {
    try {
      const data = await authApi.devLogin(email);
      setToken(data.token, { remember });
      return data.user;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const registerUser = createAsyncThunk(
  'auth/registerUser',
  async ({ firstName, lastName, email }, { rejectWithValue }) => {
    try {
      // Dev mode: generate a deterministic Firebase UID client-side.
      const firebase_uid = `dev-uid-${Date.now()}`;
      const user = await authApi.register({ firstName, lastName, email, firebase_uid });
      setToken(firebase_uid);
      return user;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchProfile = createAsyncThunk(
  'auth/fetchProfile',
  async (_, { rejectWithValue }) => {
    try {
      const user = await authApi.getMe();
      return user;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchUsers = createAsyncThunk(
  'auth/fetchUsers',
  async (params, { rejectWithValue }) => {
    try {
      return await adminApi.listUsers(params || {});
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const updateUserAsync = createAsyncThunk(
  'auth/updateUserAsync',
  async ({ userId, data }, { rejectWithValue }) => {
    try {
      return await adminApi.updateUser(userId, data);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const updateProfileAsync = createAsyncThunk(
  'auth/updateProfileAsync',
  async (data, { rejectWithValue }) => {
    try {
      return await authApi.updateProfile(data);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const updatePreferencesAsync = createAsyncThunk(
  'auth/updatePreferencesAsync',
  async (prefs, { rejectWithValue }) => {
    try {
      return await authApi.updatePreferences(prefs);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const upgradeTierAsync = createAsyncThunk(
  'auth/upgradeTierAsync',
  async (_, { rejectWithValue }) => {
    try {
      const data = await authApi.upgradeTier();
      return data;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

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
        acceptSignIn(state, user);
      }
    },
    verify2FA(state, action) {
      const { code } = action.payload;
      // Demo gate only, never evidence of real MFA. No arbitrary-code bypass.
      if ((state.is2FARequired || !state.is2FAVerified) && isAdminAccount(state.currentUser) && code === ADMIN_DEMO_CODE) {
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
          notifications: { push: true, sms: false },
          theme: 'navy',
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
      state.status = 'idle';
      state.error = null;
      clearToken();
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
    revokeAllSessions(state) {
      state.sessions = state.sessions.filter((s) => s.isCurrent);
    },
  },
  extraReducers: (builder) => {
    builder
      // loginUser
      .addCase(loginUser.pending, (state) => {
        state.currentUser = null;
        state.isAuthenticated = false;
        state.is2FAVerified = false;
        state.is2FARequired = false;
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.status = 'succeeded';
        acceptSignIn(state, action.payload);
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Login failed';
      })
      // registerUser
      .addCase(registerUser.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.status = 'succeeded';
        acceptSignIn(state, action.payload);
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Registration failed';
      })
      // fetchProfile (session restore on refresh)
      .addCase(fetchProfile.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchProfile.fulfilled, (state, action) => {
        state.status = 'succeeded';
        acceptSignIn(state, action.payload, true);
      })
      .addCase(fetchProfile.rejected, (state, action) => {
        state.currentUser = null;
        state.isAuthenticated = false;
        state.is2FAVerified = false;
        state.is2FARequired = false;
        state.status = 'failed';
        state.error = action.payload || 'Session expired';
        clearToken();
      })
      // updatePreferencesAsync
      .addCase(fetchUsers.pending, (state) => {
        state.error = null;
      })
      .addCase(fetchUsers.fulfilled, (state, action) => {
        // Replace unconditionally: an empty user list is a real answer, and
        // falling back to mock data here is what kept the admin screens fake.
        state.users = action.payload.map((u) => ({ ...u, User_Role: u.User_Type }));
      })
      .addCase(fetchUsers.rejected, (state, action) => {
        state.error = action.payload || 'Failed to load users';
      })
      .addCase(updateUserAsync.fulfilled, (state, action) => {
        const i = state.users.findIndex((u) => u.User_ID === action.payload.User_ID);
        const next = { ...action.payload, User_Role: action.payload.User_Type };
        if (i !== -1) state.users[i] = { ...state.users[i], ...next };
      })
      .addCase(updateUserAsync.rejected, (state, action) => {
        state.error = action.payload || 'Failed to update user';
      })
      .addCase(updateProfileAsync.fulfilled, (state, action) => {
        state.currentUser = { ...action.payload, User_Role: action.payload.User_Type };
        // Keep the admin user list in sync with the edited record.
        const i = state.users.findIndex((u) => u.User_ID === action.payload.User_ID);
        if (i !== -1) state.users[i] = { ...state.users[i], ...action.payload };
      })
      .addCase(updateProfileAsync.rejected, (state, action) => {
        state.error = action.payload || 'Failed to save profile';
      })
      .addCase(updatePreferencesAsync.fulfilled, (state, action) => {
        if (state.currentUser) {
          state.currentUser.User_Preferences = { ...state.currentUser.User_Preferences, ...action.payload };
        }
      })
      // upgradeTierAsync
      .addCase(upgradeTierAsync.fulfilled, (state) => {
        if (state.currentUser) {
          state.currentUser.User_Tier = 'premium';
        }
      });
  },
});

export const {
  login, verify2FA, register, logout,
  updateProfile, changePassword, updatePreferences,
  upgradeTier,
  blockUser, flagUser, deleteUser, revokeAllSessions,
} = authSlice.actions;

export default authSlice.reducer;
