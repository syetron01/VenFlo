import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { authApi } from '../api/endpoints';
import { clearToken, setToken } from '../api/client';
import {
  firebaseSignIn,
  firebaseSignOut,
  firebaseSignUp,
  isFirebaseConfigured,
} from '../config/firebase';
import type { BlockedAccountInfo, UserOut, UserPreferences } from '../api/types';

interface AuthState {
  currentUser: UserOut | null;
  isAuthenticated: boolean;
  /** True once the SecureStore token has been checked on launch. */
  bootstrapped: boolean;
  blockedInfo: BlockedAccountInfo | null;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: AuthState = {
  currentUser: null,
  isAuthenticated: false,
  bootstrapped: false,
  blockedInfo: null,
  status: 'idle',
  error: null,
};

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async (params: { email: string; password?: string; remember?: boolean }, { rejectWithValue }) => {
    try {
      let data;
      let mode: 'firebase' | 'session' = 'session';
      if (isFirebaseConfigured) {
        const { idToken } = await firebaseSignIn(params.email, params.password ?? '');
        data = await authApi.login({ idToken });
        mode = 'firebase';
      } else {
        try {
          data = await authApi.devLogin(params.email, params.password);
        } catch (devErr) {
          if ((devErr as { status?: number })?.status === 404 && (devErr as Error)?.message === 'Not found.') {
            throw new Error('Sign-in is unavailable because Firebase is not configured in this app build.');
          }
          throw devErr;
        }
      }
      if (data.requires_2fa || !data.token) {
        throw new Error('Admin accounts must complete sign-in in the web app.');
      }
      await setToken(data.token, mode, params.remember ?? true);
      return data.user;
    } catch (err) {
      const typed = err as Error & { blockedInfo?: BlockedAccountInfo };
      if (typed?.blockedInfo) {
        return rejectWithValue({ message: typed.message, blockedInfo: typed.blockedInfo });
      }
      if (/account has been disabled|user-disabled/i.test(typed?.message || '')) {
        try {
          const status = await authApi.blockStatus(params.email.trim());
          if (status?.blocked && status?.block) {
            return rejectWithValue({
              message: status.block.message || typed.message,
              blockedInfo: status.block,
            });
          }
        } catch {
          // Fall back to original Firebase error message.
        }
      }
      return rejectWithValue(typed.message);
    }
  }
);

export const registerUser = createAsyncThunk(
  'auth/registerUser',
  async (
    params: { firstName: string; lastName: string; email: string; password?: string; termsVersion?: string | null },
    { rejectWithValue }
  ) => {
    try {
      if (isFirebaseConfigured) {
        const displayName = `${params.firstName} ${params.lastName}`.trim();
        const { user: fbUser, idToken } = await firebaseSignUp(params.email, params.password ?? '', displayName);
        try {
          const user = await authApi.register({
            firstName: params.firstName,
            lastName: params.lastName,
            email: params.email,
            firebase_uid: fbUser.uid,
            idToken,
            termsVersion: params.termsVersion,
          });
          await setToken(idToken, 'firebase');
          return user;
        } catch (err) {
          await fbUser.delete().catch(() => {});
          throw err;
        }
      }
      // Dev mode: generate a deterministic Firebase UID client-side when Firebase is not configured.
      const firebase_uid = `dev-uid-${Date.now()}`;
      const user = await authApi.register({ ...params, firebase_uid });
      await setToken(firebase_uid, 'session');
      return user;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

/** Session restore on app launch: if a token is stored, confirm it's still valid. */
export const fetchProfile = createAsyncThunk('auth/fetchProfile', async (_: void, { rejectWithValue }) => {
  try {
    return await authApi.getMe();
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const updateProfileAsync = createAsyncThunk(
  'auth/updateProfileAsync',
  async (data: Parameters<typeof authApi.updateProfile>[0], { rejectWithValue }) => {
    try {
      return await authApi.updateProfile(data);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const updatePreferencesAsync = createAsyncThunk(
  'auth/updatePreferencesAsync',
  async (data: Parameters<typeof authApi.updatePreferences>[0], { rejectWithValue }) => {
    try {
      return await authApi.updatePreferences(data);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const upgradeTierAsync = createAsyncThunk('auth/upgradeTierAsync', async (_: void, { rejectWithValue }) => {
  try {
    await authApi.upgradeTier();
    return true;
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    logout(state) {
      state.currentUser = null;
      state.isAuthenticated = false;
      state.status = 'idle';
      state.error = null;
      clearToken();
      firebaseSignOut().catch(() => {});
    },
    setBootstrapped(state) {
      state.bootstrapped = true;
    },
    setUserTier(state, action: PayloadAction<'free' | 'premium'>) {
      if (state.currentUser) {
        state.currentUser.User_Tier = action.payload;
      }
    },
    setAccountBlocked(state, action: PayloadAction<BlockedAccountInfo>) {
      state.blockedInfo = action.payload;
    },
    clearAccountBlocked(state) {
      state.blockedInfo = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginUser.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action: PayloadAction<UserOut>) => {
        state.status = 'succeeded';
        state.currentUser = action.payload;
        state.isAuthenticated = true;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.status = 'failed';
        const payload = action.payload as string | { message?: string } | undefined;
        state.error = (typeof payload === 'string' ? payload : payload?.message) || 'Login failed';
      })
      .addCase(registerUser.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action: PayloadAction<UserOut>) => {
        state.status = 'succeeded';
        state.currentUser = action.payload;
        state.isAuthenticated = true;
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Registration failed';
      })
      .addCase(fetchProfile.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchProfile.fulfilled, (state, action: PayloadAction<UserOut>) => {
        state.status = 'succeeded';
        state.currentUser = action.payload;
        state.isAuthenticated = true;
        state.bootstrapped = true;
      })
      .addCase(fetchProfile.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Session expired';
        state.isAuthenticated = false;
        state.bootstrapped = true;
        clearToken();
      })
      .addCase(updateProfileAsync.fulfilled, (state, action: PayloadAction<UserOut>) => {
        state.currentUser = action.payload;
      })
      .addCase(updatePreferencesAsync.fulfilled, (state, action: PayloadAction<UserPreferences>) => {
        if (state.currentUser) {
          state.currentUser.User_Preferences = { ...state.currentUser.User_Preferences, ...action.payload };
        }
      })
      .addCase(upgradeTierAsync.fulfilled, (state) => {
        if (state.currentUser) state.currentUser.User_Tier = 'premium';
      });
  },
});

export const { logout, setBootstrapped, setUserTier, setAccountBlocked, clearAccountBlocked } = authSlice.actions;
export default authSlice.reducer;
