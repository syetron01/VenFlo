import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { simulationApi } from '../api/endpoints';
import type {
  SimulationAnalytics,
  SimulationCapabilities,
  SimulationConfig,
  SimulationJob,
  SimulationRunOut,
  SimulationRunResult,
} from '../api/types';

interface SimulationState {
  runsByProject: Record<number, SimulationRunOut[]>;
  analyticsByRun: Record<number, SimulationAnalytics>;
  capabilitiesByProject: Record<number, SimulationCapabilities>;
  capabilitiesStatusByProject: Record<number, 'loading' | 'succeeded' | 'failed'>;
  capabilitiesErrorsByProject: Record<number, string | null>;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
  runStatusByProject: Record<number, 'loading' | 'succeeded' | 'failed'>;
  runErrorsByProject: Record<number, string | null>;
  analyticsStatusByRun: Record<number, 'loading' | 'succeeded' | 'failed'>;
  analyticsErrorsByRun: Record<number, string | null>;
  analyticsPendingByRequest: Record<string, boolean>;
  createStatusByProject: Record<number, 'loading' | 'succeeded' | 'failed'>;
  createErrorsByProject: Record<number, string | null>;
  jobsByProject: Record<number, SimulationJob | null>;
}

const initialState: SimulationState = {
  runsByProject: {},
  analyticsByRun: {},
  capabilitiesByProject: {},
  capabilitiesStatusByProject: {},
  capabilitiesErrorsByProject: {},
  status: 'idle',
  error: null,
  runStatusByProject: {},
  runErrorsByProject: {},
  analyticsStatusByRun: {},
  analyticsErrorsByRun: {},
  analyticsPendingByRequest: {},
  createStatusByProject: {},
  createErrorsByProject: {},
  jobsByProject: {},
};

const ACTIVE_JOB_STATUSES = new Set(['queued', 'running', 'saving', 'cancelling']);
const waitForPoll = (signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 1000);
  const abort = () => { clearTimeout(timer); reject(new Error('Stopped watching the simulation.')); };
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
});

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
  async (params: number | { runId: number; includeTimesteps?: boolean; force?: boolean }, { rejectWithValue }) => {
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
      if (typeof params !== 'number' && params.force) return true;
      return !cached || (includeTimesteps && !cached.timesteps);
    },
  }
);

function analyticsRequest(params: number | { runId: number; includeTimesteps?: boolean }) {
  return typeof params === 'number' ? { runId: params, includeTimesteps: false }
    : { runId: params.runId, includeTimesteps: Boolean(params.includeTimesteps) };
}

/** Start or reconnect to a server job, then fetch its completed recording. */
export const createRun = createAsyncThunk(
  'simulation/createRun',
  async (params: { projId: number; config?: SimulationConfig; jobId?: string }, { rejectWithValue, dispatch, signal }) => {
    try {
      if (!params.jobId && !params.config) throw new Error('Simulation setup is missing.');
      let job = params.jobId ? await simulationApi.job(params.projId, params.jobId)
        : await simulationApi.create(params.projId, params.config!);
      let connectionFailures = 0;
      while (ACTIVE_JOB_STATUSES.has(job.status)) {
        dispatch(jobUpdated({ projId: params.projId, job }));
        await waitForPoll(signal);
        try {
          job = await simulationApi.job(params.projId, job.id);
          connectionFailures = 0;
        } catch (error) {
          if (++connectionFailures >= 5) throw new Error('Could not reconnect to the simulation. Reopen this screen to check its progress.');
          dispatch(jobUpdated({ projId: params.projId, job: { ...job, connection_error: 'Reconnecting to the simulation…' } }));
        }
      }
      dispatch(jobUpdated({ projId: params.projId, job }));
      if (job.status !== 'completed') throw new Error(job.error || `Simulation ${job.status}.`);
      let result: SimulationRunResult | undefined;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          result = await simulationApi.jobResult(params.projId, job.id);
          break;
        } catch (error) {
          if (attempt === 4) throw error;
          await waitForPoll(signal);
        }
      }
      if (!result) throw new Error('The simulation recording is unavailable.');
      return { projId: params.projId, result };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  },
  { condition: (params, { getState }) =>
    (getState() as { simulation: SimulationState }).simulation.createStatusByProject[params.projId] !== 'loading' }
);

export const resumeLatestRun = createAsyncThunk('simulation/resumeLatestRun', async (projId: number, { dispatch }) => {
  const job = await simulationApi.latestJob(projId);
  if (job && ACTIVE_JOB_STATUSES.has(job.status)) dispatch(createRun({ projId, jobId: job.id }));
});

