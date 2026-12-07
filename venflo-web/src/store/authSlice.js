import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { authApi, adminApi } from '../api/endpoints';
import { setToken, clearToken } from '../api/client';
import {
  isFirebaseConfigured,
  firebaseSignIn,
  firebaseSignUp,
  firebaseSignOut,
} from '../config/firebase';

const initialState = {
  currentUser: null,
  isAuthenticated: false,
  is2FAVerified: false,
  is2FARequired: false,
  challengeToken: null,
  remember: false,
  blockedInfo: null,
  users: [],        // hydrated by fetchUsers (admin screens)
  status: 'idle',      // 'idle' | 'loading' | 'succeeded' | 'failed'
  error: null,
};

function acceptSignIn(state, user) {
  state.currentUser = { ...user, User_Role: user.User_Type || user.User_Role };
  state.is2FARequired = false;
  state.is2FAVerified = true;
  state.isAuthenticated = true;
  state.challengeToken = null;
  state.remember = false;
  state.blockedInfo = null;
}

/* ---------- Async thunks (real API) ---------- */

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async ({ email, password = '', remember = false }, { rejectWithValue }) => {
    try {
      let data;
      let tokenMode = 'session';
      if (isFirebaseConfigured) {
        const { idToken } = await firebaseSignIn(email, password, { remember });
        data = await authApi.login({ idToken });
        tokenMode = 'firebase';
      } else {
        data = await authApi.devLogin(email, password);
      }
      // Admin sign-in is two steps: the server returns a short-lived challenge
      // after the password (or Firebase Auth), and a session token only after
      // the clock code.
      if (data.requires_2fa) {
        return {
          requires2fa: true,
          user: data.user,
          challengeToken: data.challenge_token,
          remember,
        };
      }
      setToken(data.token, { remember, mode: tokenMode });
      return { requires2fa: false, user: data.user };
    } catch (err) {
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
      if (/account has been disabled|user-disabled/i.test(err?.message || '')) {
        try {
          const status = await authApi.blockStatus(email.trim());
          if (status?.blocked && status?.block) {
            return rejectWithValue({
              message: status.block.message || err.message,
              blockedInfo: status.block,
            });
          }
        } catch {
          // Fall back to original Firebase error message.
        }
      }
      return rejectWithValue(err.message);
    }
  }
);

export const verify2FA = createAsyncThunk(
  'auth/verify2FA',
  async ({ code }, { getState, rejectWithValue }) => {
    const { challengeToken, remember } = getState().auth;
    if (!challengeToken) {
      return rejectWithValue('Your sign-in attempt expired. Enter your password again.');
    }
    try {
      const data = await authApi.verify2FA({ challengeToken, code });
      setToken(data.token, { remember, mode: 'session' });
      return data.user;
    } catch (err) {
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
      return rejectWithValue(err.message);
    }
  }
);

export const registerUser = createAsyncThunk(
  'auth/registerUser',
  async ({ firstName, lastName, email, password = '', termsVersion = null }, { rejectWithValue }) => {
    try {
      if (isFirebaseConfigured) {
        const displayName = `${firstName} ${lastName}`.trim();
        const { user: fbUser, idToken } = await firebaseSignUp(email, password, displayName);
        try {
          const user = await authApi.register({
            firstName,
            lastName,
            email,
            firebase_uid: fbUser.uid,
            idToken,
            termsVersion,
          });
          setToken(idToken, { remember: true, mode: 'firebase' });
          return user;
        } catch (err) {
          await fbUser.delete().catch(() => {});
          throw err;
        }
      }
      // Dev mode: generate a deterministic Firebase UID client-side.
      const firebase_uid = `dev-uid-${Date.now()}`;
      const user = await authApi.register({ firstName, lastName, email, firebase_uid, termsVersion });
      setToken(firebase_uid, { remember: true, mode: 'session' });
      return user;
    } catch (err) {
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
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
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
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
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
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
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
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
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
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
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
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
      if (err?.blockedInfo) {
        return rejectWithValue({ message: err.message, blockedInfo: err.blockedInfo });
      }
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
    setAccountBlocked(state, action) {
      state.blockedInfo = action.payload;
    },
    clearAccountBlocked(state) {
      state.blockedInfo = null;
    },
    logout(state) {
      state.currentUser = null;
      state.isAuthenticated = false;
      state.is2FAVerified = false;
      state.is2FARequired = false;
      state.challengeToken = null;
      state.remember = false;
      state.status = 'idle';
      state.error = null;
      clearToken();
      firebaseSignOut().catch(() => {});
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
    setUserTier(state, action) {
      if (state.currentUser && action.payload) {
        state.currentUser.User_Tier = action.payload;
        const idx = state.users.findIndex((u) => u.User_ID === state.currentUser.User_ID);
        if (idx >= 0) state.users[idx].User_Tier = action.payload;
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
        const { requires2fa, user, challengeToken, remember } = action.payload;
        if (requires2fa) {
          state.currentUser = { ...user, User_Role: user.User_Type || user.User_Role };
          state.challengeToken = challengeToken;
          state.remember = remember;
          state.isAuthenticated = false;
          state.is2FAVerified = false;
          state.is2FARequired = true;
          return;
        }
        acceptSignIn(state, user);
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Login failed';
      })
      // verify2FA — second step for admin sign-in
      .addCase(verify2FA.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(verify2FA.fulfilled, (state, action) => {
        state.status = 'succeeded';
        acceptSignIn(state, action.payload);
      })
      .addCase(verify2FA.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Verification failed';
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
        acceptSignIn(state, action.payload);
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
  login, register, logout,
  setAccountBlocked, clearAccountBlocked,
  updateProfile, changePassword, updatePreferences,
  upgradeTier, setUserTier,
  blockUser, flagUser, deleteUser, revokeAllSessions,
} = authSlice.actions;

export default authSlice.reducer;
