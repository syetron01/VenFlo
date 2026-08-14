import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { mockSimulationRuns_p1, mockFlowAnalytics_p1 } from '../data/mockData';
import { simulationApi } from '../api/endpoints';

// NOTE: Unlike complianceSlice, there are no normalizers here. The engine and
// the API already use the KB column names (Sim_*, Far_*) and the payload keys
// (heatmap, timesteps, per_minute, bottleneck, zone_anchors) — components
// consume them directly.

const initialState = {
  runs: { p1: [...mockSimulationRuns_p1] }, // keyed by project id
  analytics: { ...mockFlowAnalytics_p1 },  // keyed by run id
  currentRunId: null,
  status: 'idle',
  error: null,
};

/* ---------- Async thunks (real API) ---------- */

export const createRunAsync = createAsyncThunk(
  'simulation/createRunAsync',
  async ({ projId, config }, { rejectWithValue }) => {
    try {
      const data = await simulationApi.create(projId, config);
      return { projId, data };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchRunsAsync = createAsyncThunk(
  'simulation/fetchRunsAsync',
  async (projId, { rejectWithValue }) => {
    try {
      const runs = await simulationApi.list(projId);
      return { projId, runs };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchAnalyticsAsync = createAsyncThunk(
  'simulation/fetchAnalyticsAsync',
  async ({ runId, includeTimesteps = false }, { rejectWithValue }) => {
    try {
      const data = await simulationApi.getAnalytics(runId, { includeTimesteps });
      return { runId, data };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const exportRunAsync = createAsyncThunk(
  'simulation/exportRunAsync',
  async (runId, { rejectWithValue }) => {
    try {
      const csv = await simulationApi.exportCsv(runId);
      return { runId, csv };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

/* ---------- Analytics payload → slice shape ---------- */

function payloadToAnalytics(data) {
  return {
    phase: data.phase || null,
    // POST nests it under `metrics`; GET exposes `agent_count` at the top level
    agentCount: data.agent_count ?? data.metrics?.agent_count ?? null,
    report: {
      Far_ID: data.Far_ID,
      Sim_ID: data.Sim_ID,
      Far_AvgTimeToZone: data.Far_AvgTimeToZone,
      Far_MaxCrowdCount: data.Far_MaxCrowdCount,
      Far_NearestExitDist: data.Far_NearestExitDist,
      Far_Rset: data.Far_Rset,
      Far_Aset: data.Far_Aset,
      Far_CrowdReachPercent: data.Far_CrowdReachPercent,
      Far_Bottleneck: data.Far_Bottleneck,
      Far_GeneratedAt: data.Far_GeneratedAt,
    },
    heatmap: data.heatmap || null,
    perMinute: data.per_minute || [],
    zoneAnchors: data.zone_anchors || null,
    bottleneck: data.bottleneck || null,
    timesteps: data.timesteps || null,
  };
}

const simulationSlice = createSlice({
  name: 'simulation',
  initialState,
  reducers: {
    setCurrentRun(state, action) {
      state.currentRunId = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      // createRunAsync
      .addCase(createRunAsync.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(createRunAsync.fulfilled, (state, action) => {
        const { projId, data } = action.payload;
        state.status = 'succeeded';
        if (!state.runs[projId]) state.runs[projId] = [];
        state.runs[projId] = [data.run, ...state.runs[projId].filter((r) => r.Sim_ID !== data.run.Sim_ID)];
        const runId = data.run.Sim_ID;
        // POST returns the full engine payload; store it merged with the report
        state.analytics[runId] = {
          ...state.analytics[runId],
          ...payloadToAnalytics({ ...data, ...data.analytics }),
        };
        state.currentRunId = runId;
      })
      .addCase(createRunAsync.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to run simulation';
      })
      // fetchRunsAsync
      .addCase(fetchRunsAsync.fulfilled, (state, action) => {
        const { projId, runs } = action.payload;
        state.runs[projId] = runs;
      })
      .addCase(fetchRunsAsync.rejected, (state, action) => {
        state.error = action.payload || 'Failed to load simulation runs';
      })
      // fetchAnalyticsAsync
      .addCase(fetchAnalyticsAsync.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchAnalyticsAsync.fulfilled, (state, action) => {
        const { runId, data } = action.payload;
        state.status = 'succeeded';
        state.analytics[runId] = {
          ...state.analytics[runId],
          ...payloadToAnalytics(data),
        };
      })
      .addCase(fetchAnalyticsAsync.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load flow analytics';
      });
  },
});

export const { setCurrentRun } = simulationSlice.actions;

export default simulationSlice.reducer;
