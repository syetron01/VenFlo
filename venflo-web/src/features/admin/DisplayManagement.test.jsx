import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import assetReducer, { fetchAssets } from '../../store/assetSlice';
import { canvasApi } from '../../api/endpoints';
import DisplayManagement from './DisplayManagement';

vi.mock('../../api/endpoints', () => ({
  canvasApi: {
    prepareArtwork: vi.fn(),
    listAssets: vi.fn(),
    createAsset: vi.fn(),
    updateAsset: vi.fn(),
    deleteAsset: vi.fn(),
    listVenueTypes: vi.fn(),
    createVenueType: vi.fn(),
    updateVenueType: vi.fn(),
    deleteVenueType: vi.fn(),
    duplicateVenueType: vi.fn(),
  },
}));

const VENUE_TYPE = {
  VenuT_ID: 3,
  VenuT_Name: 'Old Hall',
  VenuT_Dimensions: { width: 10, height: 8 },
  VenuT_Shape: 'rectangular',
  VenuT_MaxCapacity: 50,
  VenuT_StructuralData: {},
  VenuT_LastModified: null,
};

function renderPage(assets = []) {
  const initial = assetReducer(undefined, { type: '@@INIT' });
  const store = configureStore({
    reducer: {
      assets: assetReducer,
      auth: (state = { currentUser: null }) => state,
    },
    preloadedState: {
      assets: { ...initial, assets, venueTypes: [VENUE_TYPE] },
    },
  });
  return { store, ...render(
    <Provider store={store}>
      <DisplayManagement />
    </Provider>
  ) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DisplayManagement — venue type operations', () => {
  it('duplicate awaits the server and appends the returned row', async () => {
    canvasApi.duplicateVenueType.mockResolvedValue({
      Vntyp_ID: 9,
      Vntyp_Name: 'Old Hall (Copy)',
      Vntyp_Dimensions: { width: 10, height: 8 },
      Vntyp_Shape: 'rectangular',
      Vntyp_MaxCapacity: 50,
      Vntyp_StructuralData: {},
      Vntyp_LastModified: null,
    });
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /duplicate/i }));

    expect(await screen.findByText('Old Hall (Copy)')).toBeInTheDocument();
    expect(canvasApi.duplicateVenueType).toHaveBeenCalledWith(3);
  });

  it('duplicate failure shows the server message and adds nothing', async () => {
    canvasApi.duplicateVenueType.mockRejectedValue(new Error('Could not duplicate: server unavailable.'));
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /duplicate/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/server unavailable/i);
    expect(screen.queryByText(/Old Hall \(Copy\)/)).not.toBeInTheDocument();
  });

  it('shows real template data, not the old Indoor/Outdoor or asset counts', () => {
    renderPage();

    expect(screen.getByText('10 m × 8 m')).toBeInTheDocument();
    expect(screen.queryByText('50 people')).not.toBeInTheDocument();
    expect(screen.getByText('Default openings')).toBeInTheDocument();
    expect(screen.queryByText(/indoor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/outdoor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/assets included/i)).not.toBeInTheDocument();
  });
});

