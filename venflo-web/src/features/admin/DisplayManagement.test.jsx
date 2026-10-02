import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import assetReducer from '../../store/assetSlice';
import { canvasApi } from '../../api/endpoints';
import DisplayManagement from './DisplayManagement';

vi.mock('../../api/endpoints', () => ({
  canvasApi: {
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

function renderPage() {
  const initial = assetReducer(undefined, { type: '@@INIT' });
  const store = configureStore({
    reducer: {
      assets: assetReducer,
      auth: (state = { currentUser: null }) => state,
    },
    preloadedState: {
      assets: { ...initial, venueTypes: [VENUE_TYPE] },
    },
  });
  return render(
    <Provider store={store}>
      <DisplayManagement />
    </Provider>
  );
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
    expect(screen.getByText('50 people')).toBeInTheDocument();
    expect(screen.getByText('Default openings')).toBeInTheDocument();
    expect(screen.queryByText(/indoor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/outdoor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/assets included/i)).not.toBeInTheDocument();
  });
});
