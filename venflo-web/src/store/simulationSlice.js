import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { simulationApi } from '../api/endpoints';
import { simulationDebug } from '../features/planner/simulationDebug';

// NOTE: Unlike complianceSlice, there are no normalizers here. The engine and
// the API already use the KB column names (Sim_*, Far_*) and the payload keys
// (heatmap, timesteps, per_minute, bottleneck, zone_anchors) — components
// consume them directly.

const initialState = {
  runs: {},          // hydrated by fetchRuns, keyed by project id
  analytics: {},     // hydrated by fetchAnalytics, keyed by run id
  capabilities: {},  // hydrated by fetchCapabilities, keyed by project id
  capabilitiesLoading: {}, // per-project loading state for capabilities
  capabilitiesError: {},   // per-project error state for capabilities
  jobs: {},         // reconnectable calculation status, keyed by project id
  currentRunId: null,
  status: 'idle',
  error: null,
};

/* ---------- Async thunks (real API) ---------- */

export const ACTIVE_JOB_STATUSES = ['queued', 'running', 'saving', 'cancelling'];

function pollDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException('Stopped watching the simulation', 'AbortError')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

export const createRunAsync = createAsyncThunk(
  'simulation/createRunAsync',
  async ({ projId, config, jobId }, { rejectWithValue, dispatch, signal }) => {
    const started = performance.now();
    simulationDebug('request.started', { projectId: projId, config });
    try {
      let job = jobId ? await simulationApi.job(projId, jobId) : await simulationApi.create(projId, config);
      // Accept the previous synchronous payload during staggered deployments.
      if (job?.run) return { projId, data: job };
      try { sessionStorage.setItem(`venflo.simulation.job.${projId}`, job.id); } catch { /* Storage may be disabled. */ }
      simulationDebug(jobId ? 'job.resumed' : 'job.accepted', job);
      let lastLogged = 0;
      let lastStage;
      let data;
      while (true) {
        if (signal.aborted) throw new DOMException('Stopped watching the simulation', 'AbortError');
        dispatch(jobStatusUpdated({ projId, job }));
        if (job.stage !== lastStage || Date.now() - lastLogged >= 5000 || !ACTIVE_JOB_STATUSES.includes(job.status)) {
          const { diagnostics, ...summary } = job;
          simulationDebug('job.progress', summary);
          lastLogged = Date.now();
          lastStage = job.stage;
          if (!ACTIVE_JOB_STATUSES.includes(job.status)) simulationDebug('job.diagnostics', { jobId: job.id,
            diagnostics, failure: job.failure, stageSeconds: job.stage_seconds });
        }
        if (job.status === 'completed') {
          try {
            data = await simulationApi.jobResult(projId, job.id);
            break;
          } catch (err) {
            if ([401, 402, 403, 404].includes(err.status)) throw err;
            job = { ...job, connection_error: 'Reconnecting to download the recording…' };
            dispatch(jobStatusUpdated({ projId, job }));
            await pollDelay(3000, signal);
            continue;
          }
        }
        if (!ACTIVE_JOB_STATUSES.includes(job.status)) {
          try { sessionStorage.removeItem(`venflo.simulation.job.${projId}`); } catch { /* Optional recovery hint. */ }
          throw new Error(job.error || (job.status === 'cancelled' ? 'Simulation cancelled.' : `Simulation ${job.status}.`));
        }
        await pollDelay(1000, signal);
        try {
          job = await simulationApi.job(projId, job.id);
        } catch (err) {
          if ([401, 402, 403, 404].includes(err.status)) throw err;
          simulationDebug('job.connection-lost', { jobId: job.id, message: err.message }, 'warn');
          job = { ...job, connection_error: 'Reconnecting… Your simulation continues on the server.' };
          dispatch(jobStatusUpdated({ projId, job }));
          await pollDelay(3000, signal);
        }
      }
      simulationDebug('request.completed', { elapsedMs: Math.round(performance.now() - started),
        runId: data?.run?.Sim_ID ?? null, engine: data?.engine ?? null,
        qualityStatus: data?.quality?.status ?? null });
      try { sessionStorage.removeItem(`venflo.simulation.job.${projId}`); } catch { /* Optional recovery hint. */ }
      return { projId, data };
    } catch (err) {
      simulationDebug('request.failed', { elapsedMs: Math.round(performance.now() - started),
        error: { name: err?.name, message: err?.message, status: err?.status ?? null,
          detail: err?.data?.detail ?? null, stack: err?.stack ?? null } }, 'error');
      return rejectWithValue(err.name === 'TimeoutError'
        ? 'Could not confirm the simulation request. Reload this page to reconnect before starting another run.'
        : err.message);
    }
  }
);

export const cancelRunAsync = createAsyncThunk('simulation/cancelRunAsync',
  async ({ projId, jobId }, { dispatch, rejectWithValue }) => {
    try {
      const job = await simulationApi.cancelJob(projId, jobId);
      simulationDebug('job.cancel-requested', { jobId, status: job.status });
      dispatch(jobStatusUpdated({ projId, job }));
      return job;
    } catch (err) { return rejectWithValue(err.message); }
  });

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

