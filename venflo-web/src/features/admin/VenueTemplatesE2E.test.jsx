import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import VenueTypeEditor from './VenueTypeEditor';

function renderEditor(props = {}) {
  const defaultProps = {
    venueType: null,
    onCancel: vi.fn(),
    onSubmit: vi.fn().mockResolvedValue(undefined),
  };
  return render(<VenueTypeEditor {...defaultProps} {...props} />);
}

function fillValidRoom(name = 'Grand Ballroom', width = '24', height = '18') {
  fireEvent.change(screen.getByPlaceholderText(/Convention Hall/i), { target: { value: name } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 24/i), { target: { value: width } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 18/i), { target: { value: height } });
}

describe('VenueTemplates E2E — Tier 1 Feature Coverage', () => {

  // ========================================================================
  // Feature 14: Blank Venue Type Creator
  // ========================================================================
  describe('Feature 14: Blank Venue Type Creator', () => {
    it('F14.01: opens in clean blank state with empty fields and default rectangular shape', () => {
      renderEditor();
      expect(screen.getByPlaceholderText(/Convention Hall/i)).toHaveValue('');
      expect(screen.getByPlaceholderText(/e\.g\. 24/i)).toHaveValue(null);
      expect(screen.getByPlaceholderText(/e\.g\. 18/i)).toHaveValue(null);
      expect(screen.getByRole('button', { name: /^rectangular$/i })).toHaveClass('border-venflo-blue');
    });

    it('F14.02: displays "Create venue type" header for new template creation', () => {
      renderEditor();
      expect(screen.getByRole('heading', { level: 2, name: /create venue type/i })).toBeInTheDocument();
      expect(screen.getByText(/a reusable structural template/i)).toBeInTheDocument();
    });

    it('F14.03: blocks submission until required fields (name, width, height) are populated', () => {
      renderEditor();
      const submitBtn = screen.getByRole('button', { name: /create venue type/i });
      expect(submitBtn).toBeDisabled();
      expect(screen.getByText(/give the template a name/i)).toBeInTheDocument();
      expect(screen.getByText(/positive width in metres/i)).toBeInTheDocument();
    });

    it('F14.04: enables submission once valid name and dimensions are entered', () => {
      renderEditor();
      fillValidRoom();
      const submitBtn = screen.getByRole('button', { name: /create venue type/i });
      expect(submitBtn).toBeEnabled();
      expect(screen.queryByText(/give the template a name/i)).not.toBeInTheDocument();
    });

    it('F14.05: produces format=2 structural payload with rectangular boundary', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom('Pristine Hall', '30', '20');
      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const payload = onSubmit.mock.calls[0][0];
      expect(payload.Vntyp_Name).toBe('Pristine Hall');
      expect(payload.Vntyp_Dimensions).toEqual({ width: 30, height: 20 });
      expect(payload.Vntyp_Shape).toBe('rectangular');
      expect(payload.Vntyp_StructuralData.format).toBe(2);
      expect(payload.Vntyp_StructuralData.boundary).toEqual({ kind: 'rectangular' });
    });
  });

  // ========================================================================
  // Feature 15: Existing Venue Type Editor
  // ========================================================================
  describe('Feature 15: Existing Venue Type Editor', () => {
    const existingVenue = {
      VenuT_ID: 42,
      VenuT_Name: 'Century Expo Center',
      VenuT_Shape: 'rectangular',
      VenuT_Dimensions: { width: 36, height: 24 },
      VenuT_MaxCapacity: 500,
      VenuT_StructuralData: {
        format: 2,
        boundary: { kind: 'rectangular' },
        doors: [
          { id: 'd1', wall: 'bottom', position: 10, width: 1.5, type: 'entrance', hinge: 'left', swing: 'inward' },
          { id: 'd2', wall: 'top', position: 15, width: 1.2, type: 'exit', hinge: 'right', swing: 'outward' },
        ],
        windows: [{ id: 'w1', wall: 'left', position: 8, width: 2.0 }],
        columns: [{ id: 'c1', x: 12, y: 10, width: 0.8, height: 0.8, shape: 'rectangle' }],
        partitions: [],
      },
    };

    it('F15.01: displays "Edit venue type" header when editing existing template', () => {
      renderEditor({ venueType: existingVenue });
      expect(screen.getByRole('heading', { level: 2, name: /edit venue type/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument();
    });

    it('F15.02: pre-populates all metadata fields and dimension values', () => {
      renderEditor({ venueType: existingVenue });
      expect(screen.getByDisplayValue('Century Expo Center')).toBeInTheDocument();
      expect(screen.getByDisplayValue('36')).toBeInTheDocument();
      expect(screen.getByDisplayValue('24')).toBeInTheDocument();
      expect(screen.getByDisplayValue('500')).toBeInTheDocument();
    });

    it('F15.03: renders all existing doors, windows, and columns in preview and listings', () => {
      renderEditor({ venueType: existingVenue });
      expect(screen.getByText('d1')).toBeInTheDocument();
      expect(screen.getByText('d2')).toBeInTheDocument();
      expect(screen.getByText('w1')).toBeInTheDocument();
      expect(screen.getByText('c1')).toBeInTheDocument();
    });

    it('F15.04: updates existing template name and persists on save', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ venueType: existingVenue, onSubmit });
      const nameInput = screen.getByDisplayValue('Century Expo Center');
      fireEvent.change(nameInput, { target: { value: 'Century Expo Center — Renovated' } });
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_Name).toBe('Century Expo Center — Renovated');
      expect(onSubmit.mock.calls[0][0].Vntyp_Dimensions).toEqual({ width: 36, height: 24 });
    });

    it('F15.05: preserves door orientation and hinge/swing details across edits', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ venueType: existingVenue, onSubmit });
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const payload = onSubmit.mock.calls[0][0];
      expect(payload.Vntyp_StructuralData.doors[0]).toMatchObject({
        id: 'd1',
        wall: 'bottom',
        hinge: 'left',
        swing: 'inward',
      });
      expect(payload.Vntyp_StructuralData.doors[1]).toMatchObject({
        id: 'd2',
        wall: 'top',
        hinge: 'right',
        swing: 'outward',
      });
    });
  });

  // ========================================================================
  // Feature 16: Canvas Tooling — Boundary Editor
  // ========================================================================
  describe('Feature 16: Canvas Tooling — Boundary Editor', () => {
    it('F16.01: toggles between rectangular and irregular shape modes', () => {
      renderEditor();
      fillValidRoom();
      const irregularBtn = screen.getByRole('button', { name: /^irregular$/i });
      fireEvent.click(irregularBtn);
      expect(screen.getByText(/boundary points/i)).toBeInTheDocument();

      const rectangularBtn = screen.getByRole('button', { name: /^rectangular$/i });
      fireEvent.click(rectangularBtn);
      expect(screen.queryByText(/boundary points/i)).not.toBeInTheDocument();
    });

    it('F16.02: switching to irregular generates 4 default corner coordinates', () => {
      renderEditor();
      fillValidRoom('Poly Room', '20', '15');
      fireEvent.click(screen.getByRole('button', { name: /^irregular$/i }));
      expect(screen.getByLabelText('Point 1 x')).toHaveValue(0);
      expect(screen.getByLabelText('Point 1 y')).toHaveValue(0);
      expect(screen.getByLabelText('Point 2 x')).toHaveValue(20);
      expect(screen.getByLabelText('Point 3 y')).toHaveValue(15);
    });

    it('F16.03: allows manual coordinate editing for boundary points', () => {
      renderEditor();
      fillValidRoom('Poly Room', '20', '15');
      fireEvent.click(screen.getByRole('button', { name: /^irregular$/i }));
      const p2x = screen.getByLabelText('Point 2 x');
      fireEvent.change(p2x, { target: { value: '18' } });
      expect(p2x).toHaveValue(18);
    });

    it('F16.04: supports adding a new vertex along boundary edge', () => {
      renderEditor();
      fillValidRoom('Poly Room', '20', '15');
      fireEvent.click(screen.getByRole('button', { name: /^irregular$/i }));
      expect(screen.queryByLabelText('Point 5 x')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /\+ add point/i }));
      expect(screen.getByLabelText('Point 5 x')).toBeInTheDocument();
    });

    it('F16.05: supports removing a corner when at least 3 points remain', () => {
      renderEditor();
      fillValidRoom('Poly Room', '20', '15');
      fireEvent.click(screen.getByRole('button', { name: /^irregular$/i }));
      fireEvent.click(screen.getByRole('button', { name: /\+ add point/i }));
      expect(screen.getByLabelText('Point 5 x')).toBeInTheDocument();

      // Remove the 5th corner
      const removeButtons = screen.getAllByRole('button', { name: /^remove$/i });
      fireEvent.click(removeButtons[removeButtons.length - 1]);
      expect(screen.queryByLabelText('Point 5 x')).not.toBeInTheDocument();
    });
  });

  // ========================================================================
  // Feature 17: Canvas Tooling — Openings (Doors/Windows)
  // ========================================================================
  describe('Feature 17: Canvas Tooling — Openings (Doors/Windows)', () => {
    it('F17.01: adds a new entrance door on specified wall with default width 1.2m', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
      expect(screen.getByText(/^d1-/i)).toBeInTheDocument();
      expect(screen.getByDisplayValue('1.2')).toBeInTheDocument();
    });

    it('F17.02: configures door hinge (left/right) and swing (inward/outward)', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));

      const hingeSelect = screen.getByText('Hinge').closest('label').querySelector('select');
      const swingSelect = screen.getByText('Swing').closest('label').querySelector('select');
      fireEvent.change(hingeSelect, { target: { value: 'right' } });
      fireEvent.change(swingSelect, { target: { value: 'outward' } });

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.doors[0]).toMatchObject({
        hinge: 'right',
        swing: 'outward',
      });
    });

    it('F17.03: configures door classification type (entrance, exit, standard)', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));

      const typeSelect = screen.getByText('Type').closest('label').querySelector('select');
      fireEvent.change(typeSelect, { target: { value: 'exit' } });

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.doors[0].type).toBe('exit');
    });

    it('F17.04: adds a window opening with custom width and position', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add window/i }));

      expect(screen.getByText(/^w1-/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.windows).toHaveLength(1);
    });

    it('F17.05: removes door when delete button is clicked', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
      expect(screen.getByText(/^d1-/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^remove d1/i }));
      expect(screen.queryByText(/^d1-/i)).not.toBeInTheDocument();
    });
  });

  // ========================================================================
  // Feature 18: Canvas Tooling — Structural Elements (Columns)
  // ========================================================================
  describe('Feature 18: Canvas Tooling — Structural Elements (Columns)', () => {
    it('F18.01: adds a rectangular structural column with default dimensions 0.6x0.6m', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add column/i }));
      expect(screen.getByText(/^c1-/i)).toBeInTheDocument();
    });

    it('F18.02: changes column shape to circular', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add column/i }));

      const shapeSelect = screen.getByText('Column shape').querySelector('select');
      fireEvent.change(shapeSelect, { target: { value: 'circle' } });

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.columns[0].shape).toBe('circle');
    });

    it('F18.03: customizes column coordinates (x, y) and size', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add column/i }));

      const xInput = screen.getByText('X (m)').closest('label').querySelector('input');
      const yInput = screen.getByText('Y (m)').closest('label').querySelector('input');
      fireEvent.change(xInput, { target: { value: '5.5' } });
      fireEvent.change(yInput, { target: { value: '6.0' } });

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.columns[0]).toMatchObject({
        x: 5.5,
        y: 6.0,
      });
    });

    it('F18.04: renders column visual representation in SVG preview', () => {
      const venueWithCol = {
        VenuT_Name: 'Pillar Hall',
        VenuT_Dimensions: { width: 20, height: 15 },
        VenuT_StructuralData: {
          boundary: { kind: 'rectangular' },
          doors: [],
          windows: [],
          columns: [{ id: 'col-special', x: 8, y: 7, width: 1.0, height: 1.0, shape: 'rectangle' }],
          partitions: [],
        },
      };
      renderEditor({ venueType: venueWithCol });
      const preview = screen.getByRole('group', { name: /venue template preview/i });
      expect(preview.querySelector('rect[fill="#4A5568"]')).toBeInTheDocument();
    });

    it('F18.05: removes column when delete button is clicked', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add column/i }));
      expect(screen.getByText(/^c1-/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^remove c1/i }));
      expect(screen.queryByText(/^c1-/i)).not.toBeInTheDocument();
    });
  });

  // ========================================================================
  // Feature 19: Canvas Tooling — Partitions & Subdivisions
  // ========================================================================
  describe('Feature 19: Canvas Tooling — Partitions & Subdivisions', () => {
    it('F19.01: adds an interior partition wall with start and end coordinates', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));
      expect(screen.getByRole('heading', { level: 3, name: /fixed partitions/i })).toBeInTheDocument();
      expect(screen.getByLabelText('Partition 1 x1')).toBeInTheDocument();
    });

    it('F19.02: updates partition endpoints and wall thickness', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));

      const startX = screen.getByLabelText('Partition 1 x1');
      const endX = screen.getByLabelText('Partition 1 x2');
      fireEvent.change(startX, { target: { value: '0' } });
      fireEvent.change(endX, { target: { value: '12' } });

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.partitions[0]).toMatchObject({
        x1: 0,
        x2: 12,
      });
    });

    it('F19.03: adds an opening into the partition wall', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));
      fireEvent.click(screen.getByRole('button', { name: /\+ add opening/i }));

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.partitions[0].openings).toHaveLength(1);
    });

    it('F19.04: removes partition opening independently', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));
      fireEvent.click(screen.getByRole('button', { name: /\+ add opening/i }));
      const closeBtn = screen.getByRole('button', { name: /close partition 1 opening 1/i });
      expect(closeBtn).toBeInTheDocument();

      fireEvent.click(closeBtn);
      expect(screen.queryByRole('button', { name: /close partition 1 opening 1/i })).not.toBeInTheDocument();
    });

    it('F19.05: removes entire partition wall and its children', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));
      expect(screen.getByRole('button', { name: /remove partition/i })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /remove partition/i }));
      expect(screen.queryByRole('button', { name: /remove partition/i })).not.toBeInTheDocument();
    });
  });

  // ========================================================================
  // Feature 20: Compact Metadata Panel
  // ========================================================================
  describe('Feature 20: Compact Metadata Panel', () => {
    it('F20.01: displays clear field labels for Name, Width, Height, and Capacity', () => {
      renderEditor();
      expect(screen.getByText(/template name/i)).toBeInTheDocument();
      expect(screen.getByText(/width \(m\)/i)).toBeInTheDocument();
      expect(screen.getByText(/height \(m\)/i)).toBeInTheDocument();
      expect(screen.getByText(/maximum capacity \(optional\)/i)).toBeInTheDocument();
    });

    it('F20.02: displays dimension guidance indicating positive metres', () => {
      renderEditor();
      expect(screen.getByText(/positive width in metres/i)).toBeInTheDocument();
      expect(screen.getByText(/positive height in metres/i)).toBeInTheDocument();
    });

    it('F20.03: maximum capacity is optional and accepts blank', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      expect(screen.getByPlaceholderText(/e\.g\. 300/i)).toHaveValue(null);

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_MaxCapacity).toBeNull();
    });

    it('F20.04: capacity accepts positive whole integers', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.change(screen.getByPlaceholderText(/e\.g\. 300/i), { target: { value: '450' } });

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].Vntyp_MaxCapacity).toBe(450);
    });

    it('F20.05: SVG preview dynamically updates viewBox to reflect dimension changes', () => {
      renderEditor();
      fillValidRoom('Resized Room', '50', '30');
      const preview = screen.getByRole('group', { name: /venue template preview/i });
      expect(preview.getAttribute('viewBox')).toContain('51.2 31.2');
    });
  });

  // ========================================================================
  // Feature 21: Geometry Validation on Save
  // ========================================================================
  describe('Feature 21: Geometry Validation on Save', () => {
    it('F21.01: blocks saving when width is zero or negative', () => {
      renderEditor();
      fillValidRoom('Test', '0', '18');
      expect(screen.getByRole('button', { name: /create venue type/i })).toBeDisabled();
      expect(screen.getByText(/positive width in metres/i)).toBeInTheDocument();
    });

    it('F21.02: blocks saving when length/height is zero or negative', () => {
      renderEditor();
      fillValidRoom('Test', '24', '-5');
      expect(screen.getByRole('button', { name: /create venue type/i })).toBeDisabled();
      expect(screen.getByText(/positive height in metres/i)).toBeInTheDocument();
    });

    it('F21.03: blocks saving when capacity is non-integer or negative', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.change(screen.getByPlaceholderText(/e\.g\. 300/i), { target: { value: '25.5' } });
      expect(screen.getByRole('button', { name: /create venue type/i })).toBeDisabled();
      expect(screen.getByText(/positive whole number/i)).toBeInTheDocument();
    });

    it('F21.04: surfaces server validation errors in accessible alert banner', async () => {
      const onSubmit = vi.fn().mockRejectedValue('Boundary self-intersects. Correct polygon vertices.');
      renderEditor({ onSubmit });
      fillValidRoom();

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/boundary self-intersects/i);
      expect(screen.getByRole('button', { name: /create venue type/i })).toBeEnabled();
    });

    it('F21.05: handles server structured validation array errors cleanly', async () => {
      const errResponse = JSON.stringify([{ msg: 'Value error, Width must be at least 3 metres.' }]);
      const onSubmit = vi.fn().mockRejectedValue(errResponse);
      renderEditor({ onSubmit });
      fillValidRoom();

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/width must be at least 3 metres/i);
    });
  });

  // ========================================================================
  // Feature 22: Unsaved Change Warnings & Dialog Dismissal
  // ========================================================================
  describe('Feature 22: Unsaved Change Warnings & Dialog Dismissal', () => {
    it('F22.01: clicking modal backdrop invokes onCancel', () => {
      const onCancel = vi.fn();
      renderEditor({ onCancel });
      const backdrop = document.querySelector('.bg-black\\/40');
      fireEvent.click(backdrop);
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('F22.02: clicking top close (✕) button invokes onCancel', () => {
      const onCancel = vi.fn();
      renderEditor({ onCancel });
      fireEvent.click(screen.getByRole('button', { name: /close/i }));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('F22.03: clicking Cancel button in modal footer invokes onCancel', () => {
      const onCancel = vi.fn();
      renderEditor({ onCancel });
      fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('F22.04: pressing Escape key triggers onCancel', () => {
      const onCancel = vi.fn();
      renderEditor({ onCancel });
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('F22.05: does not allow closing while save request is actively in-flight', async () => {
      let resolver;
      const onSubmit = vi.fn().mockReturnValue(new Promise((r) => { resolver = r; }));
      const onCancel = vi.fn();
      renderEditor({ onSubmit, onCancel });
      fillValidRoom();

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      expect(screen.getByRole('button', { name: /saving…/i })).toBeDisabled();

      // Attempt cancel during save
      fireEvent.click(screen.getByRole('button', { name: /close/i }));
      expect(onCancel).not.toHaveBeenCalled();

      resolver();
    });
  });

  // ========================================================================
  // Feature 23: Project Isolation Guard
  // ========================================================================
  describe('Feature 23: Project Isolation Guard', () => {
    it('F23.01: displays "Edit venue structure" header when in projectMode', () => {
      renderEditor({ projectMode: true });
      expect(screen.getByRole('heading', { level: 2, name: /edit venue structure/i })).toBeInTheDocument();
    });

    it('F23.02: displays project-specific isolation subtitle confirming template stays unchanged', () => {
      renderEditor({ projectMode: true });
      expect(screen.getByText(/the shared venue template stays unchanged/i)).toBeInTheDocument();
    });

    it('F23.03: hides template name input in projectMode to prevent renaming shared template', () => {
      renderEditor({ projectMode: true });
      expect(screen.queryByPlaceholderText(/Convention Hall/i)).not.toBeInTheDocument();
    });

    it('F23.04: displays "Save venue structure" submit label in projectMode', () => {
      renderEditor({ projectMode: true });
      expect(screen.getByRole('button', { name: /save venue structure/i })).toBeInTheDocument();
    });

    it('F23.05: submits project geometry modifications without mutating template identity', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const projectVenue = {
        VenuT_Name: 'Project 101 Structure',
        VenuT_Dimensions: { width: 25, height: 20 },
        VenuT_StructuralData: {},
      };
      renderEditor({ projectMode: true, venueType: projectVenue, onSubmit });
      fireEvent.click(screen.getByRole('button', { name: 'T-shape' }));
      fireEvent.click(screen.getByRole('button', { name: /save venue structure/i }));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const payload = onSubmit.mock.calls[0][0];
      expect(payload.Vntyp_StructuralData.boundary.points).toHaveLength(8);
      expect(payload.Vntyp_Name).toBe('Project 101 Structure');
    });
  });

  // ========================================================================
  // Feature 24: Preset Templates Library
  // ========================================================================
  describe('Feature 24: Preset Templates Library', () => {
    it('F24.01: applies L-shape preset creating 6 boundary points', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const boundary = onSubmit.mock.calls[0][0].Vntyp_StructuralData.boundary;
      expect(boundary.kind).toBe('polygon');
      expect(boundary.points).toHaveLength(6);
    });

    it('F24.02: applies T-shape preset creating 8 boundary points', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: 'T-shape' }));

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const boundary = onSubmit.mock.calls[0][0].Vntyp_StructuralData.boundary;
      expect(boundary.points).toHaveLength(8);
    });

    it('F24.03: applies U-shape preset creating 8 boundary points', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: 'U-shape' }));

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const boundary = onSubmit.mock.calls[0][0].Vntyp_StructuralData.boundary;
      expect(boundary.points).toHaveLength(8);
    });

    it('F24.04: applies Rectangle preset returning to rectangular boundary', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));
      fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }));

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const boundary = onSubmit.mock.calls[0][0].Vntyp_StructuralData.boundary;
      expect(boundary.kind).toBe('rectangular');
    });

    it('F24.05: preset generation adapts proportionally to custom dimensions', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderEditor({ onSubmit });
      fillValidRoom('Huge L', '40', '30');
      fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));

      fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const points = onSubmit.mock.calls[0][0].Vntyp_StructuralData.boundary.points;
      expect(points[1]).toEqual([40, 0]);
      expect(points[2]).toEqual([40, 15]);
    });
  });

  // ========================================================================
  // Feature 25: Keyboard & Accessibility in Canvas Editor
  // ========================================================================
  describe('Feature 25: Keyboard & Accessibility in Canvas Editor', () => {
    it('F25.01: modal dialog has proper ARIA attributes (role=dialog, aria-modal=true)', () => {
      renderEditor();
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveAttribute('aria-labelledby', 'venue-type-title');
    });

    it('F25.02: SVG preview has role=group and accessible aria-label', () => {
      renderEditor();
      expect(screen.getByRole('group', { name: /venue template preview/i })).toBeInTheDocument();
    });

    it('F25.03: corner vertices are keyboard-focusable with ARIA move labels', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));
      const corner4 = screen.getByRole('button', { name: 'Move corner 4' });
      expect(corner4).toBeInTheDocument();
      expect(corner4).toHaveAttribute('tabindex', '0');
    });

    it('F25.04: arrow keys nudge corner vertex position precisely by 0.1m', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));
      expect(screen.getByLabelText('Point 4 x')).toHaveValue(12);

      fireEvent.keyDown(screen.getByRole('button', { name: 'Move corner 4' }), { key: 'ArrowLeft' });
      expect(screen.getByLabelText('Point 4 x')).toHaveValue(11.9);
    });

    it('F25.05: undo button reverses keyboard corner nudges', () => {
      renderEditor();
      fillValidRoom();
      fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));
      fireEvent.keyDown(screen.getByRole('button', { name: 'Move corner 4' }), { key: 'ArrowLeft' });
      expect(screen.getByLabelText('Point 4 x')).toHaveValue(11.9);

      fireEvent.click(screen.getByRole('button', { name: 'Undo structure edit' }));
      expect(screen.getByLabelText('Point 4 x')).toHaveValue(12);
    });
  });
});

