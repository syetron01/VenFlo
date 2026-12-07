import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ConstraintAnalysis from './ConstraintAnalysis';
import complianceReducer from '../../store/complianceSlice';
import projectReducer from '../../store/projectSlice';
import assetReducer from '../../store/assetSlice';
import { authApi, canvasApi, complianceApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', () => ({
  authApi: {
    updatePreferences: vi.fn().mockResolvedValue({}),
  },
  kbApi: {
    listArticles: vi.fn().mockResolvedValue([]),
  },
  canvasApi: {
    previewStructure: vi.fn().mockResolvedValue(null),
    listPlacements: vi.fn().mockResolvedValue([]),
    updatePlacement: vi.fn(),
  },
  complianceApi: {
    listOccupancyClasses: vi.fn().mockResolvedValue([]),
    listRules: vi.fn().mockResolvedValue([]),
    listViolations: vi.fn().mockResolvedValue({ violations: [] }),
    runCheck: vi.fn(),
    resolveViolation: vi.fn(),
    previewAutoResolve: vi.fn(),
    applyAutoResolve: vi.fn(),
    undoAutoResolve: vi.fn(),
    nlpQuery: vi.fn(),
    exportAudit: vi.fn(),
  },
  projectApi: { update: vi.fn(), get: vi.fn(), list: vi.fn() },
  reportsApi: {},
}));

