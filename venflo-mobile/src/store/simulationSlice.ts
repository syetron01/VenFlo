import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { simulationApi } from '../api/endpoints';
import type {
  SimulationAnalytics,
  SimulationCapabilities,
  SimulationConfig,
  SimulationRunOut,
} from '../api/types';

interface SimulationState {
  runsByProject: Record<number, SimulationRunOut[]>;
  analyticsByRun: Record<number, SimulationAnalytics>;
  capabilitiesByProject: Record<number, SimulationCapabilities>;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: SimulationState = {
  runsByProject: {},
  analyticsByRun: {},
  capabilitiesByProject: {},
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

/** Scenario/activity model for the run-setup UI (premium + owner; 402 for free). */
export const fetchCapabilities = createAsyncThunk(
  'simulation/fetchCapabilities',
  async (projId: number, { rejectWithValue }) => {
    try {
      const capabilities = await simulationApi.capabilities(projId);
      return { projId, capabilities };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const fetchAnalytics = createAsyncThunk(
  'simulation/fetchAnalytics',
  async (params: number | { runId: number; includeTimesteps?: boolean }, { rejectWithValue }) => {
    const { runId, includeTimesteps } =
      typeof params === 'number' ? { runId: params, includeTimesteps: false } : params;
    try {
      const analytics = await simulationApi.getAnalytics(runId, includeTimesteps);
      return { runId, analytics };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

/** Premium, synchronous (~1–8 s): runs the crowd model and returns the full payload. */
export const createRun = createAsyncThunk(
  'simulation/createRun',
  async (params: { projId: number; config: SimulationConfig }, { rejectWithValue }) => {
    try {
      const result = await simulationApi.create(params.projId, params.config);
      return { projId: params.projId, result };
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
      .addCase(fetchCapabilities.fulfilled, (state, action) => {
        state.capabilitiesByProject[action.payload.projId] = action.payload.capabilities;
      })
      .addCase(fetchAnalytics.fulfilled, (state, action) => {
        const { runId, analytics } = action.payload;
        state.analyticsByRun[runId] = {
          ...analytics,
          zone_sources: analytics.zone_sources ?? {},
          zone_assets: analytics.zone_assets ?? {},
        };
      })
      .addCase(createRun.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(createRun.fulfilled, (state, action) => {
        const { projId, result } = action.payload;
        state.status = 'succeeded';
        state.runsByProject[projId] = [
          result.run,
          ...(state.runsByProject[projId] || []).filter((r) => r.Sim_ID !== result.run.Sim_ID),
        ];
        state.analyticsByRun[result.run.Sim_ID] = {
          ...result.analytics,
          ...result.metrics,
          quality: result.quality,
          layout: result.layout,
          engine: result.engine,
          heatmap: result.heatmap,
          per_minute: result.per_minute,
          zone_anchors: result.zone_anchors,
          zone_sources: result.zone_sources ?? {},
          zone_assets: result.zone_assets ?? {},
          bottleneck: result.bottleneck,
          phase: result.phase,
          timesteps: result.timesteps,
        };
      })
      .addCase(createRun.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Simulation failed';
      });
  },
});

export default simulationSlice.reducer;
