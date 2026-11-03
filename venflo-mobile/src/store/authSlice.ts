import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { authApi } from '../api/endpoints';
import { clearToken, setToken } from '../api/client';
import type { UserOut, UserPreferences } from '../api/types';

interface AuthState {
  currentUser: UserOut | null;
  isAuthenticated: boolean;
  /** True once the SecureStore token has been checked on launch. */
  bootstrapped: boolean;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: AuthState = {
  currentUser: null,
  isAuthenticated: false,
  bootstrapped: false,
  status: 'idle',
  error: null,
};

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async (params: { email: string; password?: string }, { rejectWithValue }) => {
    try {
      const data = await authApi.devLogin(params.email, params.password);
      if (data.requires_2fa || !data.token) {
        throw new Error('Admin accounts must complete sign-in in the web app.');
      }
      await setToken(data.token);
      return data.user;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const registerUser = createAsyncThunk(
  'auth/registerUser',
  async (params: { firstName: string; lastName: string; email: string }, { rejectWithValue }) => {
    try {
      // Dev mode: generate a deterministic Firebase UID client-side, exactly
      // as venflo-web's registerUser thunk does — there is no real Firebase
      // sign-up step to obtain a real one from yet.
      const firebase_uid = `dev-uid-${Date.now()}`;
      const user = await authApi.register({ ...params, firebase_uid });
      await setToken(firebase_uid);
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
    },
    setBootstrapped(state) {
      state.bootstrapped = true;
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
        state.error = (action.payload as string) || 'Login failed';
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

export const { logout, setBootstrapped } = authSlice.actions;
export default authSlice.reducer;
