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
  runStatusByProject: Record<number, 'loading' | 'succeeded' | 'failed'>;
  runErrorsByProject: Record<number, string | null>;
  analyticsStatusByRun: Record<number, 'loading' | 'succeeded' | 'failed'>;
  analyticsErrorsByRun: Record<number, string | null>;
  analyticsPendingByRequest: Record<string, boolean>;
}

const initialState: SimulationState = {
  runsByProject: {},
  analyticsByRun: {},
  capabilitiesByProject: {},
  status: 'idle',
  error: null,
  runStatusByProject: {},
  runErrorsByProject: {},
  analyticsStatusByRun: {},
  analyticsErrorsByRun: {},
  analyticsPendingByRequest: {},
};

/** Free-tier accounts get a 402 here — callers should check User_Tier first
 *  and skip this fetch entirely rather than surfacing a network error. */
type RunsRequest = number | { projId: number; force?: boolean };
const projectIdOf = (request: RunsRequest) => typeof request === 'number' ? request : request.projId;
export const fetchRuns = createAsyncThunk('simulation/fetchRuns', async (request: RunsRequest, { rejectWithValue }) => {
  const projId = projectIdOf(request);
  try {
    const runs = await simulationApi.list(projId);
    return { projId, runs };
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
}, {
  condition: (request, { getState }) => {
    const state = (getState() as { simulation: SimulationState }).simulation;
    const projId = projectIdOf(request);
    if (state.runStatusByProject[projId] === 'loading') return false;
    return (typeof request !== 'number' && request.force) || state.runsByProject[projId] === undefined;
  },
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
  },
  {
    condition: (params, { getState }) => {
      const { runId, includeTimesteps } = analyticsRequest(params);
      const state = (getState() as { simulation: SimulationState }).simulation;
      if (state.analyticsPendingByRequest[`${runId}:${includeTimesteps}`]) return false;
      const cached = state.analyticsByRun[runId];
      return !cached || (includeTimesteps && !cached.timesteps);
    },
  }
);

function analyticsRequest(params: number | { runId: number; includeTimesteps?: boolean }) {
  return typeof params === 'number' ? { runId: params, includeTimesteps: false }
    : { runId: params.runId, includeTimesteps: Boolean(params.includeTimesteps) };
}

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
      .addCase(fetchRuns.pending, (state, action) => {
        const projId = projectIdOf(action.meta.arg);
        state.runStatusByProject[projId] = 'loading';
        state.runErrorsByProject[projId] = null;
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchRuns.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.runsByProject[action.payload.projId] = action.payload.runs;
        state.runStatusByProject[action.payload.projId] = 'succeeded';
      })
      .addCase(fetchRuns.rejected, (state, action) => {
        const projId = projectIdOf(action.meta.arg);
        state.runStatusByProject[projId] = 'failed';
        state.runErrorsByProject[projId] = (action.payload as string) || 'Could not load simulation runs.';
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load simulation runs';
      })
      .addCase(fetchCapabilities.fulfilled, (state, action) => {
        state.capabilitiesByProject[action.payload.projId] = action.payload.capabilities;
      })
      .addCase(fetchAnalytics.pending, (state, action) => {
        const { runId, includeTimesteps } = analyticsRequest(action.meta.arg);
        state.analyticsPendingByRequest[`${runId}:${includeTimesteps}`] = true;
        state.analyticsStatusByRun[runId] = 'loading';
        state.analyticsErrorsByRun[runId] = null;
      })
      .addCase(fetchAnalytics.fulfilled, (state, action) => {
        const { runId, analytics } = action.payload;
        const { includeTimesteps } = analyticsRequest(action.meta.arg);
        delete state.analyticsPendingByRequest[`${runId}:${includeTimesteps}`];
        state.analyticsStatusByRun[runId] = 'succeeded';
        const previous = state.analyticsByRun[runId];
        state.analyticsByRun[runId] = {
          ...previous,
          ...analytics,
          timesteps: analytics.timesteps ?? previous?.timesteps,
          zone_sources: analytics.zone_sources ?? {},
          zone_assets: analytics.zone_assets ?? {},
        };
      })
      .addCase(fetchAnalytics.rejected, (state, action) => {
        const { runId, includeTimesteps } = analyticsRequest(action.meta.arg);
        delete state.analyticsPendingByRequest[`${runId}:${includeTimesteps}`];
        state.analyticsStatusByRun[runId] = 'failed';
        state.analyticsErrorsByRun[runId] = (action.payload as string) || 'Could not load analytics.';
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
