import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { canvasApi } from '../api/endpoints';

const initialState = {
  assets: [],       // hydrated by fetchAssets
  venueTypes: [],   // hydrated by fetchVenueTypes
  status: 'idle',
  error: null,
  assetLoadStatus: 'idle',
  assetLoadError: null,
  venueLoadStatus: 'idle',
  venueLoadError: null,
  assetMutationStatus: 'idle',
  assetMutationError: null,
  // Venue-type mutations are awaited: the list only changes from the server's
  // own row, so an id that came back from a create or duplicate is a real
  // database id a planner can select immediately.
  venueTypeStatus: 'idle',   // idle | saving | failed
  venueTypeError: null,
};

/* ---------- Normalizers: API shape → frontend shape ---------- */

function normalizeAsset(apiAsset) {
  return {
    ...apiAsset,
    Asset_Dimensions: { width: apiAsset.Asset_Width, height: apiAsset.Asset_Length },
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
    VenuT_MaxCapacity: apiVenueType.Vntyp_MaxCapacity ?? null,
    VenuT_StructuralData: apiVenueType.Vntyp_StructuralData || {},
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
  },
  {condition:(_, {getState})=>getState().assets.assetLoadStatus!=='loading'}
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
  },
  {condition:(_, {getState})=>getState().assets.venueLoadStatus!=='loading'}
);