describe('DisplayManagement — artwork assignment', () => {
  const asset = { Asset_ID: 72, Asset_Name: 'Desk', Asset_Category: 'Structures', Asset_Color: '#888888',
    Asset_Dimensions: { width: 2, height: 0.6 }, Asset_IsPro: false, Asset_ArtworkKey: 'registration-desk' };

  it('creates an asset with an explicit obstacle-only behavior by default', async () => {
    canvasApi.createAsset.mockResolvedValue({ ...asset, Asset_ID: 601, Asset_Name: 'Stage prop' });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '+ Create New Asset' }));
    fireEvent.change(screen.getByLabelText('Asset Name'), { target: { value: 'Stage prop' } });
    expect(screen.getByLabelText('Simulation behavior')).toHaveValue('barrier');
    expect(screen.getByText(/Every placed footprint blocks walking/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create Asset' }));
    await vi.waitFor(() => expect(canvasApi.createAsset).toHaveBeenCalledWith(expect.objectContaining({
      Asset_Name: 'Stage prop', Asset_BehaviorRules: '{"type":"barrier"}',
    })));
  });

  it('saves the selected artwork and physical dimensions together', async () => {
    canvasApi.updateAsset.mockResolvedValue({ ...asset, Asset_Width: 2, Asset_Length: 0.6, Asset_ArtworkKey: 'buffet-station' });
    renderPage([asset]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    fireEvent.change(screen.getByLabelText('Artwork'), { target: { value: 'buffet-station' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await vi.waitFor(() => expect(canvasApi.updateAsset).toHaveBeenCalledWith(72, expect.objectContaining({
      Asset_ArtworkKey: 'buffet-station', Asset_Width: 2, Asset_Length: 0.6, Asset_ArtworkImage: null,
    })));
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Save Changes' })).not.toBeInTheDocument());
  });

  it('leaves the form open with the server error on a failed save', async () => {
    canvasApi.updateAsset.mockRejectedValue(new Error('Database unavailable'));
    renderPage([asset]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable');
    expect(screen.getByLabelText('Artwork')).toHaveValue('registration-desk');
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled();
  });

  it('uploads SVG, saves configured asset, and restores it after a catalog reload', async () => {
    const uploaded = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60" fill="#335599"/></svg>';
    const vector = `data:image/svg+xml;base64,${btoa(uploaded)}`;
    const saved = { Asset_ID: 601, Asset_Name: 'Custom table', Asset_Category: 'Furniture & Seating',
      Asset_Width: 2, Asset_Length: 1.2, Asset_IsPro: true, Asset_Color: '#888888',
      Asset_ArtworkKey: null, Asset_ArtworkImage: vector,
      Asset_BehaviorRules: '{"type":"seating","seats":8,"seat_radius":0.55}' };
    canvasApi.prepareArtwork.mockResolvedValue({ Asset_ArtworkImage: vector });
    canvasApi.createAsset.mockResolvedValue(saved);
    canvasApi.listAssets.mockResolvedValue([saved]);
    const { store } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: '+ Create New Asset' }));
    fireEvent.change(screen.getByLabelText('Asset Name'), { target: { value: 'Custom table' } });
    fireEvent.change(screen.getByLabelText('Width (m)'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Depth (m)'), { target: { value: '1.2' } });
    fireEvent.click(screen.getByLabelText('Pro Asset (premium only)'));
    fireEvent.change(screen.getByLabelText('Simulation behavior'), { target: { value: 'seating' } });
    fireEvent.change(screen.getByLabelText('Seats per asset'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Upload custom artwork'), { target: { files: [new File([uploaded], 'table.svg', { type: 'image/svg+xml' })] } });
    expect(screen.getByRole('button', { name: 'Create Asset' })).toBeDisabled();
    expect(await screen.findByText('table.svg')).toBeInTheDocument();
    expect(canvasApi.prepareArtwork).toHaveBeenCalledWith({ Asset_ArtworkImage: vector });
    fireEvent.click(screen.getByRole('button', { name: 'Create Asset' }));
    await vi.waitFor(() => expect(canvasApi.createAsset).toHaveBeenCalledWith(expect.objectContaining({
      Asset_Name: 'Custom table', Asset_Width: 2, Asset_Length: 1.2, Asset_IsPro: true,
      Asset_ArtworkImage: vector, Asset_BehaviorRules: saved.Asset_BehaviorRules,
    })));
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Create Asset' })).not.toBeInTheDocument());
    await act(async () => { await store.dispatch(fetchAssets()); });
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    expect(screen.getByText('Saved SVG artwork')).toBeInTheDocument();
    expect(screen.getByLabelText('Width (m)')).toHaveValue(2);
    expect(screen.getByLabelText('Depth (m)')).toHaveValue(1.2);
    expect(screen.getByLabelText('Seats per asset')).toHaveValue(8);
    expect(screen.getByLabelText('Pro Asset (premium only)')).toBeChecked();
  });

  it('rejects unsafe uploads without replacing saved artwork', async () => {
    canvasApi.prepareArtwork.mockRejectedValue(new Error('SVG artwork must not contain scripts or event handlers.'));
    renderPage([asset]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    fireEvent.change(screen.getByLabelText('Upload custom artwork'), { target: { files: [new File(['<svg onload="alert(1)"/>'], 'unsafe.svg', { type: 'image/svg+xml' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('event handlers');
    expect(screen.getByLabelText('Artwork')).toHaveValue('registration-desk');
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled();
    expect(canvasApi.updateAsset).not.toHaveBeenCalled();
  });

  it('validates seating settings before attempting a save', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '+ Create New Asset' }));
    fireEvent.change(screen.getByLabelText('Asset Name'), { target: { value: 'Chair' } });
    fireEvent.change(screen.getByLabelText('Simulation behavior'), { target: { value: 'seating' } });
    fireEvent.change(screen.getByLabelText('Seats per asset'), { target: { value: '1.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Asset' }));
    expect(screen.getByRole('alert')).toHaveTextContent('whole number');
    expect(canvasApi.createAsset).not.toHaveBeenCalled();
  });
});