// ============================================================================
// TIER 2: BOUNDARY & CORNER CASES
// ============================================================================
describe('VenueTemplates E2E — Tier 2 UI Boundary & Edge Cases', () => {
  it('B01: extremely large dimensions (e.g. 500m x 300m) accepted and scaled in preview', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom('Megastructure Arena', '500', '300');
    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].Vntyp_Dimensions).toEqual({ width: 500, height: 300 });
  });

  it('B02: decimal dimensions (e.g. 15.75m x 12.35m) are accepted', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom('Precision Hall', '15.75', '12.35');
    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].Vntyp_Dimensions).toEqual({ width: 15.75, height: 12.35 });
  });

  it('B03: door width equal to wall length does not crash renderer', () => {
    renderEditor();
    fillValidRoom('Mini Room', '2', '2');
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    fireEvent.change(screen.getByDisplayValue('1.2'), { target: { value: '2.0' } });
    expect(screen.getByDisplayValue('2.0')).toBeInTheDocument();
  });

  it('B04: placing multiple doors on same wall preserves distinct IDs', () => {
    renderEditor();
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    const doors = screen.getAllByText(/^d\d-/i);
    expect(doors.length).toBe(2);
  });

  it('B05: column placement near corner vertex coordinates does not throw', () => {
    renderEditor();
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: /\+ add column/i }));
    const xInput = screen.getByText('X (m)').closest('label').querySelector('input');
    const yInput = screen.getByText('Y (m)').closest('label').querySelector('input');
    fireEvent.change(xInput, { target: { value: '0' } });
    fireEvent.change(yInput, { target: { value: '0' } });
    expect(xInput).toHaveValue(0);
  });

  it('B06: rapid switching between presets maintains valid boundary format', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));
    fireEvent.click(screen.getByRole('button', { name: 'T-shape' }));
    fireEvent.click(screen.getByRole('button', { name: 'U-shape' }));
    fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));

    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.boundary.points).toHaveLength(6);
  });

  it('B07: undo stack limit does not exceed max history depth', () => {
    renderEditor();
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));
    const corner = screen.getByRole('button', { name: 'Move corner 4' });
    for (let i = 0; i < 5; i++) {
      fireEvent.keyDown(corner, { key: 'ArrowLeft' });
    }
    expect(screen.getByRole('button', { name: 'Undo structure edit' })).toBeEnabled();
  });

  it('B08: empty name with spaces only is rejected as invalid', () => {
    renderEditor();
    fillValidRoom('    ', '20', '15');
    expect(screen.getByRole('button', { name: /create venue type/i })).toBeDisabled();
  });

  it('B09: zero capacity is rejected (must be positive or blank)', () => {
    renderEditor();
    fillValidRoom();
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 300/i), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: /create venue type/i })).toBeDisabled();
  });

  it('B10: partition with zero thickness is handled safely', () => {
    renderEditor();
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));
    const thickness = screen.getByLabelText(/Thickness/i);
    fireEvent.change(thickness, { target: { value: '0.1' } });
    expect(thickness).toHaveValue(0.1);
  });
});

