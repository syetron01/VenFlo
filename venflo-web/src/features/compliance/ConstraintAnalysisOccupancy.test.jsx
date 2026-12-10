import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ConstraintAnalysis from './ConstraintAnalysis';
import complianceReducer from '../../store/complianceSlice';
import projectReducer from '../../store/projectSlice';
import assetReducer from '../../store/assetSlice';
import { complianceApi, projectApi } from '../../api/endpoints';
import { toast } from '../../utils/toast';

vi.mock('../../api/endpoints', () => ({
  canvasApi: {
    previewStructure: vi.fn().mockResolvedValue(null),
    listPlacements: vi.fn().mockResolvedValue([]),
    updatePlacement: vi.fn(),
  },
  complianceApi: {
    listOccupancyClasses: vi.fn(),
    listRules: vi.fn(),
    listViolations: vi.fn(),
    runCheck: vi.fn(),
    resolveViolation: vi.fn(),
    previewAutoResolve: vi.fn(),
    applyAutoResolve: vi.fn(),
    undoAutoResolve: vi.fn(),
    nlpQuery: vi.fn(),
    exportAudit: vi.fn(),
  },
  projectApi: {
    update: vi.fn(),
    get: vi.fn(),
    list: vi.fn(),
  },
  reportsApi: {},
}));

vi.mock('../canvas/BlueprintVenue', () => ({ default: () => <div data-testid="blueprint-venue" /> }));
vi.mock('../canvas/AssetFootprint', () => ({ default: () => null }));
vi.mock('../../components/AssetThumbnail', () => ({ default: () => null }));
vi.mock('../canvas/DragMeasureOverlay', () => ({ default: () => null }));
vi.mock('../canvas/VenueStructureScene', () => ({ default: () => null }));
vi.mock('./AutoResolveModal', () => ({ default: () => null }));
vi.mock('./ComplianceChat', () => ({ default: () => null }));
vi.mock('../../utils/toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('react-konva', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { Stage: Stub, Layer: Stub, Group: Stub, Rect: Stub, Text: Stub, Line: Stub, Circle: Stub };
});

const CLASSES = [
  { code: 'A-1', label: 'Concentrated assembly, no fixed seats', load_factor: 0.65, unit: 'sqm/person' },
  { code: 'A-2', label: 'Less concentrated assembly', load_factor: 1.4, unit: 'sqm/person' },
];

function renderView(projectOverrides = {}, venueTypes = []) {
  const project = {
    Proj_ID: 10,
    Proj_Name: 'New Account Event',
    Proj_Occupancy: 100,
    Proj_OccupancyClass: null,
    Proj_OccupancyClassConfirmed: false,
    Proj_Status: 'draft',
    Proj_VenueTypeID: null,
    Proj_CustomDimensions: null,
    ...projectOverrides,
  };
  const store = configureStore({
    reducer: {
      compliance: complianceReducer,
      projects: projectReducer,
      assets: assetReducer,
      auth: (s = { currentUser: { User_ID: 1, User_Tier: 'free', User_Preferences: { realTimeAuditor: false } } }) => s,
    },
    preloadedState: {
      projects: { projects: [project], placements: { 10: [] } },
      compliance: { violations: { 10: [] }, fireCodeRules: [], checkSummary: {} },
      assets: { venueTypes, assets: [] },
    },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/projects/10/compliance']}>
        <Routes>
          <Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

describe('ConstraintAnalysis Expected Occupancy & Classification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    complianceApi.listOccupancyClasses.mockResolvedValue(CLASSES);
    complianceApi.listViolations.mockResolvedValue([]);
    complianceApi.runCheck.mockResolvedValue({ violations: [], summary: { score: null, assessment_complete: false } });
  });

  it('keeps Occupancy Classification unset ("") for a new draft project without auto-selecting A-1', async () => {
    renderView({ Proj_OccupancyClass: null, Proj_OccupancyClassConfirmed: false });
    const select = await screen.findByRole('combobox');
    await waitFor(() => expect(select).not.toBeDisabled());
    expect(select.value).toBe('');
    expect(select.className).toContain('border-amber-400');
    expect(select.className).toContain('bg-amber-50');
    expect(screen.getByText(/Not assessed—select an occupancy classification/i)).toBeInTheDocument();
    expect(screen.getByText(/Select an occupancy classification to complete the assessment\./i)).toBeInTheDocument();
  });

  it('blocks Expected Occupancy above venue capacity with a clear message and reverts the input', async () => {
    renderView(
      { Proj_VenueTypeID: 12, Proj_Occupancy: 100 },
      [{ VenuT_ID: 12, VenuT_Name: 'Pavilions', VenuT_MaxCapacity: 120 }]
    );
    const input = await screen.findByRole('spinbutton');
    expect(input.value).toBe('100');
    expect(screen.getByText('Max 120 (Pavilions)')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '300' } });
    fireEvent.blur(input);

    expect(projectApi.update).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Expected occupancy (300) exceeds Pavilions's maximum capacity of 120.");
    expect(input.value).toBe('100');
  });

  it('surfaces backend update error message and reverts the input when PUT /projects fails', async () => {
    projectApi.update.mockRejectedValue(new Error("Expected occupancy (200) exceeds Luxury Resorts's maximum capacity of 150."));
    renderView({ Proj_Occupancy: 100 });
    const input = await screen.findByRole('spinbutton');

    fireEvent.change(input, { target: { value: '200' } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Expected occupancy (200) exceeds Luxury Resorts's maximum capacity of 150.");
    });
    expect(input.value).toBe('100');
  });
});
