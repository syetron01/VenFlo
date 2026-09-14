import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { canvasApi, projectApi } from '../api/endpoints';
import type { AssetOut, PlacementOut, ProjectOut } from '../api/types';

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
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: ProjectState = {
  projects: [],
  currentProject: null,
  placements: {},
  assets: [],
  status: 'idle',
  error: null,
};

export const fetchProjects = createAsyncThunk('projects/fetchProjects', async (_: void, { rejectWithValue }) => {
  try {
    const data = await projectApi.list({ limit: 100 });
    return data.items.map(normalizeProject);
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const fetchProject = createAsyncThunk('projects/fetchProject', async (id: number, { rejectWithValue }) => {
  try {
    return normalizeProject(await projectApi.get(id));
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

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

const projectSlice = createSlice({
  name: 'projects',
  initialState,
  reducers: {},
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
      .addCase(fetchPlacements.fulfilled, (state, action) => {
        state.placements[action.payload.projId] = action.payload.placements;
      })
      .addCase(fetchAssets.fulfilled, (state, action: PayloadAction<AssetOut[]>) => {
        state.assets = action.payload;
      });
  },
});

export default projectSlice.reducer;
