import { describe, expect, it, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import assetReducer, {
  createVenueTypeAsync,
  deleteVenueTypeAsync,
  duplicateVenueTypeAsync,
  fetchVenueTypes,
  updateVenueTypeAsync,
  createAssetAsync, updateAssetAsync, deleteAssetAsync,
} from './assetSlice';
import { canvasApi } from '../api/endpoints';

vi.mock('../api/endpoints', () => ({
  canvasApi: {
    createAsset: vi.fn(), updateAsset: vi.fn(), deleteAsset: vi.fn(),
    listVenueTypes: vi.fn(),
    createVenueType: vi.fn(),
    updateVenueType: vi.fn(),
    deleteVenueType: vi.fn(),
    duplicateVenueType: vi.fn(),
  },
}));

const API_ROW = {
  Vntyp_ID: 11,
  Vntyp_Name: 'Conference Hall',
  Vntyp_Dimensions: { width: 24, height: 18 },
  Vntyp_Shape: 'rectangular',
  Vntyp_MaxCapacity: 300,
  Vntyp_StructuralData: {
    format: 1,
    boundary: { kind: 'rectangular' },
    doors: [{ id: 'd1', wall: 'bottom', position: 12, width: 1.2, type: 'entrance' }],
    windows: [],
    columns: [],
  },
  Vntyp_LastModified: '2026-10-01T00:00:00Z',
};

function makeStore() {
  return configureStore({ reducer: { assets: assetReducer } });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('asset catalog persistence', () => {
  const row = { Asset_ID: 72, Asset_Name: 'Registration Desk', Asset_Width: 2, Asset_Length: 0.6,
    Asset_ArtworkKey: 'registration-desk', Asset_ArtworkImage: null };

  it('creates from the server row with a real id and artwork reference', async () => {
    canvasApi.createAsset.mockResolvedValue(row);
    const store = makeStore();
    await store.dispatch(createAssetAsync(row)).unwrap();
    expect(store.getState().assets.assets[0]).toMatchObject({ Asset_ID: 72,
      Asset_ArtworkKey: 'registration-desk', Asset_Dimensions: { width: 2, height: 0.6 } });
  });

  it('keeps the saved artwork when an edit fails', async () => {
    canvasApi.createAsset.mockResolvedValue(row);
    canvasApi.updateAsset.mockRejectedValue(new Error('Network unavailable'));
    const store = makeStore();
    await store.dispatch(createAssetAsync(row)).unwrap();
    await store.dispatch(updateAssetAsync({ id: 72, payload: { Asset_ArtworkKey: 'buffet-station' } })).unwrap().catch(() => {});
    expect(store.getState().assets.assets[0].Asset_ArtworkKey).toBe('registration-desk');
    expect(store.getState().assets.assetMutationError).toBe('Network unavailable');
  });

  it('keeps an in-use asset when the server refuses deletion', async () => {
    canvasApi.createAsset.mockResolvedValue(row);
    canvasApi.deleteAsset.mockRejectedValue(new Error('This asset is used in a project.'));
    const store = makeStore();
    await store.dispatch(createAssetAsync(row)).unwrap();
    await store.dispatch(deleteAssetAsync(72)).unwrap().catch(() => {});
    expect(store.getState().assets.assets).toHaveLength(1);
  });
});

describe('venue type thunks', () => {
  it('create appends the server row, carrying its real database id', async () => {
    canvasApi.createVenueType.mockResolvedValue(API_ROW);
    const store = makeStore();

    await store.dispatch(createVenueTypeAsync({ Vntyp_Name: 'Conference Hall' })).unwrap();

    const [row] = store.getState().assets.venueTypes;
    expect(row.VenuT_ID).toBe(11);
    expect(row.VenuT_StructuralData.doors[0].id).toBe('d1');
    expect(row.VenuT_MaxCapacity).toBe(300);
  });

  it('duplicate appends the clone the server returned', async () => {
    canvasApi.duplicateVenueType.mockResolvedValue({ ...API_ROW, Vntyp_ID: 12, Vntyp_Name: 'Conference Hall (Copy)' });
    const store = makeStore();

    await store.dispatch(duplicateVenueTypeAsync(11)).unwrap();

    expect(store.getState().assets.venueTypes.map((v) => v.VenuT_ID)).toEqual([12]);
  });

  it('update replaces the row in place', async () => {
    canvasApi.createVenueType.mockResolvedValue(API_ROW);
    const store = makeStore();
    await store.dispatch(createVenueTypeAsync({})).unwrap();

    canvasApi.updateVenueType.mockResolvedValue({ ...API_ROW, Vntyp_Name: 'Renamed', Vntyp_MaxCapacity: 42 });
    await store.dispatch(updateVenueTypeAsync({ id: 11, payload: { Vntyp_Name: 'Renamed' } })).unwrap();

    const [row] = store.getState().assets.venueTypes;
    expect(row.VenuT_Name).toBe('Renamed');
    expect(row.VenuT_MaxCapacity).toBe(42);
    expect(row.VenuT_ID).toBe(11);
  });

  it('delete removes the row only after the server confirms', async () => {
    canvasApi.duplicateVenueType.mockResolvedValue({ ...API_ROW, Vntyp_ID: 12 });
    canvasApi.deleteVenueType.mockResolvedValue(null);
    const store = makeStore();
    await store.dispatch(duplicateVenueTypeAsync(11)).unwrap();

    await store.dispatch(deleteVenueTypeAsync(12)).unwrap();

    expect(store.getState().assets.venueTypes).toEqual([]);
  });

  it('failed mutations surface the server message without touching the list', async () => {
    canvasApi.createVenueType.mockRejectedValue(new Error('Width must be a positive number.'));
    const store = makeStore();

    await store.dispatch(createVenueTypeAsync({})).unwrap().catch(() => {});

    const state = store.getState().assets;
    expect(state.venueTypes).toEqual([]);
    expect(state.venueTypeStatus).toBe('failed');
    expect(state.venueTypeError).toMatch(/Width must be a positive number/);
  });

  it('reload normalizes structural data and capacity', async () => {
    canvasApi.listVenueTypes.mockResolvedValue([API_ROW]);
    const store = makeStore();

    await store.dispatch(fetchVenueTypes()).unwrap();

    const [row] = store.getState().assets.venueTypes;
    expect(row.VenuT_StructuralData.columns).toEqual([]);
    expect(row.VenuT_MaxCapacity).toBe(300);
    expect(row.VenuT_Area).toBe(24 * 18);
  });
});