vi.mock('../canvas/BlueprintVenue', () => ({ default: () => null }));
vi.mock('../canvas/AssetFootprint', () => ({ default: () => null }));
vi.mock('../../components/AssetThumbnail', () => ({ default: () => null }));
vi.mock('../canvas/DragMeasureOverlay', () => ({ default: () => null }));
vi.mock('../canvas/VenueStructureScene', () => ({ default: () => null }));
vi.mock('./AutoResolveModal', () => ({ default: () => null }));
vi.mock('../planner/SaveVersionModal', () => ({ default: () => null }));
vi.mock('./ComplianceChat', () => ({ default: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  canvasApi.listPlacements.mockResolvedValue([]);
  complianceApi.listOccupancyClasses.mockResolvedValue([]);
  complianceApi.listRules.mockResolvedValue([]);
  complianceApi.listViolations.mockResolvedValue({ violations: [] });
});

describe('ConstraintAnalysis Findings loading state', () => {
  it('shows a loading indicator in the Findings section while the engine is checking for violations', async () => {
    let resolveCheck;
    complianceApi.runCheck.mockImplementation(() => new Promise((resolve) => { resolveCheck = resolve; }));

    const store = configureStore({
      reducer: {
        projects: projectReducer,
        compliance: complianceReducer,
        assets: assetReducer,
        auth: () => ({ currentUser: { User_ID: 1, User_Tier: 'pro' } }),
      },
      preloadedState: {
        projects: {
          projects: [{
            Proj_ID: 14,
            Proj_Name: 'Test Hall',
            Proj_CustomDimensions: { width: 20, height: 15, doors: [], windows: [] },
          }],
          placements: { 14: [] },
        },
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/projects/14/compliance']}>
          <Routes>
            <Route path="/planner/projects/:id/compliance" element={<ConstraintAnalysis />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(await screen.findByRole('status')).toHaveTextContent('Checking for violations…');
    expect(screen.getByLabelText('Current findings')).toHaveTextContent('Checking…');

    resolveCheck({ violations: [], check_summary: { total: 0, passed: 0, failed: 0 } });
    await waitFor(() => expect(screen.queryByText('Checking for violations…')).toBeNull());
    expect(screen.getByLabelText('Current findings')).toHaveTextContent('0 active');
    expect(screen.getByRole('button', { name: 'Re-run check' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Run check' })).toBeInTheDocument();
  });

  it('keeps existing findings visible with an updating banner when re-checking', async () => {
    let resolveCheck;
    complianceApi.runCheck.mockImplementation(() => new Promise((resolve) => { resolveCheck = resolve; }));

    const store = configureStore({
      reducer: {
        projects: projectReducer,
        compliance: complianceReducer,
        assets: assetReducer,
        auth: () => ({ currentUser: { User_ID: 1, User_Tier: 'pro' } }),
      },
      preloadedState: {
        projects: {
          projects: [{
            Proj_ID: 14,
            Proj_Name: 'Test Hall',
            Proj_CustomDimensions: { width: 20, height: 15, doors: [], windows: [] },
          }],
          placements: { 14: [] },
        },
        compliance: {
          violations: {
            14: [{
              CmpV_ID: 99,
              CmpV_Status: 'active',
              CmpV_Severity: 'warning',
              CmpV_Message: 'Aisle width below minimum',
              CmpV_DetectedAt: '2026-11-22T10:00:00Z',
            }],
          },
          fireCodeRules: [],
          checkSummary: { 14: { total: 1, passed: 0, failed: 1 } },
        },
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/projects/14/compliance']}>
          <Routes>
            <Route path="/planner/projects/:id/compliance" element={<ConstraintAnalysis />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(await screen.findByText('Updating findings…')).toBeInTheDocument();
    expect(screen.getByTestId('floorplan-checking-overlay')).toBeInTheDocument();
    expect(screen.getByText('Aisle width below minimum')).toBeInTheDocument();

    resolveCheck({ violations: [], check_summary: { total: 0, passed: 0, failed: 0 } });
    await waitFor(() => expect(screen.queryByText('Updating findings…')).toBeNull());
    expect(screen.queryByTestId('floorplan-checking-overlay')).toBeNull();
  });

  it('toggles the inspection tools guide, Validate Path Clearances, and Trace Egress Travel Distance HUD', async () => {
    complianceApi.runCheck.mockResolvedValue({
      violations: [],
      summary: {
        total: 3,
        passed: 3,
        failed: 0,
        checks: [
          { metric: 'Aisle_Width_Min', status: 'pass', detail: 'Clear' },
          { metric: 'Exit_Width_Min', status: 'pass', detail: 'Clear' },
          { metric: 'Exit_Clearance_Min', status: 'pass', detail: 'Clear' },
        ],
        travel_trace: { distance: 14.2, max_allowed: 45, points: [[1, 1], [10, 10]] },
      },
    });

    const store = configureStore({
      reducer: {
        projects: projectReducer,
        compliance: complianceReducer,
        assets: assetReducer,
        auth: () => ({ currentUser: { User_ID: 1, User_Tier: 'pro' } }),
      },
      preloadedState: {
        projects: {
          projects: [{
            Proj_ID: 14,
            Proj_Name: 'Test Hall',
            Proj_CustomDimensions: { width: 20, height: 15, doors: [], windows: [] },
          }],
          placements: { 14: [] },
        },
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/projects/14/compliance']}>
          <Routes>
            <Route path="/planner/projects/:id/compliance" element={<ConstraintAnalysis />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    const clearanceBtn = await screen.findByRole('button', { name: 'Validate Path Clearances' });
    const helpBtn = screen.getByRole('button', { name: 'What do these inspection tools do?' });
    fireEvent.click(helpBtn);
    expect(screen.getByRole('note', { name: 'Inspection tools guide' })).toHaveTextContent('Highlights walkways or doorways that are too narrow or blocked.');

    fireEvent.click(clearanceBtn);
    expect(await screen.findByText('Path clearances: All walkways & doorways are clear')).toBeInTheDocument();

    fireEvent.click(clearanceBtn);
    expect(screen.queryByText('Path clearances: All walkways & doorways are clear')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Trace Egress Travel Distance' }));
    expect(await screen.findByText(/Exit walk: ~14\.2 m \(within 45 m limit\) · Farthest spot → Nearest exit/)).toBeInTheDocument();
  });

  it('switches to Rules tab to display all evaluated checks and persists Real-Time Auditor toggle', async () => {
    complianceApi.runCheck.mockResolvedValue({
      violations: [],
      summary: {
        score: 95,
        checks: [
          { rule_id: 'fr1', metric: 'Exit_Width_Min', title: 'Minimum Exit Width', status: 'pass', detail: 'All doors meet minimum.' },
          { rule_id: 'fr6', metric: 'Extinguisher_Spacing_Max', title: 'Fire Extinguisher Placement', status: 'warn', detail: 'Requires field verification.' },
          { rule_id: 'fr4', metric: 'Occupant_Load_Factor', title: 'RA 9514 occupant-load check', status: 'not_evaluated', detail: 'Not assessed.' },
        ],
      },
    });

    const store = configureStore({
      reducer: {
        projects: projectReducer,
        compliance: complianceReducer,
        assets: assetReducer,
        auth: () => ({ currentUser: { User_ID: 1, User_Tier: 'pro', User_Preferences: { realTimeAuditor: true } } }),
      },
      preloadedState: {
        projects: {
          projects: [{
            Proj_ID: 14,
            Proj_Name: 'Test Hall',
            Proj_CustomDimensions: { width: 20, height: 15, doors: [], windows: [] },
          }],
          placements: { 14: [] },
        },
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/projects/14/compliance']}>
          <Routes>
            <Route path="/planner/projects/:id/compliance" element={<ConstraintAnalysis />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    const rulesTab = await screen.findByRole('tab', { name: /Rules \(3\)/i });
    fireEvent.click(rulesTab);
    expect(screen.getByText('Fire Extinguisher Placement')).toBeInTheDocument();
    expect(screen.getByText('Needs review')).toBeInTheDocument();
    expect(screen.getByText('Not assessed')).toBeInTheDocument();
    expect(screen.getByText('Passed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => {
      expect(authApi.updatePreferences).toHaveBeenCalledWith({ realTimeAuditor: false });
    });
  });

  it('renders the Compliance summary card with critical/warning counts, rule pass count, and last checked label', async () => {
    complianceApi.runCheck.mockResolvedValue({
      violations: [
        { Vltn_ID: 1, Vltn_Severity: 'critical', Vltn_Description: 'Blocked exit.', Vltn_ResolvedFlag: false },
        { Vltn_ID: 2, Vltn_Severity: 'warning', Vltn_Description: 'Check extinguisher.', Vltn_ResolvedFlag: false },
      ],
      summary: {
        score: 70,
        checks: [
          { rule_id: 'fr1', metric: 'Exit_Width_Min', title: 'Exit Width', status: 'pass' },
          { rule_id: 'fr3', metric: 'Exit_Clearance_Min', title: 'Exit Clearance', status: 'fail' },
          { rule_id: 'fr6', metric: 'Extinguisher_Spacing_Max', title: 'Extinguishers', status: 'warn' },
        ],
      },
    });

    const store = configureStore({
      reducer: {
        projects: projectReducer,
        compliance: complianceReducer,
        assets: assetReducer,
        auth: () => ({ currentUser: { User_ID: 1, User_Tier: 'pro' } }),
      },
      preloadedState: {
        projects: {
          projects: [{
            Proj_ID: 14,
            Proj_Name: 'Test Hall',
            Proj_CustomDimensions: { width: 20, height: 15, doors: [], windows: [] },
          }],
          placements: { 14: [] },
        },
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/projects/14/compliance']}>
          <Routes>
            <Route path="/planner/projects/:id/compliance" element={<ConstraintAnalysis />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    const card = await screen.findByTestId('compliance-summary-card');
    await waitFor(() => {
      expect(card).toHaveTextContent('Compliance summary');
      expect(card).toHaveTextContent('1Critical');
      expect(card).toHaveTextContent('1Warnings');
      expect(card).toHaveTextContent('1 of 3 passed');
    });
  });
});
