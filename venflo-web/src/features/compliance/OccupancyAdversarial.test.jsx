import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ConstraintAnalysis from './ConstraintAnalysis';
import complianceReducer from '../../store/complianceSlice';
import projectReducer from '../../store/projectSlice';
import assetReducer from '../../store/assetSlice';
import { complianceApi, projectApi } from '../../api/endpoints';

// Mocks
vi.mock('../../api/endpoints', () => ({
  canvasApi: {
    previewStructure: vi.fn().mockResolvedValue(null),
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

vi.mock('../canvas/BlueprintVenue', () => ({ default: () => <div data-testid="blueprint-venue">Blueprint</div> }));
vi.mock('../canvas/AssetFootprint', () => ({ default: () => null }));
vi.mock('../../components/AssetThumbnail', () => ({ default: () => null }));
vi.mock('../canvas/DragMeasureOverlay', () => ({ default: () => null }));
vi.mock('./AutoResolveModal', () => ({ default: () => null }));
vi.mock('../planner/SaveVersionModal', () => ({ default: () => null }));
vi.mock('./ComplianceChat', () => ({ default: () => null }));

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
    unit: 'sqm/person',
    citation: 'RA 9514 RIRR §10.2.8.1.A',
  },
  {
    code: 'A-2',
    label: 'Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person',
    description: 'Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person',
    load_factor: 1.40,
    unit: 'sqm/person',
    citation: 'RA 9514 RIRR §10.2.8.1.A',
  },
];

const BASE_PROJECT = {
  Proj_ID: 10,
  Proj_Name: 'Adversarial Test Venue',
  Proj_Occupancy: 150,
  Proj_OccupancyClass: 'A-1',
  Proj_OccupancyClassConfirmed: true,
  Proj_Status: 'active',
  Vntyp_ID: 1,
  Proj_CustomDimensions: null,
};

const BASE_SUMMARY = {
  total_exits: 2,
  occupant_load: 150,
  occupancy_class: 'A-1',
  occupancy_class_label: 'Concentrated assembly without fixed seats — 0.65 m²/person',
  load_factor: 0.65,
  max_occupant_load: 461,
  floor_area: 300.0,
  obstructions: 0,
  score: 100,
  assessment_complete: true,
  checks: [
    { rule_id: 'fr1', metric: 'Exit_Width_Min', title: 'Minimum Exit Width', status: 'pass', detail: 'Pass' },
    { rule_id: 'fr2', metric: 'Aisle_Width_Min', title: 'Minimum Aisle Width', status: 'pass', detail: 'Pass' },
    { rule_id: 'fr3', metric: 'Exit_Clearance_Min', title: 'Exit Clearance Buffer', status: 'pass', detail: 'Pass' },
    { rule_id: 'fr4', metric: 'Occupant_Load_Factor', title: 'RA 9514 occupant-load check', status: 'pass', detail: '150 occupants within max 461.' },
    { rule_id: 'fr5', metric: 'Travel_Dist_Max', title: 'Maximum Travel Distance', status: 'pass', detail: 'Pass' },
  ],
};

function renderAdversarialComponent(projectOverrides = {}, summaryOverrides = {}) {
  const project = { ...BASE_PROJECT, ...projectOverrides };
  const isA2 = project.Proj_OccupancyClass === 'A-2';
  const defaultMax = isA2 ? 214 : (project.Proj_OccupancyClass === 'A-1' ? 461 : null);
  const defaultFactor = isA2 ? 1.40 : (project.Proj_OccupancyClass === 'A-1' ? 0.65 : null);
  const summary = {
    ...BASE_SUMMARY,
    occupant_load: project.Proj_Occupancy,
    load_factor: defaultFactor,
    max_occupant_load: defaultMax,
    ...summaryOverrides,
  };

  const store = configureStore({
    reducer: {
      compliance: complianceReducer,
      projects: projectReducer,
      assets: assetReducer,
      auth: (state = { currentUser: { User_ID: 1, User_Type: 'planner', User_Tier: 'pro' } }) => state,
    },
    preloadedState: {
      projects: {
        projects: [project],
        placements: [],
      },
      compliance: {
        violations: { [project.Proj_ID]: [] },
        fireCodeRules: [],
        checkSummary: { [project.Proj_ID]: summary },
      },
      assets: {
        venueTypes: [{ VenuT_ID: 1, VenuT_Name: 'Main Ballroom', VenuT_Dimensions: { width: 20, height: 15 } }],
        assets: [],
      },
    },
  });

  return {
    store,
    ...render(
      <Provider store={store}>
        <MemoryRouter initialEntries={[`/projects/${project.Proj_ID}/compliance`]}>
          <Routes>
            <Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    ),
  };
}

describe('Occupancy Adversarial & Empirical Stress Harness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    complianceApi.listOccupancyClasses.mockResolvedValue(STATUTORY_CLASSES);
    complianceApi.listRules.mockResolvedValue([]);
    complianceApi.listViolations.mockResolvedValue([]);
    complianceApi.runCheck.mockResolvedValue({ violations: [], summary: BASE_SUMMARY });
    projectApi.update.mockResolvedValue({ ...BASE_PROJECT });
  });

  // =========================================================================
  // SECTION 1: UNASSESSED DRAFT TRANSITIONS & UNUSUAL STATES
  // =========================================================================

  describe('1. Unassessed Draft Transitions & Unusual States', () => {
    it('ADV-01: Proj_OccupancyClass: null with Proj_Status: draft does NOT crash, displays placeholder', async () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: null, Proj_Status: 'draft', Proj_OccupancyClassConfirmed: false },
        { score: null, assessment_complete: false, load_factor: null, max_occupant_load: null }
      );
      const select = screen.getByRole('combobox');
      expect(select).toBeInTheDocument();
      expect(select.value).toBe('');
      expect(screen.getByText('Not assessed—select an occupancy classification')).toBeInTheDocument();
      expect(screen.getByText('—')).toBeInTheDocument();
      expect(screen.queryByText('100%')).not.toBeInTheDocument();
    });

    it('ADV-02: Proj_OccupancyClass: "" (empty string) handles identically to null', async () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: '', Proj_Status: 'draft', Proj_OccupancyClassConfirmed: false },
        { score: null, assessment_complete: false, load_factor: null, max_occupant_load: null }
      );
      const select = screen.getByRole('combobox');
      expect(select.value).toBe('');
      expect(screen.getByText('Not assessed—select an occupancy classification')).toBeInTheDocument();
    });

    it('ADV-03: Proj_OccupancyClass: undefined does not throw and renders unassessed', async () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: undefined, Proj_Status: 'draft', Proj_OccupancyClassConfirmed: false },
        { score: null, assessment_complete: false, load_factor: null, max_occupant_load: null }
      );
      const select = screen.getByRole('combobox');
      expect(select.value).toBe('');
      expect(screen.getByText('Not assessed—select an occupancy classification')).toBeInTheDocument();
    });

    it('ADV-04: Non-existent/corrupted classification "C-3" does not crash', async () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: 'C-3', Proj_Status: 'active', Proj_OccupancyClassConfirmed: true },
        { load_factor: null, max_occupant_load: null }
      );
      const select = screen.getByRole('combobox');
      expect(select).toBeInTheDocument();
      // Should not throw, should render options
      await waitFor(() => {
        expect(screen.getByRole('option', { name: /^Concentrated assembly/i })).toBeInTheDocument();
      });
    });

    it('ADV-05: Draft project transitions to active when classification is chosen', async () => {
      projectApi.update.mockResolvedValue({
        ...BASE_PROJECT,
        Proj_OccupancyClass: 'A-1',
        Proj_OccupancyClassConfirmed: true,
        Proj_Status: 'active',
      });

      renderAdversarialComponent(
        { Proj_OccupancyClass: null, Proj_Status: 'draft', Proj_OccupancyClassConfirmed: false },
        { score: null, assessment_complete: false, load_factor: null, max_occupant_load: null }
      );

      await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-1' } });

      await waitFor(() => {
        expect(projectApi.update).toHaveBeenCalledWith(
          10,
          expect.objectContaining({
            Proj_OccupancyClass: 'A-1',
            Proj_OccupancyClassConfirmed: true,
            Proj_Status: 'active',
          })
        );
      });
    });

    it('ADV-06: Already active project preserves active status on classification change', async () => {
      projectApi.update.mockResolvedValue({
        ...BASE_PROJECT,
        Proj_OccupancyClass: 'A-2',
        Proj_OccupancyClassConfirmed: true,
        Proj_Status: 'active',
      });

      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1', Proj_Status: 'active' });

      await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-2' } });

      await waitFor(() => {
        expect(projectApi.update).toHaveBeenCalledWith(
          10,
          expect.objectContaining({
            Proj_OccupancyClass: 'A-2',
            Proj_OccupancyClassConfirmed: true,
          })
        );
      });
      // Should NOT set Proj_Status in updates when project is not draft
      const updateArgs = projectApi.update.mock.calls[0][1];
      expect(updateArgs.Proj_Status).toBeUndefined();
    });
  });

  // =========================================================================
  // SECTION 2: RAPID CLASSIFICATION SWITCHING & RECOVERY
  // =========================================================================

  describe('2. Rapid Classification Switching & Error Recovery', () => {
    it('ADV-07: Rapid back-and-forth toggles (A-1 -> A-2 -> A-1) execute sequentially without crash', async () => {
      projectApi.update.mockImplementation((id, updates) =>
        Promise.resolve({ ...BASE_PROJECT, ...updates })
      );

      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1' });
      await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
      const select = screen.getByRole('combobox');

      // Change to A-2
      fireEvent.change(select, { target: { value: 'A-2' } });
      // Rapidly change back to A-1
      fireEvent.change(select, { target: { value: 'A-1' } });

      await waitFor(() => {
        expect(projectApi.update).toHaveBeenCalled();
        expect(complianceApi.runCheck).toHaveBeenCalled();
      });
    });

    it('ADV-08: When updateProjectAsync rejects, shows error toast and does not crash UI', async () => {
      projectApi.update.mockRejectedValue(new Error('Network connection dropped'));

      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1' });
      await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-2' } });

      await waitFor(() => {
        expect(screen.getByText('Could not change the occupancy classification.')).toBeInTheDocument();
      });
    });

    it('ADV-09: Redundant selection of identical code triggers no update and no re-check', async () => {
      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1' });
      await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
      const initialUpdateCalls = projectApi.update.mock.calls.length;
      const initialCheckCalls = complianceApi.runCheck.mock.calls.length;

      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-1' } });

      expect(projectApi.update).toHaveBeenCalledTimes(initialUpdateCalls);
      expect(complianceApi.runCheck).toHaveBeenCalledTimes(initialCheckCalls);
    });

    it('ADV-10: When compliance check fails after classification update, displays warning toast', async () => {
      complianceApi.runCheck.mockRejectedValue(new Error('Engine offline'));

      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1' });
      await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-2' } });

      await waitFor(() => {
        expect(screen.getByText('Compliance check failed — is the backend running?')).toBeInTheDocument();
      });
    });
  });

  // =========================================================================
  // SECTION 3: LEGACY UNCONFIRMED PROJECTS & BANNER BEHAVIOR
  // =========================================================================

  describe('3. Legacy Unconfirmed Projects & Banner Behavior', () => {
    it('ADV-11: Legacy project with Proj_OccupancyClassConfirmed: false highlights classification select and renders confirmation action', () => {
      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1', Proj_OccupancyClassConfirmed: false });
      expect(screen.getByRole('combobox')).toHaveClass('border-amber-400', 'bg-amber-50');
      expect(screen.getByText(/Inherited default requires confirmation/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Confirm Occupancy Classification/i })).toBeInTheDocument();
    });

    it('ADV-12: Clicking Confirm Occupancy Classification dispatches confirmation and rechecks', async () => {
      projectApi.update.mockResolvedValue({
        ...BASE_PROJECT,
        Proj_OccupancyClass: 'A-1',
        Proj_OccupancyClassConfirmed: true,
      });

      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1', Proj_OccupancyClassConfirmed: false });
      const confirmButton = screen.getByRole('button', { name: /Confirm Occupancy Classification/i });
      await waitFor(() => expect(confirmButton).toBeEnabled());
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(projectApi.update).toHaveBeenCalledWith(
          10,
          expect.objectContaining({
            Proj_OccupancyClassConfirmed: true,
          })
        );
        expect(complianceApi.runCheck).toHaveBeenCalled();
      });
    });

    it('ADV-13: When confirmation update fails, displays error toast without crashing', async () => {
      projectApi.update.mockRejectedValue(new Error('Database write failed'));

      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1', Proj_OccupancyClassConfirmed: false });
      const confirmButton = screen.getByRole('button', { name: /Confirm Occupancy Classification/i });
      await waitFor(() => expect(confirmButton).toBeEnabled());
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(screen.getByText('Could not confirm the occupancy classification.')).toBeInTheDocument();
      });
    });

    it('ADV-14: Confirmed project does not highlight classification select or render confirmation action', () => {
      renderAdversarialComponent({ Proj_OccupancyClass: 'A-1', Proj_OccupancyClassConfirmed: true });
      expect(screen.getByRole('combobox')).not.toHaveClass('border-amber-400');
      expect(screen.queryByText(/Inherited default requires confirmation/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Confirm Occupancy Classification/i })).not.toBeInTheDocument();
    });
  });

  // =========================================================================
  // SECTION 4: FORMULA ACCURACY, MULTI-ROOM SUPPRESSION & EDUCATIONAL NOTICE
  // =========================================================================

  describe('4. Formula Accuracy & Educational Notice', () => {
    it('ADV-15: Displays exact formula equation and dynamic breakdown for A-1 (300m² / 0.65 = 461)', () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: 'A-1' },
        { floor_area: 300.0, load_factor: 0.65, max_occupant_load: 461 }
      );
      expect(screen.getByText('Net usable area ÷ selected m²/person = calculated occupant load')).toBeInTheDocument();
      expect(screen.getByText('300 m² ÷ 0.65 m²/person = max 461 persons')).toBeInTheDocument();
      expect(screen.getByText(/0.65 sqm\/person/i)).toBeInTheDocument();
      expect(screen.getAllByText(/max 461 persons/i)[0]).toBeInTheDocument();
      expect(screen.getByText(/This is an area-based calculation under RA 9514, not the number of physical seats provided by tables and chairs\./i)).toBeInTheDocument();
    });

    it('ADV-16: Displays exact formula equation and dynamic breakdown for A-2 (300m² / 1.40 = 214)', () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: 'A-2' },
        { floor_area: 300.0, load_factor: 1.40, max_occupant_load: 214 }
      );
      expect(screen.getByText('Net usable area ÷ selected m²/person = calculated occupant load')).toBeInTheDocument();
      expect(screen.getByText('300 m² ÷ 1.4 m²/person = max 214 persons')).toBeInTheDocument();
      expect(screen.getByText(/1.4 sqm\/person/i)).toBeInTheDocument();
      expect(screen.getAllByText(/max 214 persons/i)[0]).toBeInTheDocument();
    });

    it('ADV-17: Multi-room layout suppresses global formula breakdown and capacity claims', () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: 'A-1' },
        { floor_area: 500.0, load_factor: null, max_occupant_load: null }
      );
      expect(screen.queryByText('Net usable area ÷ selected m²/person = calculated occupant load')).not.toBeInTheDocument();
      expect(screen.queryByText(/sqm\/person · max/i)).not.toBeInTheDocument();
    });

    it('ADV-18: Unassessed draft suppresses formula breakdown', () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: null, Proj_Status: 'draft' },
        { floor_area: 300.0, load_factor: null, max_occupant_load: null }
      );
      expect(screen.queryByText('Net usable area ÷ selected m²/person = calculated occupant load')).not.toBeInTheDocument();
    });

    it('ADV-19: Handles null floor_area gracefully with fallback dash', () => {
      renderAdversarialComponent(
        { Proj_OccupancyClass: 'A-1' },
        { floor_area: null, load_factor: 0.65, max_occupant_load: 461 }
      );
      expect(screen.getByText('— m² ÷ 0.65 m²/person = max 461 persons')).toBeInTheDocument();
    });
  });

  // =========================================================================
  // SECTION 5: NOMENCLATURE & PURITY CHECKS
  // =========================================================================

  describe('5. Nomenclature & Statutory Purity', () => {
    it('ADV-20: Exact label "Occupancy Classification" is strictly preserved in header', () => {
      renderAdversarialComponent();
      const label = screen.getByText('Occupancy Classification');
      expect(label).toBeInTheDocument();
      expect(label.tagName.toLowerCase()).toBe('label');
    });

    it('ADV-21: No "standing room" appears anywhere in the rendered compliance card', async () => {
      renderAdversarialComponent();
      await waitFor(() => {
        expect(screen.queryByText(/standing room/i)).not.toBeInTheDocument();
      });
    });

    it('ADV-22: No informal abbreviations ("Occ Class", "Occupancy Type") in settings panel', () => {
      renderAdversarialComponent();
      expect(screen.queryByText(/occ class/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/occupancy type/i)).not.toBeInTheDocument();
    });
  });
});