export const createVenueTypeAsync = createAsyncThunk(
  'assets/createVenueTypeAsync',
  async (payload, { rejectWithValue }) => {
    try {
      return normalizeVenueType(await canvasApi.createVenueType(payload));
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const updateVenueTypeAsync = createAsyncThunk(
  'assets/updateVenueTypeAsync',
  async ({ id, payload }, { rejectWithValue }) => {
    try {
      return normalizeVenueType(await canvasApi.updateVenueType(id, payload));
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const deleteVenueTypeAsync = createAsyncThunk(
  'assets/deleteVenueTypeAsync',
  async (id, { rejectWithValue }) => {
    try {
      await canvasApi.deleteVenueType(id);
      return id;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const duplicateVenueTypeAsync = createAsyncThunk(
  'assets/duplicateVenueTypeAsync',
  async (id, { rejectWithValue }) => {
    try {
      return normalizeVenueType(await canvasApi.duplicateVenueType(id));
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const createAssetAsync = createAsyncThunk('assets/createAssetAsync', async (payload, { rejectWithValue }) => {
  try { return normalizeAsset(await canvasApi.createAsset(payload)); }
  catch (err) { return rejectWithValue(err.message); }
});
export const updateAssetAsync = createAsyncThunk('assets/updateAssetAsync', async ({ id, payload }, { rejectWithValue }) => {
  try { return normalizeAsset(await canvasApi.updateAsset(id, payload)); }
  catch (err) { return rejectWithValue(err.message); }
});
export const deleteAssetAsync = createAsyncThunk('assets/deleteAssetAsync', async (id, { rejectWithValue }) => {
  try { await canvasApi.deleteAsset(id); return id; }
  catch (err) { return rejectWithValue(err.message); }
});

const assetSlice = createSlice({
  name: 'assets',
  initialState,
  reducers: {
    addAsset(state, action) {
      state.assets.push({
        Asset_ID: `a${state.assets.length + 1}`,
        ...action.payload,
      });
    },
    updateAsset(state, action) {
      const idx = state.assets.findIndex((a) => a.Asset_ID === action.payload.id);
      if (idx >= 0) Object.assign(state.assets[idx], action.payload.updates);
    },
    deleteAsset(state, action) {
      state.assets = state.assets.filter((a) => a.Asset_ID !== action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(createAssetAsync.fulfilled, (state, action) => {
        state.assets.push(action.payload);
        state.assetMutationStatus = 'idle';
      })
      .addCase(updateAssetAsync.fulfilled, (state, action) => {
        const idx = state.assets.findIndex(a => String(a.Asset_ID) === String(action.payload.Asset_ID));
        if (idx >= 0) state.assets[idx] = action.payload;
        state.assetMutationStatus = 'idle';
      })
      .addCase(deleteAssetAsync.fulfilled, (state, action) => {
        state.assets = state.assets.filter(a => String(a.Asset_ID) !== String(action.payload));
        state.assetMutationStatus = 'idle';
      })
      .addCase(fetchAssets.pending, (state) => {
        state.assetLoadStatus = 'loading';
        state.assetLoadError = null;
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchAssets.fulfilled, (state, action) => {
        state.assetLoadStatus = 'succeeded';
        state.status = 'succeeded';
        state.assets = action.payload;
      })
      .addCase(fetchAssets.rejected, (state, action) => {
        state.assetLoadStatus = 'failed';
        state.assetLoadError = action.payload || 'Failed to load assets';
        state.status = 'failed';
        state.error = action.payload || 'Failed to load assets';
      })
      .addCase(fetchVenueTypes.pending, (state) => {
        state.venueLoadStatus = 'loading';
        state.venueLoadError = null;
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchVenueTypes.fulfilled, (state, action) => {
        state.venueLoadStatus = 'succeeded';
        state.status = 'succeeded';
        state.venueTypes = action.payload;
      })
      .addCase(fetchVenueTypes.rejected, (state, action) => {
        state.venueLoadStatus = 'failed';
        state.venueLoadError = action.payload || 'Failed to load venue types';
        state.status = 'failed';
        state.error = action.payload || 'Failed to load venue types';
      })
      .addCase(createVenueTypeAsync.pending, (state) => {
        state.venueTypeStatus = 'saving';
        state.venueTypeError = null;
      })
      .addCase(createVenueTypeAsync.fulfilled, (state, action) => {
        state.venueTypeStatus = 'idle';
        state.venueTypes.push(action.payload);
      })
      .addCase(createVenueTypeAsync.rejected, (state, action) => {
        state.venueTypeStatus = 'failed';
        state.venueTypeError = action.payload || 'Could not create the venue type.';
      })
      .addCase(updateVenueTypeAsync.pending, (state) => {
        state.venueTypeStatus = 'saving';
        state.venueTypeError = null;
      })
      .addCase(updateVenueTypeAsync.fulfilled, (state, action) => {
        state.venueTypeStatus = 'idle';
        const idx = state.venueTypes.findIndex((v) => v.VenuT_ID === action.payload.VenuT_ID);
        if (idx >= 0) state.venueTypes[idx] = action.payload;
        else state.venueTypes.push(action.payload);
      })
      .addCase(updateVenueTypeAsync.rejected, (state, action) => {
        state.venueTypeStatus = 'failed';
        state.venueTypeError = action.payload || 'Could not save the venue type.';
      })
      .addCase(deleteVenueTypeAsync.pending, (state) => {
        state.venueTypeStatus = 'saving';
        state.venueTypeError = null;
      })
      .addCase(deleteVenueTypeAsync.fulfilled, (state, action) => {
        state.venueTypeStatus = 'idle';
        state.venueTypes = state.venueTypes.filter((v) => v.VenuT_ID !== action.payload);
      })
      .addCase(deleteVenueTypeAsync.rejected, (state, action) => {
        state.venueTypeStatus = 'failed';
        state.venueTypeError = action.payload || 'Could not delete the venue type.';
      })
      .addCase(duplicateVenueTypeAsync.pending, (state) => {
        state.venueTypeStatus = 'saving';
        state.venueTypeError = null;
      })
      .addCase(duplicateVenueTypeAsync.fulfilled, (state, action) => {
        state.venueTypeStatus = 'idle';
        state.venueTypes.push(action.payload);
      })
      .addCase(duplicateVenueTypeAsync.rejected, (state, action) => {
        state.venueTypeStatus = 'failed';
        state.venueTypeError = action.payload || 'Could not duplicate the venue type.';
      });
    for (const mutation of [createAssetAsync, updateAssetAsync, deleteAssetAsync]) {
      builder.addCase(mutation.pending, state => {
        state.assetMutationStatus = 'saving';
        state.assetMutationError = null;
      });
      builder.addCase(mutation.rejected, (state, action) => {
        state.assetMutationStatus = 'failed';
        state.assetMutationError = action.payload || 'Could not save the asset.';
      });
    }
  },
});

export const { addAsset, updateAsset, deleteAsset } = assetSlice.actions;

export default assetSlice.reducer;
