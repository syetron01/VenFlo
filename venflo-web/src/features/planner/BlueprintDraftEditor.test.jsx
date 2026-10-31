import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BlueprintDraftEditor from './BlueprintDraftEditor';
import { blueprintApi, canvasApi } from '../../api/endpoints';
import useVenueStructure from '../canvas/useVenueStructure';

vi.mock('../../api/endpoints', () => ({
  blueprintApi: { save: vi.fn() },
  canvasApi: { previewStructure: vi.fn() },
}));
vi.mock('../canvas/useVenueStructure', () => ({ default: vi.fn() }));

const geometry = { width: 20, height: 10, floorplan: {
  nodes: [], walls: [], openings: [], spaces: [], features: [], groups: [], dimensions: [],
} };
const sourceDraft = { revision: 4, image_url: '/capture/media/prepared.png', geometry,
  quality: { evidence: { plan_bounds: [100, 200, 900, 800] } } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  useVenueStructure.mockImplementation(({ geometry: value }) => ({
    draft: value, pending: false, scene: null, panel: <div>Drawing tools</div>,
  }));
  canvasApi.previewStructure.mockImplementation(async (id, draft) => draft);
  blueprintApi.save.mockResolvedValue({ ...sourceDraft, revision: 5 });
});

it('validates and saves corrections to the draft with the prepared source alignment', async () => {
  const onSaved = vi.fn();
  render(<BlueprintDraftEditor projectId="7" sourceDraft={sourceDraft} onSaved={onSaved} onCancel={vi.fn()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Save corrected draft' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(canvasApi.previewStructure).toHaveBeenCalledWith('7', expect.objectContaining({ floorplan: expect.any(Object) }));
  const reference = canvasApi.previewStructure.mock.calls[0][1].floorplan.reference;
  expect(reference.url).toBe('/capture/media/prepared.png');
  expect(reference.x).toBeCloseTo(-2.5);
  expect(reference.y).toBeCloseTo(-10 / 3);
  expect(reference.width).toBeCloseTo(25);
  expect(reference.height).toBeCloseTo(50 / 3);
  expect(blueprintApi.save).toHaveBeenCalledWith('7', {
    revision: 4, geometry: expect.objectContaining({ floorplan: expect.any(Object) }),
  });
});

it('keeps the draft open when geometry validation fails', async () => {
  canvasApi.previewStructure.mockRejectedValue(new Error('Walls do not form a room'));
  const onSaved = vi.fn();
  render(<BlueprintDraftEditor projectId="7" sourceDraft={sourceDraft} onSaved={onSaved} onCancel={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Save corrected draft' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Walls do not form a room');
  expect(onSaved).not.toHaveBeenCalled();
});
