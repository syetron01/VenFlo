import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { canvasApi, projectApi } from '../api/endpoints';
import type { AssetOut, PlacementOut, ProjectOut, ProjectVersionOut, VenueTypeOut } from '../api/types';

/**
 * Normalized project shape used by screens — adds the frontend-facing aliases
 * venflo-web's projectSlice.js computes (Owner_ID -> Proj_UserID,
 * Proj_SafetyScore -> Proj_ComplianceScore, keeping null rather than
 * coercing to 0 since "never checked" and "0% compliant" are different
 * claims).
 */
export interface Project extends ProjectOut {
  Proj_UserID: number;
  Proj_ComplianceScore: number | null;
}

function normalizeProject(apiProject: ProjectOut): Project {
  return {
    ...apiProject,
    Proj_UserID: apiProject.Owner_ID,
    Proj_ComplianceScore: apiProject.Proj_SafetyScore ?? null,
  };
}

interface ProjectState {
  projects: Project[];
  currentProject: Project | null;
  placements: Record<number, PlacementOut[]>;
  assets: AssetOut[];
  /** Venue templates — projects without custom dimensions inherit these sizes. */
  venueTypes: VenueTypeOut[];
  /** Version history per project — empty until the backend starts writing rows. */
  projectStats: Record<number, ProjectVersionOut[]>;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: ProjectState = {
  projects: [],
  currentProject: null,
  placements: {},
  assets: [],
  venueTypes: [],
  projectStats: {},
  status: 'idle',
  error: null,
};

export const fetchProjects = createAsyncThunk(
  'projects/fetchProjects',
  async (params: { status?: string; search?: string; sort?: string } | undefined, { rejectWithValue }) => {
    try {
      const data = await projectApi.list({ limit: 100, ...(params || {}) });
      return data.items.map(normalizeProject);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const fetchProject = createAsyncThunk('projects/fetchProject', async (id: number, { rejectWithValue }) => {
  try {
    return normalizeProject(await projectApi.get(id));
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const createProject = createAsyncThunk(
  'projects/createProject',
  async (body: Parameters<typeof projectApi.create>[0], { rejectWithValue }) => {
    try {
      return normalizeProject(await projectApi.create(body));
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const updateProject = createAsyncThunk(
  'projects/updateProject',
  async ({ projectId, updates }: { projectId: number; updates: Parameters<typeof projectApi.update>[1] }, { rejectWithValue }) => {
    try {
      return normalizeProject(await projectApi.update(projectId, updates));
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const fetchPlacements = createAsyncThunk(
  'projects/fetchPlacements',
  async (projId: number, { rejectWithValue }) => {
    try {
      const placements = await canvasApi.listPlacements(projId);
      return { projId, placements };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const fetchAssets = createAsyncThunk('projects/fetchAssets', async (_: void, { rejectWithValue }) => {
  try {
    return await canvasApi.listAssets();
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const fetchVenueTypes = createAsyncThunk('projects/fetchVenueTypes', async (_: void, { rejectWithValue }) => {
  try {
    return await canvasApi.listVenueTypes();
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const fetchProjectStats = createAsyncThunk(
  'projects/fetchProjectStats',
  async (projId: number, { rejectWithValue }) => {
    try {
      const stats = await projectApi.stats(projId);
      return { projId, stats };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

const projectSlice = createSlice({
  name: 'projects',
  initialState,
  reducers: {
    liveGeometry(state, { payload }) {
      const project = state.projects.find((p) => p.Proj_ID === payload.project_id);
      if (project) project.Proj_CustomDimensions = payload.geometry;
      if (state.currentProject && state.currentProject.Proj_ID === payload.project_id) state.currentProject.Proj_CustomDimensions = payload.geometry;
    },
    liveSnapshot(state, { payload }) {
      const project = normalizeProject(payload.project);
      state.currentProject = project;
      const index = state.projects.findIndex((p) => p.Proj_ID === project.Proj_ID);
      if (index >= 0) state.projects[index] = project;
      state.placements[project.Proj_ID] = payload.placements;
    },
    livePreview(state, { payload }) {
      for (const update of payload.placements) {
        const placement = state.placements[payload.project_id]?.find((p) => p.AsstP_ID === update.AsstP_ID);
        if (placement) Object.assign(placement, update);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchProjects.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchProjects.fulfilled, (state, action: PayloadAction<Project[]>) => {
        state.status = 'succeeded';
        state.projects = action.payload;
      })
      .addCase(fetchProjects.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load projects';
      })
      .addCase(fetchProject.fulfilled, (state, action: PayloadAction<Project>) => {
        state.currentProject = action.payload;
        const i = state.projects.findIndex((p) => p.Proj_ID === action.payload.Proj_ID);
        if (i !== -1) state.projects[i] = action.payload;
      })
      .addCase(createProject.fulfilled, (state, action: PayloadAction<Project>) => {
        state.currentProject = action.payload;
        const i = state.projects.findIndex((p) => p.Proj_ID === action.payload.Proj_ID);
        if (i !== -1) {
          state.projects[i] = action.payload;
        } else {
          state.projects.unshift(action.payload);
        }
      })
      .addCase(updateProject.fulfilled, (state, action) => {
        if (state.currentProject?.Proj_ID === action.payload.Proj_ID) state.currentProject = action.payload;
        const index = state.projects.findIndex((project) => project.Proj_ID === action.payload.Proj_ID);
        if (index !== -1) state.projects[index] = action.payload;
      })
      .addCase(fetchPlacements.fulfilled, (state, action) => {
        state.placements[action.payload.projId] = action.payload.placements;
      })
      .addCase(fetchAssets.fulfilled, (state, action: PayloadAction<AssetOut[]>) => {
        state.assets = action.payload;
      })
      .addCase(fetchVenueTypes.fulfilled, (state, action: PayloadAction<VenueTypeOut[]>) => {
        state.venueTypes = action.payload;
      })
      .addCase(fetchProjectStats.fulfilled, (state, action) => {
        state.projectStats[action.payload.projId] = action.payload.stats;
      });
  },
});

export default projectSlice.reducer;
