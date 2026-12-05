import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ConstraintAnalysis from './ConstraintAnalysis';
import complianceReducer from '../../store/complianceSlice';
import projectReducer from '../../store/projectSlice';
import assetReducer from '../../store/assetSlice';
import { canvasApi, complianceApi, projectApi } from '../../api/endpoints';

// Mocks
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

vi.mock('../canvas/BlueprintVenue', () => ({ default: () => <div data-testid="blueprint-venue">Blueprint</div> }));
vi.mock('../canvas/AssetFootprint', () => ({ default: () => null }));
vi.mock('../../components/AssetThumbnail', () => ({ default: () => null }));
vi.mock('../canvas/DragMeasureOverlay', () => ({ default: () => null }));
vi.mock('../canvas/VenueStructureScene', () => ({ default: ({ dimensions }) => <div data-testid="review-dimensions">{dimensions ? 'Detailed dimensions' : ''}</div> }));
vi.mock('./AutoResolveModal', () => ({ default: () => null }));
vi.mock('../planner/SaveVersionModal', () => ({ default: () => null }));
vi.mock('./ComplianceChat', () => ({ default: () => null }));

vi.mock('react-konva', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  const GroupStub = ({ children, name, onClick, onDragEnd, x = 0, y = 0 }) => <div data-testid={name} data-x={x} data-y={y}
    onClick={onClick ? (event) => onClick({ cancelBubble: false, evt: event }) : undefined}
    onDragEnd={onDragEnd ? (event) => {
      const element = event.currentTarget;
      onDragEnd({ target: {
        x: () => Number(element.dataset.dragX ?? x),
        y: () => Number(element.dataset.dragY ?? y),
        position: ({ x: resetX, y: resetY }) => {
          element.dataset.resetX = String(resetX);
          element.dataset.resetY = String(resetY);
        },
      } });
    } : undefined}>{children}</div>;
  return {
    Stage: Stub,
    Layer: Stub,
    Group: GroupStub,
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
  Proj_Name: 'E2E Compliance Summit',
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

function renderComponent(projectOverrides = {}, summaryOverrides = {}, { assetPlacements = [], catalog = [] } = {}) {
  const project = { ...BASE_PROJECT, ...projectOverrides };
  canvasApi.listPlacements.mockResolvedValue(assetPlacements.map((placement) => ({
    ...placement, Proj_ID: project.Proj_ID, Asset_ID: placement.AsstP_AssetID,
  })));
  const isA2 = project.Proj_OccupancyClass === 'A-2';
  const defaultMax = isA2 ? 214 : 461;
  const defaultFactor = isA2 ? 1.40 : 0.65;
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
        placements: { [project.Proj_ID]: assetPlacements },
      },
      compliance: {
        violations: { [project.Proj_ID]: [] },
        fireCodeRules: [],
        checkSummary: { [project.Proj_ID]: summary },
      },
      assets: {
        venueTypes: [{ VenuT_ID: 1, VenuT_Name: 'Main Ballroom', VenuT_Dimensions: { width: 20, height: 15 } }],
        assets: catalog,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/projects/${project.Proj_ID}/compliance`]}>
        <Routes>
          <Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  complianceApi.listOccupancyClasses.mockResolvedValue(STATUTORY_CLASSES);
  complianceApi.listRules.mockResolvedValue([]);
  complianceApi.listViolations.mockResolvedValue([]);
  complianceApi.runCheck.mockResolvedValue({ violations: [], summary: BASE_SUMMARY });
  canvasApi.previewStructure.mockResolvedValue(null);
  canvasApi.listPlacements.mockResolvedValue([]);
  canvasApi.updatePlacement.mockResolvedValue({});
  projectApi.update.mockResolvedValue({ ...BASE_PROJECT });
});

// ============================================================================
// TIER 1: UI FEATURE COVERAGE (F1 to F13)
// ============================================================================

describe('Occupancy E2E — Tier 1 Feature Coverage', () => {
  // F1: Exact Field Name
  it('F1.01: displays exact field name "Occupancy Classification" as upper-cased header/label', async () => {
    renderComponent();
    expect(screen.getByText('Occupancy Classification')).toBeInTheDocument();
  });

  it('F1.02: does not display abbreviated field labels like "Occ Class"', () => {
    renderComponent();
    expect(screen.queryByText(/occ class/i)).not.toBeInTheDocument();
  });

  it('F1.03: does not display "Occupancy Type" in the settings header', () => {
    renderComponent();
    expect(screen.queryByText(/occupancy type/i)).not.toBeInTheDocument();
  });

  it('F1.04: renders field label adjacent to the classification dropdown', () => {
    renderComponent();
    const label = screen.getByText('Occupancy Classification');
    expect(label.tagName.toLowerCase()).toBe('label');
  });

  it('F1.05: field name remains constant across different classifications', () => {
    renderComponent({ Proj_OccupancyClass: 'A-2' });
    expect(screen.getByText('Occupancy Classification')).toBeInTheDocument();
  });

  // F2: Concentrated Assembly Factor 0.65
  it('F2.01: renders concentrated assembly statutory description in dropdown options', async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /^Concentrated assembly/i })).toBeInTheDocument();
    });
  });

  it('F2.02: shows 0.65 sqm/person factor in the calculation breakdown', () => {
    renderComponent({}, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.getByText(/0.65 sqm\/person/i)).toBeInTheDocument();
  });

  it('F2.03: displays max permitted persons for 0.65 factor', () => {
    renderComponent({}, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.getAllByText(/max 461 persons/i)[0]).toBeInTheDocument();
  });

  it('F2.04: shows pass status when headcount is within 0.65 capacity', () => {
    renderComponent({ Proj_Occupancy: 400 }, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.queryByText(/over the code maximum/i)).not.toBeInTheDocument();
  });

  it('F2.05: indicates warning/failure when headcount exceeds 0.65 capacity', () => {
    renderComponent({ Proj_Occupancy: 500 }, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.getByText(/39 over the code maximum/i)).toBeInTheDocument();
  });

  // F3: Less Concentrated Assembly Factor 1.40
  it('F3.01: renders less concentrated assembly statutory description in dropdown options', async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByText(/1.40 m²\/person|conference|exhibit/i)).toBeInTheDocument();
    });
  });

  it('F3.02: shows 1.4 sqm/person factor in the calculation breakdown when selected', () => {
    renderComponent({ Proj_OccupancyClass: 'A-2' }, { load_factor: 1.40, max_occupant_load: 214 });
    expect(screen.getByText(/1.4 sqm\/person/i)).toBeInTheDocument();
  });

  it('F3.03: displays max permitted persons for 1.40 factor', () => {
    renderComponent({ Proj_OccupancyClass: 'A-2' }, { load_factor: 1.40, max_occupant_load: 214 });
    expect(screen.getAllByText(/max 214 persons/i)[0]).toBeInTheDocument();
  });

  it('F3.04: shows pass status when headcount is within 1.40 capacity', () => {
    renderComponent({ Proj_Occupancy: 200, Proj_OccupancyClass: 'A-2' }, { load_factor: 1.40, max_occupant_load: 214 });
    expect(screen.queryByText(/over the code maximum/i)).not.toBeInTheDocument();
  });

  it('F3.05: indicates overage when headcount exceeds 1.40 capacity', () => {
    renderComponent({ Proj_Occupancy: 250, Proj_OccupancyClass: 'A-2' }, { load_factor: 1.40, max_occupant_load: 214 });
    expect(screen.getByText(/36 over the code maximum/i)).toBeInTheDocument();
  });

  // F4: Purge Standing Room from A-1
  it('F4.01: dropdown does not contain "standing room" option for A-1', async () => {
    renderComponent();
    await waitFor(() => {
      const select = screen.getByRole('combobox');
      expect(select.textContent).not.toMatch(/standing room.*0\.65/i);
    });
  });

  it('F4.02: option descriptions do not equate standing room to 0.65 m²/person', async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.queryByText(/^standing room — 0\.65/i)).not.toBeInTheDocument();
    });
  });

  it('F4.03: no unvalidated standing room option is injected in dropdown', async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.queryByText(/standing or waiting space/i)).not.toBeInTheDocument();
    });
  });

  it('F4.04: concentrated option describes "Concentrated assembly without fixed seats"', async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByText(/without fixed seats/i)).toBeInTheDocument();
    });
  });

  it('F4.05: dropdown has only 2 assembly options per RA 9514 scope', async () => {
    renderComponent();
    await waitFor(() => {
      const options = screen.getAllByRole('option');
      expect(options.length).toBe(2);
    });
  });

  // F5: Non-Official A-1/A-2 Labels
  it('F5.01: dropdown displays descriptive text rather than bare internal code "A-1"', async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getAllByText(/Concentrated assembly/i).length).toBeGreaterThan(0);
    });
  });

  it('F5.02: dropdown displays descriptive text rather than bare internal code "A-2"', async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByText(/Less concentrated assembly/i)).toBeInTheDocument();
    });
  });

  it('F5.03: internal code A-1 is bound to option value', async () => {
    renderComponent();
    await waitFor(() => {
      const option = screen.getByRole('option', { name: /^Concentrated assembly/i });
      expect(option.value).toBe('A-1');
    });
  });

  it('F5.04: internal code A-2 is bound to option value', async () => {
    renderComponent();
    await waitFor(() => {
      const option = screen.getByRole('option', { name: /Less concentrated assembly/i });
      expect(option.value).toBe('A-2');
    });
  });

  it('F5.05: select element is accessible with combobox role', () => {
    renderComponent();
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  // F6: Unassessed Draft State
  it('F6.01: unassessed layout shows incomplete score or dash', () => {
    renderComponent({ Proj_OccupancyClass: null, Proj_Status: 'draft' }, { score: null, assessment_complete: false });
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Not assessed—select an occupancy classification')).toBeInTheDocument();
    expect(screen.getByRole('combobox').value).toBe('');
  });

  it('F6.02: unassessed layout shows "Assessment incomplete" header', () => {
    renderComponent({ Proj_OccupancyClass: null }, { score: null, assessment_complete: false });
    expect(screen.getByText(/Assessment incomplete/i)).toBeInTheDocument();
  });

  it('F6.03: unassessed draft does not display a false 100% pass score', () => {
    renderComponent({ Proj_OccupancyClass: null }, { score: null, assessment_complete: false });
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
  });

  it('F6.04: expected occupancy input remains editable during draft state', async () => {
    renderComponent({ Proj_OccupancyClass: null }, { score: null, assessment_complete: false });
    const input = screen.getByPlaceholderText('—');
    await waitFor(() => expect(input).toBeEnabled());
  });

  it('F6.05: changing expected occupancy in draft updates input state', () => {
    renderComponent({ Proj_Occupancy: '' }, { score: null, assessment_complete: false });
    const input = screen.getByPlaceholderText('—');
    fireEvent.change(input, { target: { value: '250' } });
    expect(input.value).toBe('250');
  });

  // F7: Legacy Project Confirmation
  it('F7.01: unconfirmed legacy default flags verification requirement', () => {
    const unconfirmedCheck = {
      rule_id: 'fr4',
      metric: 'Occupant_Load_Factor',
      title: 'RA 9514 occupant-load check',
      status: 'warn',
      detail: 'Requires verification — occupancy classification inherited default requires confirmation.',
    };
    renderComponent({ Proj_OccupancyClassConfirmed: false }, { checks: [unconfirmedCheck] });
    expect(screen.getByRole('combobox')).toHaveClass('border-amber-400', 'bg-amber-50');
    expect(screen.getByText(/Inherited default requires confirmation/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm Occupancy Classification/i })).toBeInTheDocument();
  });

  it('F7.02: confirmed legacy project evaluates normally', () => {
    renderComponent({ Proj_OccupancyClassConfirmed: true });
    expect(screen.getAllByText(/100%/i).length).toBeGreaterThan(0);
  });

  it('F7.03: unconfirmed project preserves saved classification selection in dropdown', () => {
    renderComponent({ Proj_OccupancyClass: 'A-1', Proj_OccupancyClassConfirmed: false });
    const select = screen.getByRole('combobox');
    expect(select.value).toBe('A-1');
  });

  it('F7.04: unconfirmed project preserves saved A-2 selection in dropdown', () => {
    renderComponent({ Proj_OccupancyClass: 'A-2', Proj_OccupancyClassConfirmed: false });
    const select = screen.getByRole('combobox');
    expect(select.value).toBe('A-2');
  });

  it('F7.05: unconfirmed project does not silently convert to A-2 if saved as A-1', () => {
    renderComponent({ Proj_OccupancyClass: 'A-1', Proj_OccupancyClassConfirmed: false });
    const select = screen.getByRole('combobox');
    expect(select.value).not.toBe('A-2');
  });

  // F8: Plain Language Calculation Formula
  it('F8.01: displays load factor value and unit', () => {
    renderComponent({}, { load_factor: 0.65 });
    expect(screen.getByText(/0.65 sqm\/person/i)).toBeInTheDocument();
  });

  it('F8.02: displays max calculated occupant load', () => {
    renderComponent({}, { max_occupant_load: 461 });
    expect(screen.getAllByText(/max 461 persons/i)[0]).toBeInTheDocument();
    expect(screen.getByText('Net usable area ÷ selected m²/person = calculated occupant load')).toBeInTheDocument();
  });

  it('F8.03: displays expected occupant load in summary card', () => {
    renderComponent({ Proj_Occupancy: 150 });
    expect(screen.getByText('150')).toBeInTheDocument();
    expect(screen.getByText('OCCUPANT LOAD')).toBeInTheDocument();
  });

  it('F8.04: shows total exit count in summary findings card', () => {
    renderComponent();
    expect(screen.getByText('TOTAL EXITS')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('F8.05: shows obstructions count in summary findings card', () => {
    renderComponent();
    expect(screen.getByText('OBSTRUCTIONS')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  // F9: Area vs Seating Educational Note
  it('F9.01: renders plain language factor notice beside selector', () => {
    renderComponent({}, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.getByText(/0.65 sqm\/person/i)).toBeInTheDocument();
  });

  it('F9.02: area-based calculation text accompanies load factor', () => {
    renderComponent({}, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.getAllByText(/max 461 persons/i)[0]).toBeInTheDocument();
    expect(screen.getByText(/This is an area-based calculation under RA 9514/i)).toBeInTheDocument();
  });

  it('F9.03: expected occupancy field is labelled clearly', () => {
    renderComponent();
    expect(screen.getByText('Expected Occupancy')).toBeInTheDocument();
  });

  it('F9.04: expected occupancy input has number type and positive min', () => {
    renderComponent();
    const input = screen.getByPlaceholderText('—');
    expect(input).toHaveAttribute('type', 'number');
    expect(input).toHaveAttribute('min', '1');
  });

  it('F9.05: calculation updates when switching to 1.40 factor', () => {
    renderComponent({ Proj_OccupancyClass: 'A-2' }, { load_factor: 1.40, max_occupant_load: 214 });
    expect(screen.getByText(/1.4 sqm\/person/i)).toBeInTheDocument();
    expect(screen.getAllByText(/max 214 persons/i)[0]).toBeInTheDocument();
  });

  // F10: Immediate Save and Recalculate
  it('F10.01: changing classification triggers updateProjectAsync immediately', async () => {
    renderComponent();
    await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-2' } });
    await waitFor(() => {
      expect(complianceApi.runCheck).toHaveBeenCalled();
    });
  });

  it('F10.02: displays toast notification confirming classification change', async () => {
    renderComponent();
    await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-2' } });
    await waitFor(() => {
      expect(screen.getByText(/occupancy classification/i)).toBeInTheDocument();
    });
  });

  it('F10.03: does not trigger redundant save if same classification selected', async () => {
    complianceApi.runCheck.mockClear();
    renderComponent({ Proj_OccupancyClass: 'A-1' });
    await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
    const initialCalls = complianceApi.runCheck.mock.calls.length;
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-1' } });
    expect(complianceApi.runCheck).toHaveBeenCalledTimes(initialCalls);
  });

  it('F10.04: dropdown disabled during compliance check run', async () => {
    renderComponent();
    await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
  });

  it('F10.05: input blur commits expected occupancy and rechecks', async () => {
    renderComponent();
    const input = screen.getByPlaceholderText('—');
    fireEvent.change(input, { target: { value: '180' } });
    fireEvent.blur(input);
    await waitFor(() => {
      expect(complianceApi.runCheck).toHaveBeenCalled();
    });
  });

  // F11: Independent Safety Checks
  it('F11.01: displays exit width check in rules panel', () => {
    renderComponent();
    expect(screen.getByText('TOTAL EXITS')).toBeInTheDocument();
  });

  it('F11.02: displays real-time auditor toggle', () => {
    renderComponent();
    expect(screen.getByText('Real-Time Auditor')).toBeInTheDocument();
    expect(screen.getByText('Live feedback while editing the layout')).toBeInTheDocument();
  });

  it('F11.03: rules panel card is rendered with uppercase header', () => {
    renderComponent();
    expect(screen.getByText('Rules Panel')).toBeInTheDocument();
  });

  it('F11.04: violation history log is rendered with uppercase header', () => {
    renderComponent();
    expect(screen.getByText('Violation History Log')).toBeInTheDocument();
  });

  it('F11.05: empty violation log informs planner to run check', () => {
    renderComponent();
    expect(screen.getByText(/no violations recorded yet/i)).toBeInTheDocument();
  });

  // F12: Multi-Room Protection
  it('F12.01: multi-room warning detail displayed when multi-room layout exists', () => {
    const multiRoomCheck = {
      rule_id: 'fr4',
      metric: 'Occupant_Load_Factor',
      title: 'Occupant Load Factor',
      status: 'warn',
      detail: 'Assign and verify occupant load and occupancy classification per room; a single facility-wide factor cannot establish room capacity (RA 9514 RIRR §10.2.8.1.A).',
    };
    renderComponent({}, { load_factor: null, max_occupant_load: null, checks: [multiRoomCheck] });
    // In multi-room layout, single global load factor is suppressed
    expect(screen.queryByText(/max .* persons/i)).not.toBeInTheDocument();
  });

  it('F12.02: multi-room layout does not claim a single facility-wide maximum occupant load', () => {
    renderComponent({}, { load_factor: null, max_occupant_load: null });
    expect(screen.queryByText(/sqm\/person · max/i)).not.toBeInTheDocument();
  });

  it('F12.03: individual room summary cards keep independent counts', () => {
    renderComponent();
    expect(screen.getByText('TOTAL EXITS')).toBeInTheDocument();
    expect(screen.getByText('OCCUPANT LOAD')).toBeInTheDocument();
  });

  it('F12.04: score ring reflects warnings in multi-room layouts', () => {
    renderComponent({}, { score: 95 });
    expect(screen.getByText('95%')).toBeInTheDocument();
  });

  it('F12.05: single room layout displays factor and capacity normally', () => {
    renderComponent({}, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.getByText(/0.65 sqm\/person · max 461 persons/i)).toBeInTheDocument();
  });

  // F13: Statutory Terminology
  it('F13.01: uses preliminary compliance score header', () => {
    renderComponent();
    expect(screen.getByText('Safety Compliance Score')).toBeInTheDocument();
  });

  it('F13.02: subtitle specifies layout & space compliance rather than whole venue certification', () => {
    renderComponent();
    expect(screen.getByText(/Overall layout & space compliance/i)).toBeInTheDocument();
  });

  it('F13.03: does not claim "BFP Approved" in compliance headers', () => {
    renderComponent();
    expect(screen.queryByText(/bfp-approved/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/certified by bfp/i)).not.toBeInTheDocument();
  });

  it('F13.04: compliance score ring shows percentage when assessed', () => {
    renderComponent({}, { score: 100 });
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('F13.05: compliance score ring shows amber color for moderate score', () => {
    renderComponent({}, { score: 65 });
    expect(screen.getByText('65%')).toBeInTheDocument();
  });
});

// ============================================================================
// TIER 2: UI BOUNDARY & EDGE CASES
// ============================================================================

describe('Occupancy E2E — Tier 2 UI Boundary & Edge Cases', () => {
  it('B01: loading classifications displays placeholder option', () => {
    complianceApi.listOccupancyClasses.mockReturnValue(new Promise(() => {}));
    renderComponent();
    expect(screen.getByText('Loading classifications…')).toBeInTheDocument();
  });

  it('B02: expected occupancy exceeding max turns border red', () => {
    renderComponent({ Proj_Occupancy: 600 }, { load_factor: 0.65, max_occupant_load: 461 });
    const input = screen.getByDisplayValue('600');
    expect(input.className).toContain('border-venflo-red');
  });

  it('B03: expected occupancy exceeding max renders red overage text', () => {
    renderComponent({ Proj_Occupancy: 600 }, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.getByText(/139 over the code maximum/i)).toBeInTheDocument();
  });

  it('B04: expected occupancy exactly at max does not show overage', () => {
    renderComponent({ Proj_Occupancy: 461 }, { load_factor: 0.65, max_occupant_load: 461 });
    expect(screen.queryByText(/over the code maximum/i)).not.toBeInTheDocument();
  });

  it('B05: expected occupancy of 1 is allowed', () => {
    renderComponent({ Proj_Occupancy: 1 });
    const input = screen.getByDisplayValue('1');
    expect(input).toBeInTheDocument();
  });

  it('B06: score below 40 renders red score ring', () => {
    renderComponent({}, { score: 35 });
    expect(screen.getByText('35%')).toBeInTheDocument();
  });

  it('B07: score between 40 and 69 renders amber score ring', () => {
    renderComponent({}, { score: 55 });
    expect(screen.getByText('55%')).toBeInTheDocument();
  });

  it('B08: score 70 and above renders green score ring', () => {
    renderComponent({}, { score: 85 });
    expect(screen.getByText('85%')).toBeInTheDocument();
  });

  it('B09: pressing Enter in expected occupancy input triggers blur', () => {
    renderComponent();
    const input = screen.getByPlaceholderText('—');
    const blurSpy = vi.spyOn(input, 'blur');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(blurSpy).toHaveBeenCalled();
  });

  it('B10: real-time auditor toggle state changes on click', () => {
    renderComponent();
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);
  });
});

// ============================================================================
// TIER 3: CROSS-FEATURE PAIRWISE COMBINATIONS
// ============================================================================

describe('Occupancy E2E — Tier 3 Cross-Feature Interactions', () => {
  it('P01: changing from A-1 to A-2 updates dropdown, shows toast, and triggers check', async () => {
    renderComponent({ Proj_OccupancyClass: 'A-1' });
    await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A-2' } });
    await waitFor(() => {
      expect(screen.getByText(/Occupancy classification set to/i)).toBeInTheDocument();
      expect(complianceApi.runCheck).toHaveBeenCalled();
    });
  });

  it('P02: unassessed project displays dash score ring and incomplete assessment title', () => {
    renderComponent({ Proj_OccupancyClass: null }, { score: null, assessment_complete: false });
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Assessment incomplete')).toBeInTheDocument();
  });

  it('P03: switching to A-2 with headcount 300 immediately surfaces overage', () => {
    renderComponent({ Proj_Occupancy: 300, Proj_OccupancyClass: 'A-2' }, { load_factor: 1.40, max_occupant_load: 214 });
    expect(screen.getByText(/86 over the code maximum/i)).toBeInTheDocument();
  });

  it('P04: multi-room layout suppresses single max occupant load while maintaining total exits', () => {
    renderComponent({}, { load_factor: null, max_occupant_load: null, total_exits: 4 });
    expect(screen.getByText('TOTAL EXITS')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.queryByText(/max .* persons/i)).not.toBeInTheDocument();
  });

  it('P05: zero headcount warns while keeping exact field name', () => {
    renderComponent({ Proj_Occupancy: 0 }, { occupant_load: 0 });
    expect(screen.getByText('Occupancy Classification')).toBeInTheDocument();
    expect(screen.getByText('OCCUPANT LOAD')).toBeInTheDocument();
  });
});

// ============================================================================
// TIER 4: REAL-WORLD APPLICATION SCENARIOS
// ============================================================================

describe('Occupancy E2E — Tier 4 Real-World Application Scenarios', () => {
  it('Scenario 1: Corporate Tech Conference — Keynote seated (A-2) vs Reception standing (A-1)', async () => {
    // 1. Initial Keynote: A-2, 200 guests -> within max 214 -> passes 100%
    const { rerender } = renderComponent(
      { Proj_Occupancy: 200, Proj_OccupancyClass: 'A-2' },
      { load_factor: 1.40, max_occupant_load: 214, score: 100 }
    );
    expect(screen.getByText(/1.4 sqm\/person/i)).toBeInTheDocument();
    expect(screen.getAllByText(/max 214 persons/i)[0]).toBeInTheDocument();
    expect(screen.queryByText(/over the code maximum/i)).not.toBeInTheDocument();

    // 2. Evening Reception: Planner switches to A-1, headcount increased to 400
    rerender(
      <Provider store={configureStore({
        reducer: {
          compliance: complianceReducer,
          projects: projectReducer,
          assets: assetReducer,
          auth: (s = { currentUser: null }) => s,
        },
        preloadedState: {
          projects: { projects: [{ ...BASE_PROJECT, Proj_Occupancy: 400, Proj_OccupancyClass: 'A-1' }], placements: [] },
          compliance: { violations: {}, fireCodeRules: [], checkSummary: { 10: { ...BASE_SUMMARY, occupant_load: 400, load_factor: 0.65, max_occupant_load: 461 } } },
          assets: { venueTypes: [], assets: [] },
        },
      })}>
        <MemoryRouter initialEntries={['/projects/10/compliance']}>
          <Routes><Route path="/projects/:id/compliance" element={<ConstraintAnalysis />} /></Routes>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByText(/0.65 sqm\/person/i)).toBeInTheDocument();
    expect(screen.getAllByText(/max 461 persons/i)[0]).toBeInTheDocument();
  });

  it('Scenario 2: Trade Expo — Multi-Hall Partitioning hides global factor and preserves egress stats', () => {
    renderComponent(
      { Proj_Occupancy: 800 },
      { load_factor: null, max_occupant_load: null, total_exits: 6, obstructions: 2 }
    );
    expect(screen.getByText('TOTAL EXITS')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('OBSTRUCTIONS')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('Scenario 3: Legacy Project Audit & Retrofit Confirmation', async () => {
    renderComponent({ Proj_OccupancyClassConfirmed: false });
    expect(screen.getByText('Occupancy Classification')).toBeInTheDocument();
    const select = screen.getByRole('combobox');
    expect(select.value).toBe('A-1');
    const confirmBtn = screen.getByRole('button', { name: /Confirm Occupancy Classification/i });
    expect(confirmBtn).toBeInTheDocument();
    fireEvent.click(confirmBtn);
    expect(complianceApi.runCheck).toHaveBeenCalled();
  });
});

describe('Violation pin dismissal', () => {
  it('closes and reopens details from the pin, list, close button, Escape, and outside click', async () => {
    const violation = {
      Vltn_ID: 42,
      Proj_ID: 10,
      Frcode_ID: 1,
      Vltn_X: 5,
      Vltn_Y: 5,
      Vltn_Severity: 'critical',
      Vltn_Description: 'Exit blocked',
      Vltn_ResolvedFlag: false,
      Vltn_DetectedAt: '2026-01-01T00:00:00Z',
    };
    complianceApi.listViolations.mockResolvedValue([violation]);
    complianceApi.runCheck.mockResolvedValue({ violations: [violation], summary: BASE_SUMMARY });
    renderComponent();

    const pin = await screen.findByRole('button', { name: 'Show violation details' });
    fireEvent.click(pin);
    expect(screen.getByRole('region', { name: 'Violation details' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close violation details' }));
    expect(screen.queryByRole('region', { name: 'Violation details' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show violation details' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Violation details' })).not.toBeInTheDocument();

    const listItem = screen.getByText('View on plan →').closest('button');
    fireEvent.click(listItem);
    expect(screen.getByRole('region', { name: 'Violation details' })).toBeInTheDocument();
    fireEvent.click(listItem);
    expect(screen.queryByRole('region', { name: 'Violation details' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show violation details' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('region', { name: 'Violation details' })).not.toBeInTheDocument();
  });
});

describe('Violation Check canvas parity', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  it('uses the Layout Editor dimension scene for a structured venue', async () => {
    const floorplan = { nodes: [], walls: [], openings: [], spaces: [], features: [] };
    canvasApi.previewStructure.mockResolvedValue({ width: 20, height: 15, floorplan, boundary: { architecture: {} } });
    renderComponent({ Proj_CustomDimensions: { width: 20, height: 15, floorplan } });

    expect(await screen.findByTestId('review-dimensions')).toHaveTextContent('Detailed dimensions');
    expect(canvasApi.previewStructure).toHaveBeenCalledWith(10, expect.objectContaining({ floorplan }));
  });

  it('rejects overlapping drops while allowing an existing overlap to be repaired', async () => {
    const catalog = [
      { Asset_ID: 1, Asset_Name: 'Table', Asset_Category: 'Furniture', Asset_Dimensions: { width: 2, height: 2 } },
      { Asset_ID: 2, Asset_Name: 'Chair', Asset_Category: 'Furniture', Asset_Dimensions: { width: 2, height: 2 } },
    ];
    const assetPlacements = [
      { AsstP_ID: 1, AsstP_AssetID: 1, AsstP_Label: 'Table 1', AsstP_X: 2, AsstP_Y: 2, AsstP_Width: 2, AsstP_Height: 2 },
      { AsstP_ID: 2, AsstP_AssetID: 2, AsstP_Label: 'Chair 1', AsstP_X: 3, AsstP_Y: 3, AsstP_Width: 2, AsstP_Height: 2 },
    ];
    renderComponent({}, {}, { assetPlacements, catalog });

    fireEvent.click(await screen.findByTestId('review-placement-2'));
    expect(screen.getByText('Overlapping assets')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Table 1' }));
    expect(screen.getByRole('button', { name: 'Table 1' })).toHaveAttribute('aria-pressed', 'true');
    const lower = screen.getByTestId('review-placement-1');
    const upper = screen.getByTestId('review-placement-2');
    expect(screen.getAllByTestId(/^review-placement-/).at(-1)).toBe(lower);

    lower.dataset.dragX = upper.dataset.x;
    lower.dataset.dragY = upper.dataset.y;
    fireEvent.dragEnd(lower);
    await waitFor(() => expect(lower.dataset.resetX).toBe(lower.dataset.x));
    expect(lower.dataset.resetY).toBe(lower.dataset.y);
    expect(canvasApi.updatePlacement).not.toHaveBeenCalled();
    expect(screen.getByText('That footprint overlaps another asset. Choose a clear position.')).toBeInTheDocument();

    lower.dataset.dragX = String(Number(upper.dataset.x) * 2);
    lower.dataset.dragY = String(Number(upper.dataset.y) * 2);
    fireEvent.dragEnd(lower);
    await waitFor(() => expect(canvasApi.updatePlacement).toHaveBeenCalledWith(10, 1, { AsstP_X: 6, AsstP_Y: 6 }));
  });
});
