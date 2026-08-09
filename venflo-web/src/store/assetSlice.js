import { createSlice } from '@reduxjs/toolkit';
import { mockAssets, mockVenueTypes } from '../data/mockData';

const initialState = {
  assets: [...mockAssets],
  venueTypes: [...mockVenueTypes],
};

const assetSlice = createSlice({
  name: 'assets',
  initialState,
  reducers: {
    addAsset(state, action) {
      state.assets.push({
        Asset_ID: `a${state.assets.length + 1}`,
        ...action.payload,
        Asset_VenueCount: 0,
      });
    },
    updateAsset(state, action) {
      const idx = state.assets.findIndex((a) => a.Asset_ID === action.payload.id);
      if (idx >= 0) Object.assign(state.assets[idx], action.payload.updates);
    },
    deleteAsset(state, action) {
      state.assets = state.assets.filter((a) => a.Asset_ID !== action.payload);
    },
    addVenueType(state, action) {
      state.venueTypes.push({
        VenuT_ID: `vt${state.venueTypes.length + 1}`,
        ...action.payload,
        VenuT_LastModified: new Date().toISOString(),
      });
    },
    updateVenueType(state, action) {
      const idx = state.venueTypes.findIndex((v) => v.VenuT_ID === action.payload.id);
      if (idx >= 0) {
        Object.assign(state.venueTypes[idx], action.payload.updates);
        state.venueTypes[idx].VenuT_LastModified = new Date().toISOString();
      }
    },
    deleteVenueType(state, action) {
      state.venueTypes = state.venueTypes.filter((v) => v.VenuT_ID !== action.payload);
    },
    duplicateVenueType(state, action) {
      const original = state.venueTypes.find((v) => v.VenuT_ID === action.payload);
      if (original) {
        state.venueTypes.push({
          ...original,
          VenuT_ID: `vt${state.venueTypes.length + 1}`,
          VenuT_Name: `${original.VenuT_Name} (Copy)`,
          VenuT_LastModified: new Date().toISOString(),
        });
      }
    },
  },
});

export const {
  addAsset, updateAsset, deleteAsset,
  addVenueType, updateVenueType, deleteVenueType, duplicateVenueType,
} = assetSlice.actions;

export default assetSlice.reducer;