export const cancelRun = createAsyncThunk(
  'simulation/cancelRun',
  async ({ projId, jobId }: { projId: number; jobId: string }, { dispatch, rejectWithValue }) => {
    try {
      const job = await simulationApi.cancelJob(projId, jobId);
      dispatch(jobUpdated({ projId, job }));
      return job;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const deleteRun = createAsyncThunk(
  'simulation/deleteRun',
  async ({ projId, runId }: { projId: number; runId: number }, { rejectWithValue }) => {
    try {
      await simulationApi.remove(runId);
      return { projId, runId };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

const simulationSlice = createSlice({
  name: 'simulation',
  initialState,
  reducers: {
    layoutChanged(state, { payload }: { payload: number }) {
      for (const run of state.runsByProject[payload] || []) {
        if (state.analyticsByRun[run.Sim_ID]) state.analyticsByRun[run.Sim_ID].stale = true;
      }
    },
    jobUpdated(state, action: { payload: { projId: number; job: SimulationJob } }) {
      state.jobsByProject[action.payload.projId] = action.payload.job;
    },
  },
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
        const existing = state.runsByProject[action.payload.projId] || [];
        state.runsByProject[action.payload.projId] = [
          ...existing.filter((run) => !action.payload.runs.some((fresh) => fresh.Sim_ID === run.Sim_ID)),
          ...action.payload.runs,
        ];
        state.runStatusByProject[action.payload.projId] = 'succeeded';
      })
      .addCase(fetchRuns.rejected, (state, action) => {
        const projId = projectIdOf(action.meta.arg);
        state.runStatusByProject[projId] = 'failed';
        state.runErrorsByProject[projId] = (action.payload as string) || 'Could not load simulation runs.';
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load simulation runs';
      })
      .addCase(fetchCapabilities.pending, (state, action) => {
        const projId = action.meta.arg;
        state.capabilitiesStatusByProject[projId] = 'loading';
        state.capabilitiesErrorsByProject[projId] = null;
      })
      .addCase(fetchCapabilities.fulfilled, (state, action) => {
        const { projId, capabilities } = action.payload;
        state.capabilitiesByProject[projId] = capabilities;
        state.capabilitiesStatusByProject[projId] = 'succeeded';
        state.capabilitiesErrorsByProject[projId] = null;
      })
      .addCase(fetchCapabilities.rejected, (state, action) => {
        const projId = action.meta.arg;
        state.capabilitiesStatusByProject[projId] = 'failed';
        state.capabilitiesErrorsByProject[projId] =
          (action.payload as string) || 'Could not load scenario options.';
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
      .addCase(createRun.pending, (state, action) => {
        state.status = 'loading';
        state.error = null;
        state.createStatusByProject[action.meta.arg.projId] = 'loading';
        state.createErrorsByProject[action.meta.arg.projId] = null;
      })
      .addCase(createRun.fulfilled, (state, action) => {
        const { projId, result } = action.payload;
        state.status = 'succeeded';
        state.createStatusByProject[projId] = 'succeeded';
        state.createErrorsByProject[projId] = null;
        state.jobsByProject[projId] = null;
        state.runsByProject[projId] = [
          result.run,
          ...(state.runsByProject[projId] || []).filter((r) => r.Sim_ID !== result.run.Sim_ID),
        ];
        state.analyticsByRun[result.run.Sim_ID] = {
          ...result.analytics,
          ...result.metrics,
          stale: result.stale,
          quality: result.quality,
          layout: result.layout,
          engine: result.engine,
          reproducibility: result.reproducibility,
          trials: (result as Record<string, any>).trials ?? null,
          arrival: (result as Record<string, any>).arrival ?? null,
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
        state.createStatusByProject[action.meta.arg.projId] = 'failed';
        state.createErrorsByProject[action.meta.arg.projId] = state.error;
        state.jobsByProject[action.meta.arg.projId] = null;
      })
      .addCase(deleteRun.fulfilled, (state, action) => {
        const { projId, runId } = action.payload;
        if (Array.isArray(state.runsByProject[projId])) {
          state.runsByProject[projId] = state.runsByProject[projId].filter((r) => r.Sim_ID !== runId);
        }
        delete state.analyticsByRun[runId];
      });
  },
});

export const { jobUpdated } = simulationSlice.actions;
export default simulationSlice.reducer;