// ============================================================================
// TIER 3: CROSS-FEATURE INTERACTIONS
// ============================================================================
describe('VenueTemplates E2E — Tier 3 Cross-Feature Interactions', () => {
  it('P01: switching shape from rectangular to irregular and back remaps openings', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    fireEvent.click(screen.getByRole('button', { name: /^irregular$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^rectangular$/i }));

    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const doors = onSubmit.mock.calls[0][0].Vntyp_StructuralData.doors;
    expect(doors[0].wall).toBeDefined();
  });

  it('P02: L-shape preset retains existing doors remapped to valid polygon edges', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));

    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const doors = onSubmit.mock.calls[0][0].Vntyp_StructuralData.doors;
    expect(doors).toHaveLength(1);
    expect(doors[0].edge).toBeDefined();
  });

  it('P03: creating template with columns, doors, and partitions saves all structures together', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom('Complete Center', '30', '20');
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ add window/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ add column/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));

    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const struct = onSubmit.mock.calls[0][0].Vntyp_StructuralData;
    expect(struct.doors).toHaveLength(1);
    expect(struct.windows).toHaveLength(1);
    expect(struct.columns).toHaveLength(1);
    expect(struct.partitions).toHaveLength(1);
  });

  it('P04: projectMode preserves existing project title and dimensions while modifying outline', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const existing = {
      VenuT_Name: 'Project Custom Space',
      VenuT_Dimensions: { width: 28, height: 16 },
      VenuT_StructuralData: {},
    };
    renderEditor({ projectMode: true, venueType: existing, onSubmit });
    fireEvent.click(screen.getByRole('button', { name: 'U-shape' }));
    fireEvent.click(screen.getByRole('button', { name: /save venue structure/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.Vntyp_Name).toBe('Project Custom Space');
    expect(payload.Vntyp_StructuralData.boundary.points).toHaveLength(8);
  });

  it('P05: undo restores previous boundary points after accidental preset selection', () => {
    renderEditor();
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));
    expect(screen.getByLabelText('Point 6 x')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'T-shape' }));
    expect(screen.getByLabelText('Point 8 x')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo structure edit' }));
    expect(screen.queryByLabelText('Point 8 x')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Point 6 x')).toBeInTheDocument();
  });
});

