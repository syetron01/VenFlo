import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { mockAssets, mockVenueTypes } from '../data/mockData';
import { canvasApi } from '../api/endpoints';

const initialState = {
  assets: [...mockAssets],
  venueTypes: [...mockVenueTypes],
  status: 'idle',
  error: null,
};

/* ---------- Normalizers: API shape → frontend shape ---------- */

function normalizeAsset(apiAsset) {
  return {
    ...apiAsset,
    Asset_Dimensions: { width: apiAsset.Asset_Width, height: apiAsset.Asset_Length },
    Asset_VenueCount: apiAsset.Asset_VenueCount ?? 0,
  };
}

function normalizeVenueType(apiVenueType) {
  const dims = apiVenueType.Vntyp_Dimensions || {};
  return {
    ...apiVenueType,
    VenuT_ID: apiVenueType.Vntyp_ID,
    VenuT_Name: apiVenueType.Vntyp_Name,
    VenuT_Dimensions: dims,
    VenuT_Area: (dims.width || 0) * (dims.height || 0),
    VenuT_Shape: apiVenueType.Vntyp_Shape || 'rectangular',
    VenuT_AssetCount: apiVenueType.VenuT_AssetCount ?? 0,
    VenuT_LastModified: apiVenueType.Vntyp_LastModified,
  };
}

/* ---------- Async thunks (real API) ---------- */

export const fetchAssets = createAsyncThunk(
  'assets/fetchAssets',
  async (_, { rejectWithValue }) => {
    try {
      const assets = await canvasApi.listAssets();
      return assets.map(normalizeAsset);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchVenueTypes = createAsyncThunk(
  'assets/fetchVenueTypes',
  async (_, { rejectWithValue }) => {
    try {
      const venueTypes = await canvasApi.listVenueTypes();
      return venueTypes.map(normalizeVenueType);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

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
  extraReducers: (builder) => {
    builder
      .addCase(fetchAssets.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchAssets.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.assets = action.payload;
      })
      .addCase(fetchAssets.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load assets';
      })
      .addCase(fetchVenueTypes.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchVenueTypes.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.venueTypes = action.payload;
      })
      .addCase(fetchVenueTypes.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load venue types';
      });
  },
});

export const {
  addAsset, updateAsset, deleteAsset,
  addVenueType, updateVenueType, deleteVenueType, duplicateVenueType,
} = assetSlice.actions;

export default assetSlice.reducer;
