import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminVenueTemplateCanvasEditor from './AdminVenueTemplateCanvasEditor';
import { canvasApi } from '../../api/endpoints';

const hook = vi.hoisted(() => ({
  draft: { width: 24, height: 18, floorplan: { nodes: [], walls: [], openings: [], spaces: [], features: [], groups: [], dimensions: [] } },
  dirty: false,
  pending: false,
  error: '',
  scene: null,
  panel: null,
  selection: null,
  drawing: false,
  compiled: { boundary: { points: [[0, 0], [24, 0], [24, 18], [0, 18]] } },
  undo: vi.fn(), redo: vi.fn(), click: vi.fn(), pointerMove: vi.fn(), placeRoom: vi.fn(), focusErrorNode: vi.fn(),
  canUndo: false, canRedo: false,
}));

vi.mock('../../api/endpoints', () => ({ canvasApi: { previewVenueStructure: vi.fn() } }));
vi.mock('../canvas/useVenueStructure', () => ({ default: vi.fn(() => hook) }));
vi.mock('../canvas/useCanvasViewport', () => ({
  default: vi.fn(() => ({ view: { zoom: 100, x: 0, y: 0 }, viewRef: { current: { zoom: 100, x: 0, y: 0 } },
    setView: vi.fn(), zoomAt: vi.fn(), spacePressed: false, isPanning: false, onPointerDownCapture: vi.fn() })),
  fitViewport: vi.fn(() => ({ zoom: 100, x: 0, y: 0 })),
  isTypingTarget: vi.fn(() => false),
}));
vi.mock('react-konva', () => ({ Stage: ({ children }) => <div>{children}</div>, Layer: ({ children }) => <div>{children}</div> }));

beforeEach(() => {
  vi.clearAllMocks();
  hook.dirty = false;
  hook.pending = false;
  canvasApi.previewVenueStructure.mockResolvedValue({
    width: 24, height: 18, floorplan: hook.draft.floorplan,
    boundary: { points: [[0, 0], [24, 0], [24, 18], [0, 18]] },
  });
});

describe('Admin venue template canvas workspace', () => {
  it('saves a new template from validated Format 3 geometry', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<AdminVenueTemplateCanvasEditor onCancel={vi.fn()} onSubmit={onSubmit} />);
    expect(screen.getByRole('dialog', { name: 'Create venue type' })).toHaveClass('fixed');
    expect(screen.getByLabelText('Venue structure inspector')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('e.g. Convention Hall'), { target: { value: 'Expo Hall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      Vntyp_Name: 'Expo Hall', Vntyp_Dimensions: { width: 24, height: 18 },
      Vntyp_Shape: 'rectangular',
      Vntyp_StructuralData: { format: 3, floorplan: hook.draft.floorplan },
    })));
    expect(canvasApi.previewVenueStructure).toHaveBeenCalledWith(hook.draft);
  });

  it('opens an existing template for editing and preserves its metadata', async () => {
    hook.dirty = true;
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const venueType = { VenuT_ID: 42, VenuT_Name: 'Old Hall', VenuT_MaxCapacity: 300, VenuT_Dimensions: { width: 24, height: 18 } };
    render(<AdminVenueTemplateCanvasEditor venueType={venueType} onCancel={vi.fn()} onSubmit={onSubmit} />);
    expect(screen.getByRole('dialog', { name: 'Edit venue type' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Old Hall')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ Vntyp_Name: 'Old Hall', Vntyp_MaxCapacity: null })));
  });

  it('asks before discarding a changed draft and retains it on failed save', async () => {
    const onCancel = vi.fn();
    const onSubmit = vi.fn().mockRejectedValue(new Error('Invalid venue boundary'));
    render(<AdminVenueTemplateCanvasEditor onCancel={onCancel} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByPlaceholderText('e.g. Convention Hall'), { target: { value: 'Draft Hall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid venue boundary');
    expect(screen.getByDisplayValue('Draft Hall')).toBeInTheDocument();
  });

  it('places a dragged room in venue coordinates', () => {
    render(<AdminVenueTemplateCanvasEditor onCancel={vi.fn()} onSubmit={vi.fn()} />);
    const canvas = screen.getByLabelText('Venue template canvas');
    const dataTransfer = { types: ['application/venflo-room'], getData: () => 'l' };
    const event = new MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 100, clientY: 75 });
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
    fireEvent(canvas, event);
    expect(hook.placeRoom).toHaveBeenCalledWith('l', [4, 3]);
  });

  it('focuses a structural node named by server validation', async () => {
    canvasApi.previewVenueStructure.mockRejectedValue(Object.assign(new Error('Opening overlaps corner'), { data: { error_node_id: 'opening-7' } }));
    render(<AdminVenueTemplateCanvasEditor onCancel={vi.fn()} onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('e.g. Convention Hall'), { target: { value: 'Draft Hall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Opening overlaps corner');
    expect(hook.focusErrorNode).toHaveBeenCalledWith('opening-7');
  });
});
