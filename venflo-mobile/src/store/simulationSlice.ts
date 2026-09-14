import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { simulationApi } from '../api/endpoints';
import type { FlowAnalyticsOut, SimulationRunOut } from '../api/types';

interface SimulationState {
  runsByProject: Record<number, SimulationRunOut[]>;
  analyticsByRun: Record<number, FlowAnalyticsOut>;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: SimulationState = {
  runsByProject: {},
  analyticsByRun: {},
  status: 'idle',
  error: null,
};

/** Free-tier accounts get a 402 here — callers should check User_Tier first
 *  and skip this fetch entirely rather than surfacing a network error. */
export const fetchRuns = createAsyncThunk('simulation/fetchRuns', async (projId: number, { rejectWithValue }) => {
  try {
    const runs = await simulationApi.list(projId);
    return { projId, runs };
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const fetchAnalytics = createAsyncThunk(
  'simulation/fetchAnalytics',
  async (runId: number, { rejectWithValue }) => {
    try {
      const analytics = await simulationApi.getAnalytics(runId);
      return { runId, analytics };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

const simulationSlice = createSlice({
  name: 'simulation',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchRuns.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchRuns.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.runsByProject[action.payload.projId] = action.payload.runs;
      })
      .addCase(fetchRuns.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load simulation runs';
      })
      .addCase(fetchAnalytics.fulfilled, (state, action) => {
        state.analyticsByRun[action.payload.runId] = action.payload.analytics;
      });
  },
});

export default simulationSlice.reducer;
