import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BlueprintReview from './BlueprintReview';
import { blueprintApi, captureApi } from '../../api/endpoints';
import { getCachedEditorTab } from '../canvas/editorCache';

const { dispatch } = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock('react-redux', () => ({ useDispatch: () => dispatch }));
vi.mock('../../api/endpoints', () => ({ blueprintApi: { apply: vi.fn(), save: vi.fn() }, captureApi: { get: vi.fn() } }));
vi.mock('../../store/projectSlice', () => ({ fetchProjects: () => ({ type: 'fetchProjects' }) }));
vi.mock('../canvas/LayoutPreview', () => ({ default: ({ venue }) => <div>Draft preview: {venue.width} m</div> }));
vi.mock('./captureUi', () => ({ CaptureImg: () => <img alt="Uploaded blueprint" /> }));
vi.mock('./BlueprintDraftEditor', () => ({
  default: ({ onSaved, sourceDraft }) => (
    <button type="button" onClick={() => onSaved({ ...sourceDraft, revision: sourceDraft.revision + 1 })}>
      Save corrected draft
    </button>
  ),
}));

const geometry = {
  width: 16,
  height: 12,
  boundary: { kind: 'polygon', points: [[0, 0], [16, 0], [16, 12], [0, 12]] },
  doors: [],
  columns: [],
  partitions: [],
  floorplan: {
    nodes: [{ id: 'n1', x: 0, y: 0 }, { id: 'n2', x: 16, y: 0 }, { id: 'n3', x: 16, y: 12 }, { id: 'n4', x: 0, y: 12 }],
    walls: [
      { id: 'w1', start: 'n1', end: 'n2', kind: 'fixed' },
      { id: 'w2', start: 'n2', end: 'n3', kind: 'fixed' },
      { id: 'w3', start: 'n3', end: 'n4', kind: 'fixed' },
      { id: 'w4', start: 'n4', end: 'n1', kind: 'movable' },
    ],
    openings: [
      { id: 'o1', wall_id: 'w1', position: 4, width: 1.8, kind: 'door', type: 'entrance', style: 'double' },
      { id: 'o2', wall_id: 'w2', position: 6, width: 2.0, kind: 'window', type: 'standard' },
      { id: 'o3', wall_id: 'w3', position: 8, width: 2.4, kind: 'passage', type: 'standard' },
    ],
    features: [
      { id: 'f1', kind: 'column', name: 'Column 1', points: [[4, 4], [4.6, 4], [4.6, 4.6], [4, 4.6]] },
    ],
    spaces: [
      { id: 's1', name: 'Main Hall', seed: [8, 6], use: 'event', active: true },
    ],
    groups: [],
    dimensions: [],
  },
};

const detectedAssets = [
  { id: 'a1', kind: 'round_table', label: 'Round Table 1', x: 6, y: 6, width: 1.5, height: 1.5, rotation: 0 },
  { id: 'a2', kind: 'stage', label: 'Stage', x: 13, y: 6, width: 3.0, height: 5.0, rotation: 0 },
];

function mount() {
  return render(
    <MemoryRouter initialEntries={['/planner/projects/7/review?source=blueprint']}>
      <Routes>
        <Route path="/planner/projects/:id/review" element={<BlueprintReview projectId="7" />} />
        <Route path="/planner/projects/:id/editor" element={<div>Layout Editor opened</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  dispatch.mockReturnValue({ unwrap: () => Promise.resolve([]) });
  captureApi.get.mockResolvedValue({
    input_kind: 'blueprint',
    blueprint: {
      revision: 3,
      image_url: '/capture/media/draft.png',
      width: 1000,
      height: 800,
      geometry,
      detected_assets: detectedAssets,
      scale_basis: 'drawing_dimensions',
      issues: [],
    },
  });
});

it('shows traced points, detected assets, and approves in one click without a mandatory checkbox', async () => {
  blueprintApi.apply.mockResolvedValue({});
  mount();
  expect(await screen.findByText('Draft preview: 16 m')).toBeVisible();
  expect(screen.getByTestId('interactive-trace-overlay')).toBeInTheDocument();
  expect(screen.getByTestId('trace-point-n1')).toBeInTheDocument();
  expect(screen.getByTestId('trace-asset-a1')).toBeInTheDocument();
  expect(screen.getByText('3 fixed · 1 movable')).toBeVisible();
  expect(screen.getByText('1 windows · 1 passages')).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: /I compared the draft/ })).not.toBeInTheDocument();

  const approveBtn = screen.getByRole('button', { name: 'Approve & Open Editor' });
  expect(approveBtn).toBeEnabled();
  fireEvent.click(approveBtn);

  expect(await screen.findByText('Layout Editor opened')).toBeVisible();
  expect(blueprintApi.save).not.toHaveBeenCalled();
  expect(blueprintApi.apply).toHaveBeenCalledWith('7', 3, true, true, true);
  expect(getCachedEditorTab('7')).toEqual({ rightTab: 'venue', inspectorOpen: true, assetMode: 'browse' });
});

it('allows adjusting traced points and removing detected assets before auto-saving on approve', async () => {
  blueprintApi.save.mockResolvedValue({
    revision: 4,
    image_url: '/capture/media/draft.png',
    geometry,
    detected_assets: [detectedAssets[1]],
  });
  blueprintApi.apply.mockResolvedValue({});
  mount();
  await screen.findByText('Draft preview: 16 m');

  // Nudge corner point n1 via keyboard and remove Round Table 1
  fireEvent.keyDown(screen.getByTestId('trace-point-n1'), { key: 'ArrowRight' });
  fireEvent.click(screen.getByRole('button', { name: 'Remove Round Table 1' }));
  expect(screen.getByRole('button', { name: 'Reset adjustments' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Approve & Open Editor' }));
  expect(await screen.findByText('Layout Editor opened')).toBeVisible();

  await waitFor(() => expect(blueprintApi.save).toHaveBeenCalledOnce());
  const savedPayload = blueprintApi.save.mock.calls[0][1];
  expect(savedPayload.revision).toBe(3);
  expect(savedPayload.geometry.floorplan.nodes[0].x).toBe(0.2);
  expect(savedPayload.detected_assets).toHaveLength(1);
  expect(savedPayload.detected_assets[0].id).toBe('a2');
  expect(blueprintApi.apply).toHaveBeenCalledWith('7', 4, true, true, true);
});

it('stays at review when approval fails', async () => {
  blueprintApi.apply.mockRejectedValue(new Error('Draft changed; reload review'));
  mount();
  await screen.findByText('Draft preview: 16 m');
  fireEvent.click(screen.getByRole('button', { name: 'Approve & Open Editor' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Draft changed');
  expect(screen.queryByText('Layout Editor opened')).not.toBeInTheDocument();
});

it('does not offer approval when there is no generated geometry', async () => {
  captureApi.get.mockResolvedValue({ input_kind: 'blueprint', blueprint: { revision: 1, image_url: '/img.png' } });
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload and analyze a blueprint before reviewing it.');
  expect(screen.getByRole('button', { name: 'Approve & Open Editor' })).toBeDisabled();
});