export const fetchCapabilitiesAsync = createAsyncThunk(
  'simulation/fetchCapabilitiesAsync',
  async (projId, { rejectWithValue }) => {
    try {
      const data = await simulationApi.capabilities(projId);
      return { projId, data };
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

export const deleteRunAsync = createAsyncThunk(
  'simulation/deleteRunAsync',
  async ({ projId, runId }, { rejectWithValue }) => {
    try {
      await simulationApi.remove(runId);
      return { projId, runId };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

/* ---------- Analytics payload → slice shape ---------- */

function payloadToAnalytics(data) {
  return {
    phase: data.phase || null,
    layout: data.layout || null,
    engine: data.engine || null,
    quality: data.quality || null,
    reproducibility: data.reproducibility || null,
    trials: data.trials || null,
    arrival: data.arrival || null,
    evacuationTravelTime: data.evacuation_travel_time ?? data.metrics?.evacuation_travel_time ?? null,
    evacuationComplete: data.evacuation_complete ?? data.metrics?.evacuation_complete ?? null,
    notEvacuatedCount: data.not_evacuated_count ?? data.metrics?.not_evacuated_count ?? null,
    // POST nests it under `metrics`; GET exposes `agent_count` at the top level
    agentCount: data.agent_count ?? data.metrics?.agent_count ?? null,
    // Run integrity + seating plan. A run that could not seat, place or keep
    // every occupant has to be able to say so on screen rather than presenting
    // a bare percentage as a clean result.
    integrity: {
      requestedOccupancy: data.requested_occupancy ?? data.metrics?.requested_occupancy ?? null,
      spawnFailedCount: data.spawn_failed_count ?? data.metrics?.spawn_failed_count ?? null,
      ejectedCount: data.ejected_count ?? data.metrics?.ejected_count ?? null,
      seatCapacity: data.seat_capacity ?? data.metrics?.seat_capacity ?? null,
      unseatedCount: data.unseated_count ?? data.metrics?.unseated_count ?? null,
      seatedStaticCount: data.seated_static_count ?? data.metrics?.seated_static_count ?? null,
      participantCount: data.participant_count ?? data.metrics?.participant_count ?? null,
      reachedCount: data.reached_count ?? data.metrics?.reached_count ?? null,
      reachDenominator: data.reach_denominator ?? data.metrics?.reach_denominator ?? null,
      occupantLoad: data.occupant_load ?? data.metrics?.occupant_load ?? null,
    },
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
    // Zone provenance — which anchors came from placed assets vs. geometric
    // fallbacks. Both POST responses and GET analytics pass these top-level.
    zoneSources: data.zone_sources || {},
    zoneAssets: data.zone_assets || {},
    // Server-authoritative walking crowd-time shares. These are the same
    // accumulation as the heat map; old payloads simply omit them.
    zoneShares: data.zone_shares || {},
    circulationSharePct: data.circulation_share_pct ?? 0,
    shareBasis: data.share_basis || null,
    sampledTicks: data.sampled_ticks ?? 0,
    bottleneck: data.bottleneck || null,
    timesteps: data.timesteps || null,
    // The server re-derives staleness on every read. Carrying it through means a
    // fresh run or a refetch clears an earlier "Layout changed" instead of the
    // banner sticking for the rest of the session (the spread in the reducers
    // only overrides keys this object actually contains).
    ...('stale' in data ? { stale: Boolean(data.stale) } : {}),
  };
}

const simulationSlice = createSlice({
  name: 'simulation',
  initialState,
  reducers: {
    layoutChanged(state, { payload }) {
      for (const run of state.runs[payload] || []) {
        if (state.analytics[run.Sim_ID]) state.analytics[run.Sim_ID].stale = true;
      }
    },
    jobStatusUpdated(state, action) {
      const { projId, job } = action.payload;
      state.jobs ||= {};
      state.jobs[projId] = job;
    },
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
      // fetchCapabilitiesAsync
      .addCase(fetchCapabilitiesAsync.pending, (state, action) => {
        const projId = action.meta.arg;
        state.capabilitiesLoading ||= {};
        state.capabilitiesError ||= {};
        state.capabilitiesLoading[projId] = true;
        state.capabilitiesError[projId] = null;
      })
      .addCase(fetchCapabilitiesAsync.fulfilled, (state, action) => {
        const { projId, data } = action.payload;
        state.capabilitiesLoading ||= {};
        state.capabilitiesError ||= {};
        state.capabilitiesLoading[projId] = false;
        state.capabilitiesError[projId] = null;
        state.capabilities[projId] = data;
      })
      .addCase(fetchCapabilitiesAsync.rejected, (state, action) => {
        const projId = action.meta.arg;
        state.capabilitiesLoading ||= {};
        state.capabilitiesError ||= {};
        state.capabilitiesLoading[projId] = false;
        state.capabilitiesError[projId] = action.payload || 'Failed to load simulation capabilities';
        state.error = action.payload || 'Failed to load simulation capabilities';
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
      })
      // deleteRunAsync
      .addCase(deleteRunAsync.fulfilled, (state, action) => {
        const { projId, runId } = action.payload;
        if (Array.isArray(state.runs[projId])) {
          state.runs[projId] = state.runs[projId].filter((r) => String(r.Sim_ID) !== String(runId));
        }
        delete state.analytics[runId];
        if (String(state.currentRunId) === String(runId)) {
          state.currentRunId = null;
        }
      });
  },
});

export const { setCurrentRun, jobStatusUpdated, layoutChanged } = simulationSlice.actions;

export default simulationSlice.reducer;