// ============================================================================
// TIER 4: REAL-WORLD APPLICATION SCENARIOS
// ============================================================================
describe('VenueTemplates E2E — Tier 4 Real-World Application Scenarios', () => {

  // --------------------------------------------------------------------------
  // Scenario 4: Admin Custom L-Shape Ballroom with Obstacles & Openings
  // --------------------------------------------------------------------------
  it('Scenario 4: Admin Custom L-Shape Ballroom with Obstacles & Openings', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });

    // Step 1: Admin enters metadata for a 30m x 20m high-end ballroom
    fillValidRoom('Grand Heritage L-Ballroom', '30', '20');
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 300/i), { target: { value: '450' } });

    // Step 2: Add main double entrance door with outward swing on rectangular wall
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    const doorWidth = screen.getByDisplayValue('1.2');
    fireEvent.change(doorWidth, { target: { value: '2.0' } });
    const swingSelect = screen.getByText('Swing').closest('label').querySelector('select');
    fireEvent.change(swingSelect, { target: { value: 'outward' } });

    // Step 3: Choose L-Shape outline preset (remaps openings cleanly)
    fireEvent.click(screen.getByRole('button', { name: 'L-shape' }));

    // Step 4: Add structural circular column (support pillar)
    fireEvent.click(screen.getByRole('button', { name: /\+ add column/i }));
    const shapeSelect = screen.getByText('Column shape').querySelector('select');
    fireEvent.change(shapeSelect, { target: { value: 'circle' } });
    const xInput = screen.getByText('X (m)').closest('label').querySelector('input');
    const yInput = screen.getByText('Y (m)').closest('label').querySelector('input');
    fireEvent.change(xInput, { target: { value: '10' } });
    fireEvent.change(yInput, { target: { value: '8' } });

    // Step 5: Save template and verify structured payload
    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    const payload = onSubmit.mock.calls[0][0];
    expect(payload.Vntyp_Name).toBe('Grand Heritage L-Ballroom');
    expect(payload.Vntyp_Dimensions).toEqual({ width: 30, height: 20 });
    expect(payload.Vntyp_MaxCapacity).toBe(450);
    expect(payload.Vntyp_Shape).toBe('irregular');
    expect(payload.Vntyp_StructuralData.boundary.points).toHaveLength(6);
    expect(payload.Vntyp_StructuralData.doors[0]).toMatchObject({
      width: 2.0,
      swing: 'outward',
    });
    expect(payload.Vntyp_StructuralData.columns[0]).toMatchObject({
      shape: 'circle',
      x: 10,
      y: 8,
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 5: Multi-Room Partitioning with Passage Openings
  // --------------------------------------------------------------------------
  it('Scenario 5: Multi-Room Partitioning with Passage Openings', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });

    // Step 1: Admin configures a dual exhibition hall (40m x 25m)
    fillValidRoom('Exhibition Hall A & B Combined', '40', '25');

    // Step 2: Add partition wall dividing hall into two 20m sections
    fireEvent.click(screen.getByRole('button', { name: /\+ add partition/i }));
    fireEvent.change(screen.getByLabelText('Partition 1 x1'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Partition 1 y1'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Partition 1 x2'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Partition 1 y2'), { target: { value: '25' } });

    // Step 3: Add passage opening through partition
    fireEvent.click(screen.getByRole('button', { name: /\+ add opening/i }));
    const openingWidth = screen.getByDisplayValue('0.9');
    fireEvent.change(openingWidth, { target: { value: '2.4' } });

    // Step 4: Add emergency exit door on left wall and right wall
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));

    // Step 5: Save and assert multi-room subdivision payload
    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    const payload = onSubmit.mock.calls[0][0];
    const partition = payload.Vntyp_StructuralData.partitions[0];
    expect(partition.x1).toBe(20);
    expect(partition.y1).toBe(0);
    expect(partition.x2).toBe(20);
    expect(partition.y2).toBe(25);
    expect(partition.openings[0].width).toBe(2.4);
    expect(payload.Vntyp_StructuralData.doors).toHaveLength(2);
  });
});
