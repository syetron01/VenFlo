import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { projectApi, canvasApi, assistantApi } from '../api/endpoints';

const initialState = {
  projects: [],     // hydrated by fetchProjects
  currentProject: null,
  placements: {},   // hydrated by fetchPlacementsAsync, keyed by project id
  projectStats: {}, // hydrated by fetchProjectStats, keyed by project id
  solverResult: null, // last auto-arrange verdict: { projectId, summary, notes }
  status: 'idle',
  error: null,
};

/* ---------- Normalizers: API shape → frontend shape ---------- */

function normalizeProject(apiProject) {
  return {
    ...apiProject,
    Proj_UserID: apiProject.Owner_ID,
    Proj_VenueTypeID: apiProject.Vntyp_ID,
    // Proj_SafetyScore is the data-dictionary name for the compliance
    // percentage; the API returns null when a project has never been checked.
    // Keep null rather than coercing to 0 — "not checked" and "0% compliant"
    // are different claims, and defaulting to 0 made every project read as a
    // failure on the dashboard.
    Proj_ComplianceScore: apiProject.Proj_SafetyScore ?? null,
    Proj_OptimizationScore: apiProject.Proj_OptimizationScore ?? null,
    Proj_LastCheckedAt: apiProject.Proj_LastCheckedAt ?? null,
    Proj_Stability: apiProject.Proj_Stability ?? 'stable',
  };
}

function normalizePlacement(apiPlacement) {
  return {
    ...apiPlacement,
    AsstP_ProjID: apiPlacement.Proj_ID,
    AsstP_AssetID: apiPlacement.Asset_ID,
  };
}

/* Version rows arrive as ProjV_*; the version-history modal speaks camelCase. */
function normalizeVersion(v) {
  return {
    id: v.ProjV_ID,
    version: v.ProjV_Version,
    date: v.ProjV_CreatedAt || null,
    safetyCompliance: v.ProjV_SafetyCompliance,
    changes: v.ProjV_Changes || '',
  };
}

/* ---------- Async thunks (real API) ---------- */

