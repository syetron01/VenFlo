import { createSlice } from '@reduxjs/toolkit';
import { mockProjects, mockPlacements_p1, mockProjectStats_p1 } from '../data/mockData';

const initialState = {
  projects: [...mockProjects],
  currentProject: null,
  placements: { p1: [...mockPlacements_p1] },
  projectStats: { p1: [...mockProjectStats_p1] },
};

const projectSlice = createSlice({
  name: 'projects',
  initialState,
  reducers: {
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
        Proj_Status: 'active',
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
  },
});

export const {
  setCurrentProject, createProject, deleteProject, duplicateProject,
  addPlacement, updatePlacement, removePlacement,
  autoArrange, clearCanvas, updateProjectCompliance,
} = projectSlice.actions;

export default projectSlice.reducer;
