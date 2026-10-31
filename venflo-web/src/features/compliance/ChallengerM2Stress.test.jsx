import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import ConstraintAnalysis from './ConstraintAnalysis';
import ProjectList from '../planner/ProjectList';
import StatisticsPanel from '../reports/StatisticsPanel';
import ReviewConfirm from '../planner/ReviewConfirm';

import projectReducer, {
  updateProjectAsync,
  deleteProjectAsync,
  createProjectAsync,
  setProjectVersion,
} from '../../store/projectSlice';
import complianceReducer from '../../store/complianceSlice';
import assetReducer from '../../store/assetSlice';
import { complianceApi, projectApi, assistantApi } from '../../api/endpoints';

// Mock API endpoints
vi.mock('../../api/endpoints', () => ({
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
    create: vi.fn(),
    remove: vi.fn(),
    duplicate: vi.fn(),
    stats: vi.fn(),
  },
  reportsApi: {},
  canvasApi: {
    listAssets: vi.fn().mockResolvedValue([]),
    listVenueTypes: vi.fn().mockResolvedValue([]),
    previewStructure: vi.fn().mockResolvedValue(null),
  },
  assistantApi: {
    context: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../canvas/BlueprintVenue', () => ({ default: () => <div data-testid="blueprint-venue">Blueprint</div> }));
vi.mock('../canvas/AssetFootprint', () => ({ default: () => null }));
vi.mock('../../components/AssetThumbnail', () => ({ default: () => null }));
vi.mock('../canvas/DragMeasureOverlay', () => ({ default: () => null }));
vi.mock('./AutoResolveModal', () => ({ default: () => null }));
vi.mock('../planner/SaveVersionModal', () => ({ default: () => null }));
vi.mock('./ComplianceChat', () => ({ default: () => null }));
vi.mock('../canvas/BlueprintReview', () => ({ default: () => null }));
vi.mock('../canvas/LayoutPreview', () => ({ default: () => <div data-testid="layout-preview">LayoutPreview</div> }));

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock('react-konva', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return {
    Stage: Stub,
    Layer: Stub,
    Group: Stub,
    Rect: Stub,
    Text: Stub,
    Line: Stub,
    Circle: Stub,
  };
});

const STATUTORY_CLASSES = [
  {
    code: 'A-1',
    label: 'Concentrated assembly without fixed seats — 0.65 m²/person',
    description: 'Concentrated assembly without fixed seats — 0.65 m²/person',
    load_factor: 0.65,
  },
  {
    code: 'A-2',
    label: 'Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person',
    description: 'Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person',
    load_factor: 1.40,
  },
];

describe('Challenger M2 Adversarial Stress Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    complianceApi.listOccupancyClasses.mockResolvedValue(STATUTORY_CLASSES);
    complianceApi.listRules.mockResolvedValue([]);
    complianceApi.listViolations.mockResolvedValue([]);
    complianceApi.runCheck.mockResolvedValue({
      status: 'pass',
      score: 100,
      total_exits: 2,
      occupant_load: 100,
      load_factor: 0.65,
      max_occupant_load: 300,
      floor_area: 195,
      occupant_load_check: {
        rule_id: 'fr4',
        title: 'RA 9514 occupant-load check',
        status: 'pass',
        detail: 'Expected occupancy within permitted limit',
      },
    });
  });

  /* =========================================================================
   * Challenge Dimension 1: Draft Project Quarantine & Triage
   * ========================================================================= */
  describe('1. Draft Project Quarantine & Triage', () => {
    it('1.1: ProjectList renders Draft status filter pill with accurate counts', () => {
      const mockProjects = [
        { Proj_ID: 1, Proj_UserID: 'u1', Proj_Name: 'Draft A', Proj_Status: 'draft', Proj_ComplianceScore: null },
        { Proj_ID: 2, Proj_UserID: 'u1', Proj_Name: 'Draft B', Proj_Status: 'draft', Proj_ComplianceScore: null },
        { Proj_ID: 3, Proj_UserID: 'u1', Proj_Name: 'Active A', Proj_Status: 'active', Proj_ComplianceScore: 85 },
        { Proj_ID: 4, Proj_UserID: 'u1', Proj_Name: 'Completed A', Proj_Status: 'completed', Proj_ComplianceScore: 100 },
        { Proj_ID: 5, Proj_UserID: 'u1', Proj_Name: 'Archived A', Proj_Status: 'archived', Proj_ComplianceScore: 70 },
      ];

      const store = configureStore({
        reducer: {
          projects: () => ({ projects: mockProjects, status: 'succeeded' }),
          auth: () => ({ currentUser: { User_ID: 'u1', User_Role: 'planner' } }),
          assets: () => ({ venueTypes: [] }),
        },
      });

      render(
        <Provider store={store}>
          <MemoryRouter>
            <ProjectList />
          </MemoryRouter>
        </Provider>
      );

      // Verify the filter buttons exist
      const buttons = screen.getAllByRole('button');
      const draftButton = buttons.find((b) => b.textContent?.includes('Draft') && b.textContent?.includes('2'));
      expect(draftButton).toBeDefined();

      const activeButton = buttons.find((b) => b.textContent?.includes('Active') && b.textContent?.includes('1'));
      expect(activeButton).toBeDefined();

      // Click "Draft" filter
      fireEvent.click(draftButton);

      // Verify only Draft projects are shown in the table (using getAllByText because of desktop table + mobile list)
      expect(screen.getAllByText('Draft A')[0]).toBeInTheDocument();
      expect(screen.getAllByText('Draft B')[0]).toBeInTheDocument();
      expect(screen.queryByText('Active A')).not.toBeInTheDocument();
      expect(screen.queryByText('Completed A')).not.toBeInTheDocument();
      expect(screen.queryByText('Archived A')).not.toBeInTheDocument();
    });

    it('1.2: Unassessed draft project in ConstraintAnalysis displays "Not assessed" placeholder, not a calculated pass', async () => {
      const draftProject = {
        Proj_ID: 10,
        Proj_Name: 'Fresh Draft Project',
        Proj_Status: 'draft',
        Proj_OccupancyClass: null,
        Proj_OccupancyClassConfirmed: false,
        Proj_Occupancy: 150,
      };

      const store = configureStore({
        reducer: {
          projects: projectReducer,
          compliance: complianceReducer,
          assets: assetReducer,
          auth: (s = { currentUser: { User_ID: 'u1' } }) => s,
        },
        preloadedState: {
          projects: { projects: [draftProject], placements: {}, currentProject: draftProject },
          compliance: {
            violations: {},
            fireCodeRules: [],
            checkSummary: {
              10: {
                occupant_load_check: {
                  rule_id: 'fr4',
                  title: 'RA 9514 occupant-load check',
                  status: 'not_evaluated',
                  detail: 'Not assessed—select an occupancy classification',
                },
                load_factor: null,
                max_occupant_load: null,
              },
            },
          },
          assets: { venueTypes: [], assets: [] },
        },
      });

      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={['/projects/10/compliance']}>
            <Routes>
              <Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );

      // Must display the unassessed option
      const select = screen.getByRole('combobox');
      expect(select.value).toBe('');
      expect(screen.getByText('Not assessed—select an occupancy classification')).toBeInTheDocument();

      // Must NOT display any premature calculated pass or max load
      expect(screen.queryByText(/max.*persons/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Net usable area ÷ selected m²\/person/i)).not.toBeInTheDocument();
    });
  });

  /* =========================================================================
   * Challenge Dimension 2: Redux Store Coherence
   * ========================================================================= */
  describe('2. Redux Store Coherence', () => {
    it('2.1: Synchronizes both state.projects and state.currentProject on updateProjectAsync.fulfilled', () => {
      const initialProject = {
        Proj_ID: 42,
        Proj_Name: 'Initial Project',
        Proj_Status: 'draft',
        Proj_OccupancyClass: null,
        Proj_OccupancyClassConfirmed: false,
      };

      const state = {
        projects: [{ ...initialProject }],
        currentProject: { ...initialProject },
        placements: {},
        projectStats: {},
        status: 'idle',
        error: null,
      };

      const updatedPayload = {
        Proj_ID: 42,
        Proj_Name: 'Updated Project',
        Proj_Status: 'active',
        Proj_OccupancyClass: 'A-2',
        Proj_OccupancyClassConfirmed: true,
      };

      const nextState = projectReducer(state, {
        type: updateProjectAsync.fulfilled.type,
        payload: updatedPayload,
      });

      expect(nextState.projects[0].Proj_Status).toBe('active');
      expect(nextState.projects[0].Proj_OccupancyClass).toBe('A-2');
      expect(nextState.projects[0].Proj_OccupancyClassConfirmed).toBe(true);
      expect(nextState.projects[0].Proj_Name).toBe('Updated Project');

      expect(nextState.currentProject.Proj_Status).toBe('active');
      expect(nextState.currentProject.Proj_OccupancyClass).toBe('A-2');
      expect(nextState.currentProject.Proj_OccupancyClassConfirmed).toBe(true);
      expect(nextState.currentProject.Proj_Name).toBe('Updated Project');
    });

    it('2.2: Preserves coherence across string and number Proj_ID type differences', () => {
      const initialProject = {
        Proj_ID: 99,
        Proj_Name: 'Numeric ID Project',
        Proj_Status: 'draft',
        Proj_OccupancyClass: null,
        Proj_OccupancyClassConfirmed: false,
      };

      const state = {
        projects: [{ ...initialProject }],
        currentProject: { ...initialProject },
        placements: {},
        projectStats: {},
      };

      const updatedPayload = {
        Proj_ID: '99',
        Proj_OccupancyClass: 'A-1',
        Proj_OccupancyClassConfirmed: true,
        Proj_Status: 'active',
      };

      const nextState = projectReducer(state, {
        type: updateProjectAsync.fulfilled.type,
        payload: updatedPayload,
      });

      expect(nextState.projects[0].Proj_OccupancyClass).toBe('A-1');
      expect(nextState.currentProject.Proj_OccupancyClass).toBe('A-1');
    });

    it('2.3: Does not mutate currentProject when a different project in projects array is updated', () => {
      const projA = { Proj_ID: 1, Proj_Name: 'Project A', Proj_Status: 'active', Proj_OccupancyClass: 'A-1' };
      const projB = { Proj_ID: 2, Proj_Name: 'Project B', Proj_Status: 'draft', Proj_OccupancyClass: null };

      const state = {
        projects: [{ ...projA }, { ...projB }],
        currentProject: { ...projA },
        placements: {},
      };

      const updatedPayloadB = {
        Proj_ID: 2,
        Proj_Status: 'active',
        Proj_OccupancyClass: 'A-2',
        Proj_OccupancyClassConfirmed: true,
      };

      const nextState = projectReducer(state, {
        type: updateProjectAsync.fulfilled.type,
        payload: updatedPayloadB,
      });

      expect(nextState.projects[1].Proj_OccupancyClass).toBe('A-2');
      expect(nextState.currentProject.Proj_ID).toBe(1);
      expect(nextState.currentProject.Proj_OccupancyClass).toBe('A-1');
    });

    it('2.4: Synchronizes version counter across both projects array and currentProject', () => {
      const proj = { Proj_ID: 55, Proj_Version: 1 };
      const state = {
        projects: [{ ...proj }],
        currentProject: { ...proj },
      };

      const nextState = projectReducer(state, setProjectVersion({ projectId: '55', version: 3 }));

      expect(nextState.projects[0].Proj_Version).toBe(3);
      expect(nextState.currentProject.Proj_Version).toBe(3);
    });

    it('2.5: Clears currentProject when current project is deleted', () => {
      const proj = { Proj_ID: 77 };
      const state = {
        projects: [{ ...proj }],
        currentProject: { ...proj },
      };

      const nextState = projectReducer(state, {
        type: deleteProjectAsync.fulfilled.type,
        payload: 77,
      });

      expect(nextState.projects).toHaveLength(0);
      expect(nextState.currentProject).toBeNull();
    });
  });

  /* =========================================================================
   * Challenge Dimension 3: Multi-Room Layout Capacity Suppression
   * ========================================================================= */
  describe('3. Multi-Room Layout Capacity Suppression', () => {
    it('3.1: Strictly suppresses global max occupant load and formula breakdown when load_factor is null', () => {
      const multiRoomProject = {
        Proj_ID: 300,
        Proj_Name: 'Convention Center Multi-Hall',
        Proj_Status: 'active',
        Proj_OccupancyClass: 'A-1',
        Proj_OccupancyClassConfirmed: true,
        Proj_Occupancy: 800,
      };

      const store = configureStore({
        reducer: {
          projects: projectReducer,
          compliance: complianceReducer,
          assets: assetReducer,
          auth: (s = { currentUser: { User_ID: 'u1' } }) => s,
        },
        preloadedState: {
          projects: { projects: [multiRoomProject], placements: {}, currentProject: multiRoomProject },
          compliance: {
            violations: {},
            fireCodeRules: [],
            checkSummary: {
              300: {
                total_exits: 6,
                obstructions: 0,
                door_count: 8,
                floor_area: 1200,
                load_factor: null,
                max_occupant_load: null,
                occupant_load_check: {
                  rule_id: 'fr4',
                  title: 'RA 9514 occupant-load check',
                  status: 'warn',
                  detail: 'Multi-space layout requires individual room assessment',
                },
              },
            },
          },
          assets: { venueTypes: [], assets: [] },
        },
      });

      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={['/projects/300/compliance']}>
            <Routes>
              <Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );

      // Adversarial Check: Guarantee NO facility-wide max occupant load is claimed
      expect(screen.queryByText(/max.*persons/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Net usable area ÷ selected m²\/person = calculated occupant load/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/0\.65 sqm\/person/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/1\.40 sqm\/person/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/This is an area-based calculation under RA 9514/i)).not.toBeInTheDocument();

      // Independent safety checks: Egress metrics must remain visible
      expect(screen.getByText('TOTAL EXITS')).toBeInTheDocument();
      expect(screen.getByText('6')).toBeInTheDocument();
      expect(screen.getByText('OBSTRUCTIONS')).toBeInTheDocument();
      expect(screen.getByText('0')).toBeInTheDocument();
    });

    it('3.2: Partial null guard: when load_factor exists but max_occupant_load is null, does not claim max persons', () => {
      const partialProject = {
        Proj_ID: 301,
        Proj_Name: 'Partial Data Hall',
        Proj_Status: 'active',
        Proj_OccupancyClass: 'A-1',
        Proj_OccupancyClassConfirmed: true,
        Proj_Occupancy: 200,
      };

      const store = configureStore({
        reducer: {
          projects: projectReducer,
          compliance: complianceReducer,
          assets: assetReducer,
          auth: (s = { currentUser: { User_ID: 'u1' } }) => s,
        },
        preloadedState: {
          projects: { projects: [partialProject], placements: {}, currentProject: partialProject },
          compliance: {
            violations: {},
            fireCodeRules: [],
            checkSummary: {
              301: {
                floor_area: 200,
                load_factor: 0.65,
                max_occupant_load: null,
              },
            },
          },
          assets: { venueTypes: [], assets: [] },
        },
      });

      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={['/projects/301/compliance']}>
            <Routes>
              <Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );

      expect(screen.queryByText(/max \d+ persons/i)).not.toBeInTheDocument();
    });
  });

  /* =========================================================================
   * Challenge Dimension 4: Purged Standing Room Eradication
   * ========================================================================= */
  describe('4. Purged Standing Room Eradication', () => {
    it('4.1: ConstraintAnalysis dropdown does not contain standing or waiting room options or 0.28 factor', () => {
      const proj = {
        Proj_ID: 400,
        Proj_OccupancyClass: 'A-1',
        Proj_OccupancyClassConfirmed: true,
      };

      const store = configureStore({
        reducer: {
          projects: projectReducer,
          compliance: complianceReducer,
          assets: assetReducer,
          auth: (s = { currentUser: null }) => s,
        },
        preloadedState: {
          projects: { projects: [proj], placements: {}, currentProject: proj },
          compliance: {
            violations: {},
            fireCodeRules: [],
            checkSummary: { 400: { load_factor: 0.65, max_occupant_load: 300 } },
          },
          assets: { venueTypes: [], assets: [] },
        },
      });

      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={['/projects/400/compliance']}>
            <Routes>
              <Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );

      const select = screen.getByRole('combobox');
      const optionTexts = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);

      for (const text of optionTexts) {
        expect(text).not.toMatch(/standing/i);
        expect(text).not.toMatch(/0\.28/);
      }
    });

    it('4.2: ReviewConfirm purges standing room capacity notice and uses area-based wording', () => {
      const project = {
        Proj_ID: 401,
        Proj_Name: 'Review Banquet',
        Proj_VenueName: 'Grand Hall',
        Proj_Occupancy: 250,
      };

      const venueType = {
        VenuT_ID: 'vt1',
        Vntyp_Name: 'Grand Hall',
        VenuT_Shape: 'rectangular',
        Vntyp_Dimensions: { width: 20, height: 15 },
      };

      const store = configureStore({
        reducer: {
          projects: () => ({ projects: [project], placements: { 401: [] }, solverResult: null }),
          assets: () => ({ assets: [], venueTypes: [venueType] }),
          auth: () => ({ currentUser: { User_ID: 'u1' } }),
        },
      });

      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={['/planner/projects/401/review']}>
            <Routes>
              <Route path="/planner/projects/:id/review" element={<ReviewConfirm />} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );

      // Must NOT contain the old text claiming standing capacity
      expect(screen.queryByText(/standing capacity/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/counts standing/i)).not.toBeInTheDocument();
    });

    it('4.3: StatisticsPanel renders exact statutory nomenclature and no informal A-1/A-2 claims', () => {
      const project = {
        Proj_ID: 402,
        Proj_Name: 'Stats Project',
        Proj_OccupancyClass: 'A-1',
        Proj_Occupancy: 200,
        Proj_Version: 1,
      };

      const store = configureStore({
        reducer: {
          projects: () => ({ projectStats: {} }),
          auth: () => ({ currentUser: { User_ID: 'u1' } }),
        },
      });

      render(
        <Provider store={store}>
          <StatisticsPanel project={project} />
        </Provider>
      );

      expect(screen.getByText('Occupancy Classification')).toBeInTheDocument();
      expect(
        screen.getByText('Concentrated assembly without fixed seats — 0.65 m²/person')
      ).toBeInTheDocument();
      expect(screen.queryByText(/^Class A-1$/i)).not.toBeInTheDocument();
    });
  });
});