export const fetchProjects = createAsyncThunk(
  'projects/fetchProjects',
  async (_, { rejectWithValue }) => {
    try {
      const data = await projectApi.list({ limit: 100 });
      return data.items.map(normalizeProject);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchProjectStats = createAsyncThunk(
  'projects/fetchProjectStats',
  async (projectId, { rejectWithValue }) => {
    try {
      const versions = await projectApi.stats(projectId);
      return { projectId, versions: versions.map(normalizeVersion) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const createProjectAsync = createAsyncThunk(
  'projects/createProjectAsync',
  async (payload, { rejectWithValue }) => {
    try {
      // Coerce to int — server IDs are integers; guard against stale mock string IDs.
      // Number(null) is 0, which is finite, so the old guard turned "no venue
      // type selected" into Vntyp_ID 0 and the insert died on a foreign key.
      // Venue type IDs are positive, so require that explicitly.
      const venueTypeId = Number(payload.venueTypeId);
      const created = await projectApi.create({
        Proj_Name: payload.name,
        Vntyp_ID: Number.isInteger(venueTypeId) && venueTypeId > 0 ? venueTypeId : null,
        Proj_VenueName: payload.venueName,
        Proj_EventDate: payload.eventDate,
        Proj_Occupancy: payload.occupancy ? Number(payload.occupancy) : null,
        // Audited as the creation method (Custom / AI-Assisted / Snap-a-Photos).
        CreationMode: payload.creationMode || null,
        Proj_Status: payload.status || 'draft',
        Proj_OccupancyClass: payload.occupancyClass !== undefined ? payload.occupancyClass : null,
        Proj_OccupancyClassConfirmed: Boolean(payload.occupancyClassConfirmed),
      });
      return normalizeProject(created);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const updateProjectAsync = createAsyncThunk(
  'projects/updateProjectAsync',
  async ({ projectId, updates }, { rejectWithValue }) => {
    try {
      const updated = await projectApi.update(projectId, updates);
      return normalizeProject(updated);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const deleteProjectAsync = createAsyncThunk(
  'projects/deleteProjectAsync',
  async (projectId, { rejectWithValue }) => {
    try {
      await projectApi.remove(projectId);
      return projectId;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const duplicateProjectAsync = createAsyncThunk(
  'projects/duplicateProjectAsync',
  async (projectId, { rejectWithValue }) => {
    try {
      const dup = await projectApi.duplicate(projectId);
      return normalizeProject(dup);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchPlacementsAsync = createAsyncThunk(
  'projects/fetchPlacementsAsync',
  async (projectId, { rejectWithValue }) => {
    try {
      const placements = await canvasApi.listPlacements(projectId);
      return { projectId, placements: placements.map(normalizePlacement) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const addPlacementAsync = createAsyncThunk(
  'projects/addPlacementAsync',
  async ({ projectId, placement }, { rejectWithValue }) => {
    try {
      const created = await canvasApi.addPlacement(projectId, {
        Asset_ID: placement.AsstP_AssetID ?? placement.Asset_ID,
        AsstP_X: placement.AsstP_X,
        AsstP_Y: placement.AsstP_Y,
        AsstP_Rotation: placement.AsstP_Rotation ?? 0,
        AsstP_Width: placement.AsstP_Width,
        AsstP_Height: placement.AsstP_Height,
        AsstP_Label: placement.AsstP_Label,
        ...(placement.AsstP_Config !== undefined ? { AsstP_Config: placement.AsstP_Config } : {}),
      });
      return { projectId, placement: normalizePlacement(created) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const updatePlacementAsync = createAsyncThunk(
  'projects/updatePlacementAsync',
  async ({ projectId, placementId, updates }, { rejectWithValue }) => {
    try {
      await canvasApi.updatePlacement(projectId, placementId, updates);
      return { projectId, placementId, updates };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const removePlacementAsync = createAsyncThunk(
  'projects/removePlacementAsync',
  async ({ projectId, placementId }, { rejectWithValue }) => {
    try {
      await canvasApi.removePlacement(projectId, placementId);
      return { projectId, placementId };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const addPlacementsBatchAsync = createAsyncThunk(
  'projects/addPlacementsBatchAsync',
  async ({ projectId, placements }, { rejectWithValue }) => {
    try {
      const payloads = placements.map((placement) => ({
        Asset_ID: placement.AsstP_AssetID ?? placement.Asset_ID,
        AsstP_X: placement.AsstP_X,
        AsstP_Y: placement.AsstP_Y,
        AsstP_Rotation: placement.AsstP_Rotation ?? 0,
        AsstP_Width: placement.AsstP_Width,
        AsstP_Height: placement.AsstP_Height,
        AsstP_Label: placement.AsstP_Label,
        ...(placement.AsstP_Config !== undefined ? { AsstP_Config: placement.AsstP_Config } : {}),
      }));
      const created =
        payloads.length > 1 && typeof canvasApi.addPlacementsBatch === 'function'
          ? await canvasApi.addPlacementsBatch(projectId, payloads)
          : await Promise.all(payloads.map((p) => canvasApi.addPlacement(projectId, p)));
      return { projectId, placements: (created || []).map(normalizePlacement) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const removePlacementsBatchAsync = createAsyncThunk(
  'projects/removePlacementsBatchAsync',
  async ({ projectId, placementIds }, { rejectWithValue }) => {
    try {
      if (placementIds.length > 1 && typeof canvasApi.removePlacementsBatch === 'function') {
        await canvasApi.removePlacementsBatch(projectId, placementIds);
      } else {
        await Promise.all(placementIds.map((placementId) => canvasApi.removePlacement(projectId, placementId)));
      }
      return { projectId, placementIds };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const autoArrangeAsync = createAsyncThunk(
  'projects/autoArrangeAsync',
  // Takes a bare project id (arrange what is on the canvas) or
  // `{ projectId, generate: true }` (synthesise a layout from the headcount) or
  // `{ projectId, preview: true }` or `{ projectId, apply: true, body }`.
  async (arg, { rejectWithValue }) => {
    const {
      projectId,
      generate = false,
      preview = false,
      apply = false,
      body = null,
    } = typeof arg === 'object' && arg !== null ? arg : { projectId: arg };
    try {
      // The solver returns its own compliance verdict and whatever it could
      // not fit, alongside the placements — see canvas/router.auto_arrange.
      const res = await canvasApi.autoArrange(projectId, { generate, preview, apply, body });
      return {
        projectId,
        preview: Boolean(res.preview),
        applied: Boolean(res.applied),
        placements: (res.placements || []).map(normalizePlacement),
        summary: res.summary || null,
        before_summary: res.before_summary || null,
        after_summary: res.after_summary || null,
        notes: res.notes || null,
        diff: res.diff || null,
        stats: res.stats || null,
        no_useful_changes: Boolean(res.no_useful_changes),
        explanation: res.explanation || '',
        layout_fingerprint: res.layout_fingerprint || null,
        venue_issues: res.venue_issues || [],
      };
    } catch (err) {
      // The status is what tells a stale preview (409) apart from a dropped
      // connection, so it has to survive the thunk rather than be re-parsed
      // out of the message text.
      return rejectWithValue({ message: err?.message || 'Auto-Arrange failed.', status: err?.status ?? null });
    }
  }
);

export const assistantChatAsync = createAsyncThunk(
  'projects/assistantChatAsync',
  async ({ projectId, message, history, focus, previous, screen, preview = false, approve, proposal_id, layout_fingerprint, selected_placement_id }, { rejectWithValue }) => {
    try {
      const payload = { message, history, focus, previous, screen, preview };
      if (approve !== undefined) payload.approve = approve;
      if (proposal_id !== undefined) payload.proposal_id = proposal_id;
      if (layout_fingerprint !== undefined) payload.layout_fingerprint = layout_fingerprint;
      if (selected_placement_id != null) payload.selected_placement_id = selected_placement_id;
      const res = await assistantApi.chat(projectId, payload);
      return {
        projectId,
        ...res,
        preview: Boolean(res?.preview),
        placements: (res.placements || []).map(normalizePlacement),
      };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const assistantBriefAsync = createAsyncThunk(
  'projects/assistantBriefAsync',
  async ({ projectId, ...payload }, { rejectWithValue }) => {
    try {
      const res = await assistantApi.generateFromBrief(projectId, payload);
      return {
        projectId,
        ...res,
        preview: Boolean(res?.preview),
        placements: (res.placements || []).map(normalizePlacement),
      };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const assistantUndoAsync = createAsyncThunk(
  'projects/assistantUndoAsync',
  async ({ projectId, undo }, { rejectWithValue }) => {
    try {
      const res = await assistantApi.undo(projectId, undo);
      return {
        projectId,
        ...res,
        preview: Boolean(res?.preview),
        placements: (res.placements || []).map(normalizePlacement),
      };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const clearCanvasAsync = createAsyncThunk(
  'projects/clearCanvasAsync',
  async (projectId, { rejectWithValue }) => {
    try {
      await canvasApi.clearPlacements(projectId);
      return projectId;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const projectSlice = createSlice({
  name: 'projects',
  initialState,
  reducers: {
    liveSnapshot(state, { payload }) {
      const project = normalizeProject(payload.project);
      const index = state.projects.findIndex((p) => p.Proj_ID === project.Proj_ID);
      if (index >= 0) state.projects[index] = project;
      if (state.currentProject?.Proj_ID === project.Proj_ID) state.currentProject = project;
      state.placements[project.Proj_ID] = payload.placements.map(normalizePlacement);
    },
    setCurrentProject(state, action) {
      state.currentProject = state.projects.find((p) => p.Proj_ID === action.payload) || null;
    },
    createProject(state, action) {
      const newProject = {
        Proj_ID: `p${state.projects.length + 1}`,
        Proj_UserID: action.payload.userId,
        Proj_Name: action.payload.name,
        Proj_VenueTypeID: action.payload.venueTypeId || 'vt1',
        Proj_VenueName: action.payload.venueName || 'Untitled Venue',
        Proj_EventDate: action.payload.eventDate || new Date().toISOString().split('T')[0],
        Proj_Status: 'draft',
        Proj_OccupancyClass: null,
        Proj_OccupancyClassConfirmed: false,
        Proj_ComplianceScore: 0,
        Proj_OptimizationScore: 0,
        Proj_Occupancy: 0,
        Proj_Stability: 'stable',
        Proj_CreatedAt: new Date().toISOString(),
        Proj_UpdatedAt: new Date().toISOString(),
        Proj_Thumbnail: null,
        Proj_Version: 1,
      };
      state.projects.push(newProject);
      state.placements[newProject.Proj_ID] = [];
      state.currentProject = newProject;
    },
    deleteProject(state, action) {
      state.projects = state.projects.filter((p) => p.Proj_ID !== action.payload);
      if (state.currentProject?.Proj_ID === action.payload) state.currentProject = null;
    },
    duplicateProject(state, action) {
      const original = state.projects.find((p) => p.Proj_ID === action.payload);
      if (original) {
        const dup = {
          ...original,
          Proj_ID: `p${state.projects.length + 1}`,
          Proj_Name: `${original.Proj_Name} (Copy)`,
          Proj_CreatedAt: new Date().toISOString(),
          Proj_UpdatedAt: new Date().toISOString(),
          Proj_Version: 1,
        };
        state.projects.push(dup);
        if (state.placements[original.Proj_ID]) {
          state.placements[dup.Proj_ID] = state.placements[original.Proj_ID].map((p) => ({
            ...p,
            AsstP_ID: p.AsstP_ID + '_dup',
            AsstP_ProjID: dup.Proj_ID,
          }));
        }
      }
    },
    addPlacement(state, action) {
      const { projectId, placement } = action.payload;
      if (!state.placements[projectId]) state.placements[projectId] = [];
      state.placements[projectId].push({
        AsstP_ID: `ap${Date.now()}`,
        AsstP_ProjID: projectId,
        ...placement,
      });
    },
    updatePlacement(state, action) {
      const { projectId, placementId, updates } = action.payload;
      const list = state.placements[projectId];
      if (list) {
        const idx = list.findIndex((p) => p.AsstP_ID === placementId);
        if (idx >= 0) Object.assign(list[idx], updates);
      }
    },
    removePlacement(state, action) {
      const { projectId, placementId } = action.payload;
      if (state.placements[projectId]) {
        state.placements[projectId] = state.placements[projectId].filter(
          (p) => p.AsstP_ID !== placementId
        );
      }
    },
    addPlacementsOptimistic(state, action) {
      const { projectId, placements } = action.payload;
      if (!state.placements[projectId]) state.placements[projectId] = [];
      state.placements[projectId].push(...placements);
    },
    reconcileOptimisticPlacements(state, action) {
      const { projectId, replacements } = action.payload;
      const list = state.placements[projectId];
      if (!list) return;
      const byTemp = new Map(replacements.map((r) => [String(r.tempId), r.placement]));
      for (let i = 0; i < list.length; i += 1) {
        const persisted = byTemp.get(String(list[i].AsstP_ID));
        if (persisted) {
          // Preserve any local coordinate/dimension/label edits made while the create was in flight.
          list[i] = {
            ...persisted,
            AsstP_X: list[i].AsstP_X,
            AsstP_Y: list[i].AsstP_Y,
            AsstP_Rotation: list[i].AsstP_Rotation,
            AsstP_Width: list[i].AsstP_Width,
            AsstP_Height: list[i].AsstP_Height,
            AsstP_Label: list[i].AsstP_Label,
          };
        }
      }
    },
    removePlacementsOptimistic(state, action) {
      const { projectId, placementIds } = action.payload;
      const list = state.placements[projectId];
      if (!list) return;
      const drop = new Set(placementIds.map(String));
      state.placements[projectId] = list.filter((p) => !drop.has(String(p.AsstP_ID)));
    },
    restorePlacements(state, action) {
      const { projectId, placements } = action.payload;
      if (!state.placements[projectId]) state.placements[projectId] = [];
      const existing = new Set(state.placements[projectId].map((p) => String(p.AsstP_ID)));
      for (const p of placements) {
        if (!existing.has(String(p.AsstP_ID))) {
          state.placements[projectId].push(p);
        }
      }
    },
    autoArrange(state, action) {
      // Mock: set pre-defined sensible positions
      const { projectId } = action.payload;
      state.placements[projectId] = [
        { AsstP_ID: 'ap_auto1', AsstP_ProjID: projectId, AsstP_AssetID: 'a6', AsstP_X: 10, AsstP_Y: 2, AsstP_Rotation: 0, AsstP_Width: 4.0, AsstP_Height: 3.0, AsstP_Label: 'Stage' },
        { AsstP_ID: 'ap_auto2', AsstP_ProjID: projectId, AsstP_AssetID: 'a9', AsstP_X: 1, AsstP_Y: 1, AsstP_Rotation: 0, AsstP_Width: 2.0, AsstP_Height: 0.6, AsstP_Label: 'Registration' },
        { AsstP_ID: 'ap_auto3', AsstP_ProjID: projectId, AsstP_AssetID: 'a10', AsstP_X: 17, AsstP_Y: 12, AsstP_Rotation: 0, AsstP_Width: 3.0, AsstP_Height: 0.8, AsstP_Label: 'Buffet' },
        { AsstP_ID: 'ap_auto4', AsstP_ProjID: projectId, AsstP_AssetID: 'a1', AsstP_X: 4, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table A' },
        { AsstP_ID: 'ap_auto5', AsstP_ProjID: projectId, AsstP_AssetID: 'a1', AsstP_X: 7, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table B' },
        { AsstP_ID: 'ap_auto6', AsstP_ProjID: projectId, AsstP_AssetID: 'a1', AsstP_X: 10, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table C' },
        { AsstP_ID: 'ap_auto7', AsstP_ProjID: projectId, AsstP_AssetID: 'a1', AsstP_X: 13, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 1.5, AsstP_Height: 1.5, AsstP_Label: 'Table D' },
        { AsstP_ID: 'ap_auto8', AsstP_ProjID: projectId, AsstP_AssetID: 'a12', AsstP_X: 0.5, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 0.4, AsstP_Height: 0.3, AsstP_Label: 'Fire Ext. L' },
        { AsstP_ID: 'ap_auto9', AsstP_ProjID: projectId, AsstP_AssetID: 'a12', AsstP_X: 19.5, AsstP_Y: 7, AsstP_Rotation: 0, AsstP_Width: 0.4, AsstP_Height: 0.3, AsstP_Label: 'Fire Ext. R' },
      ];
    },
    clearCanvas(state, action) {
      const { projectId } = action.payload;
      state.placements[projectId] = [];
    },
    updateProjectCompliance(state, action) {
      const { projectId, score } = action.payload;
      const proj = state.projects.find((p) => p.Proj_ID === projectId);
      if (proj) {
        proj.Proj_ComplianceScore = score;
        proj.Proj_UpdatedAt = new Date().toISOString();
      }
    },
    setProjectVersion(state, action) {
      // A successful "Save version" returns the new counter; mirror it so the
      // project register's Version chip is not stale until the next fetch.
      const { projectId, version } = action.payload;
      const proj = state.projects.find((p) => String(p.Proj_ID) === String(projectId));
      if (proj) proj.Proj_Version = version;
      if (state.currentProject && String(state.currentProject.Proj_ID) === String(projectId)) {
        state.currentProject.Proj_Version = version;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      // fetchProjects
      .addCase(fetchProjects.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchProjects.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.projects = action.payload;
      })
      .addCase(fetchProjects.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load projects';
      })
      // fetchProjectStats
      .addCase(fetchProjectStats.fulfilled, (state, action) => {
        state.projectStats[action.payload.projectId] = action.payload.versions;
      })
      // createProjectAsync
      .addCase(createProjectAsync.fulfilled, (state, action) => {
        state.projects.push(action.payload);
        state.placements[action.payload.Proj_ID] = [];
        state.currentProject = action.payload;
      })
      .addCase(createProjectAsync.rejected, (state, action) => {
        state.error = action.payload || 'Failed to create project';
      })
      // updateProjectAsync
      .addCase(updateProjectAsync.fulfilled, (state, action) => {
        const idx = state.projects.findIndex((p) => String(p.Proj_ID) === String(action.payload.Proj_ID));
        if (idx >= 0) state.projects[idx] = { ...state.projects[idx], ...action.payload };
        if (state.currentProject && String(state.currentProject.Proj_ID) === String(action.payload.Proj_ID)) {
          state.currentProject = { ...state.currentProject, ...action.payload };
        }
      })
      // deleteProjectAsync
      .addCase(deleteProjectAsync.fulfilled, (state, action) => {
        state.projects = state.projects.filter((p) => p.Proj_ID !== action.payload);
        if (state.currentProject?.Proj_ID === action.payload) state.currentProject = null;
      })
      // duplicateProjectAsync
      .addCase(duplicateProjectAsync.fulfilled, (state, action) => {
        state.projects.push(action.payload);
        state.placements[action.payload.Proj_ID] = [];
      })
      // fetchPlacementsAsync
      .addCase(fetchPlacementsAsync.fulfilled, (state, action) => {
        state.placements[action.payload.projectId] = action.payload.placements;
      })
      // addPlacementAsync
      .addCase(addPlacementAsync.fulfilled, (state, action) => {
        const { projectId, placement } = action.payload;
        if (!state.placements[projectId]) state.placements[projectId] = [];
        state.placements[projectId].push(placement);
      })
      // updatePlacementAsync
      .addCase(updatePlacementAsync.fulfilled, (state, action) => {
        const { projectId, placementId, updates } = action.payload;
        const list = state.placements[projectId];
        if (list) {
          const idx = list.findIndex((p) => p.AsstP_ID === placementId);
          if (idx >= 0) Object.assign(list[idx], updates);
        }
      })
      // removePlacementAsync
      .addCase(removePlacementAsync.fulfilled, (state, action) => {
        const { projectId, placementId } = action.payload;
        if (state.placements[projectId]) {
          state.placements[projectId] = state.placements[projectId].filter(
            (p) => p.AsstP_ID !== placementId
          );
        }
      })
      // autoArrangeAsync
      .addCase(autoArrangeAsync.fulfilled, (state, action) => {
        if (!action.payload.preview) {
          state.placements[action.payload.projectId] = action.payload.placements;
        }
        // Kept so Review & Confirm can report what the solver actually
        // achieved instead of asserting success.
        state.solverResult = {
          projectId: action.payload.projectId,
          summary: action.payload.summary,
          before_summary: action.payload.before_summary,
          after_summary: action.payload.after_summary,
          notes: action.payload.notes,
          preview: action.payload.preview,
          diff: action.payload.diff,
          stats: action.payload.stats,
          no_useful_changes: action.payload.no_useful_changes,
          explanation: action.payload.explanation,
          layout_fingerprint: action.payload.layout_fingerprint,
          venue_issues: action.payload.venue_issues,
        };
      })
      // clearCanvasAsync
      .addCase(clearCanvasAsync.fulfilled, (state, action) => {
        state.placements[action.payload] = [];
      })
      // Layout Assistant — a chat turn and its undo both return the layout as
      // stored plus the rule engine's fresh verdict on it, so the canvas, the
      // review banner and the project's score stay in step with what the
      // planner just asked for.
      .addMatcher(
        (action) => action.type === assistantChatAsync.fulfilled.type
          || action.type === assistantBriefAsync.fulfilled.type
          || action.type === assistantUndoAsync.fulfilled.type,
        (state, action) => {
          const { projectId, placements, summary, changed, preview } = action.payload || {};
          if (preview) return;
          if (placements) state.placements[projectId] = placements;
          // A question changes nothing, so it must not overwrite the verdict
          // the Review screen is showing for the generated layout.
          if (summary && changed !== false) {
            state.solverResult = { projectId, summary, notes: state.solverResult?.notes ?? null };
            const proj = state.projects.find((p) => String(p.Proj_ID) === String(projectId));
            if (proj) proj.Proj_ComplianceScore = summary.score ?? proj.Proj_ComplianceScore;
          }
        }
      )
      // Canvas writes previously had ONLY .fulfilled handlers, so a failed
      // save left the optimistic change on screen and surfaced nothing — the
      // user believed their layout was persisted when it was not. Any canvas
      // write that fails now records the error, and the editor refetches from
      // the server so the canvas reflects what is actually stored.
      .addMatcher(
        (action) =>
          action.type.startsWith('projects/') &&
          action.type.endsWith('/rejected') &&
          /Placement|autoArrange|clearCanvas/.test(action.type),
        (state, action) => {
          // autoArrangeAsync rejects with `{ message, status }` so the editor
          // can tell a stale preview from a failed save; everything else still
          // rejects with a plain message.
          const payload = action.payload;
          state.error = (typeof payload === 'object' && payload !== null ? payload.message : payload)
            || 'Could not save your canvas change.';
        }
      );
  },
});

export const {
  setCurrentProject, createProject, deleteProject, duplicateProject,
  addPlacement, updatePlacement, removePlacement,
  addPlacementsOptimistic, reconcileOptimisticPlacements, removePlacementsOptimistic, restorePlacements,
  autoArrange, clearCanvas, updateProjectCompliance, setProjectVersion,
} = projectSlice.actions;

export default projectSlice.reducer;
