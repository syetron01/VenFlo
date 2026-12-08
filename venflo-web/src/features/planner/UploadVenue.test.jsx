import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { captureApi } from '../../api/endpoints';
import UploadVenue from './UploadVenue';

vi.mock('../../api/endpoints', () => ({
  captureApi: {
    get: vi.fn(),
    listReferences: vi.fn(),
    uploadPhoto: vi.fn(),
    detectReference: vi.fn(),
    estimateReference: vi.fn(),
    setCalibration: vi.fn(),
    detectWalls: vi.fn(),
    saveWalls: vi.fn(),
    generate: vi.fn(),
    apply: vi.fn(),
    traceWall: vi.fn(),
    reset: vi.fn(),
  },
}));

vi.mock('../../store/projectSlice', () => ({
  fetchProjects: () => ({ type: 'projects/fetch' }),
}));

const ALL_CORNERS = ['Front-Left', 'Front-Right', 'Back-Right', 'Back-Left'];

const photosFor = (corners) => Object.fromEntries(
  corners.map((c) => [c, { url: null, quality: {}, uploaded_at: null }]));

const mkCapture = (overrides = {}) => ({
  capture_id: 1,
  status: 'Pending Review',
  stage: 'photos',
  corner_order: ALL_CORNERS,
  corner_targets: {},
  calibration: null,
  photos: {},
  captured_corners: [],
  missing_corners: ALL_CORNERS,
  traced_walls: {},
  derived: null,
  diagnostics: null,
  ...overrides,
});

const allFour = () => mkCapture({
  stage: 'calibration',
  photos: photosFor(ALL_CORNERS),
  captured_corners: ALL_CORNERS,
  missing_corners: [],
});

const calibration = {
  label: 'Door leaf — found in Front-Right',
  length_m: 2.03,
  pixels: 800,
  image_width: 1600,
  estimated: false,
  corner: 'Front-Right',
  scale: { metres_per_pixel: 0.00254 },
};

function renderFlow() {
  const store = configureStore({
    reducer: {
      auth: () => ({ currentUser: { User_Tier: 'premium' } }),
      projects: () => ({ projects: [], placements: {} }),
    },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/planner/projects/7/upload']}>
        <Routes>
          <Route path="/planner/projects/:id/upload" element={<UploadVenue />} />
          <Route path="/planner/projects/:id/editor" element={<p>Layout editor route</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

const firePhoto = (container) => fireEvent.change(
  container.querySelector('input[type="file"]'),
  { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });

describe('UploadVenue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = () => 'blob:test-photo';
      static revokeObjectURL = () => {};
    });
    captureApi.listReferences.mockResolvedValue([]);
    const defaultPolygon = [[200, 200], [200, 800], [700, 800], [700, 200]];
    captureApi.detectWalls.mockResolvedValue({
      walls: Object.fromEntries(ALL_CORNERS.map((key) => [key, { polygon: defaultPolygon, source: 'gemini' }])),
      warnings: [],
    });
    captureApi.saveWalls.mockResolvedValue(mkCapture({
      stage: 'generate',
      photos: photosFor(ALL_CORNERS),
      captured_corners: ALL_CORNERS,
      missing_corners: [],
      calibration,
      traced_walls: Object.fromEntries(ALL_CORNERS.map((key) => [key, { polygon: defaultPolygon }])),
    }));
    captureApi.apply.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lands on wall traces for stage "generate" and measures into the Snapshot editor handoff', async () => {
    const polygon = [[200, 200], [200, 800], [700, 800], [700, 200]];
    const draft = {
      ...allFour(), calibration, stage: 'generate',
      traced_walls: { 'Back-Right': { polygon }, 'Back-Left': { polygon } },
    };
    const completed = {
      ...draft,
      traced_walls: Object.fromEntries(ALL_CORNERS.map((key) => [key, { polygon, confirmed: true }])),
    };
    captureApi.get.mockResolvedValueOnce(draft);
    captureApi.saveWalls.mockResolvedValueOnce(completed);
    captureApi.generate.mockResolvedValueOnce({
      width: 20, height: 15, rectangular: true, confidence: 'medium',
      capture: {
        ...completed,
        stage: 'review',
        derived: { width: 20, height: 15, confidence: 'Medium', polygon: [[0, 0], [20, 0], [20, 15], [0, 15]] },
      },
    });

    renderFlow();
    const confirmBtn = await screen.findByRole('button', { name: /confirm & measure venue/i });
    expect(screen.getByRole('button', { name: /snapshot/i })).toBeDisabled();
    await waitFor(() => expect(confirmBtn).toBeEnabled());

    fireEvent.click(confirmBtn);
    await waitFor(() => expect(captureApi.saveWalls).toHaveBeenCalledOnce());
    expect(captureApi.generate).toHaveBeenCalledOnce();

    const proceedBtn = await screen.findByRole('button', { name: /proceed to layout editor/i });
    expect(proceedBtn).toBeVisible();
    expect(screen.getByText(/20 × 15 m/)).toBeVisible();
    expect(screen.getByText(/300\.0 m²/)).toBeVisible();

    fireEvent.click(proceedBtn);
    await waitFor(() => expect(captureApi.apply).toHaveBeenCalledWith('7'));
    expect(await screen.findByText('Layout editor route')).toBeVisible();
  });

  it('accepts a measured depth after wall confirmation finds the saved wall photos are cropped', async () => {
    const polygon = [[200, 200], [200, 800], [700, 800], [700, 200]];
    const draft = {
      ...allFour(), calibration, stage: 'generate',
      traced_walls: Object.fromEntries(ALL_CORNERS.map((key) => [key, { polygon }])),
    };
    captureApi.get.mockResolvedValueOnce(draft);
    captureApi.generate
      .mockRejectedValueOnce(Object.assign(new Error('Could not measure the room depth.'), {
        data: { detail: { estimate: { missing: ['depth'] } } },
      }))
      .mockResolvedValueOnce({
        width: 20, height: 19.5, rectangular: true, confidence: 'medium',
        capture: {
          ...draft,
          stage: 'review',
          derived: { width: 20, height: 19.5, confidence: 'Medium', polygon: [[0, 0], [20, 0], [20, 19.5], [0, 19.5]] },
        },
      });
    renderFlow();

    const confirmBtn = await screen.findByRole('button', { name: /confirm & measure venue/i });
    await waitFor(() => expect(confirmBtn).toBeEnabled());
    fireEvent.click(confirmBtn);

    const depth = await screen.findByRole('spinbutton', { name: 'Room depth (m)' });
    expect(depth).toHaveValue(null);
    expect(screen.queryByRole('spinbutton', { name: 'Room width (m)' })).not.toBeInTheDocument();
    fireEvent.change(depth, { target: { value: '19.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review floor plan' }));

    expect(await screen.findByRole('button', { name: /proceed to layout editor/i })).toBeVisible();
    expect(screen.getByText('20 × 19.5 m')).toBeVisible();
    expect(captureApi.generate).toHaveBeenLastCalledWith('7', expect.any(Function), { depth: 19.5 });
  });

  it('lets the planner review the fourth photo and continue to the scale step', async () => {
    const threeCorners = ALL_CORNERS.slice(0, 3);
    captureApi.get.mockResolvedValue(mkCapture({
      stage: 'photos',
      photos: photosFor(threeCorners),
      captured_corners: threeCorners,
      missing_corners: ['Back-Left'],
    }));
    captureApi.uploadPhoto.mockResolvedValue({
      corner: 'Back-Left', quality: {}, calibration_cleared: false, capture: allFour(),
    });
    captureApi.detectReference.mockResolvedValue({ candidates: [] });
    captureApi.estimateReference.mockResolvedValue({ candidates: [] });

    const { container } = renderFlow();
    await screen.findByText('Photograph each wall');
    expect(screen.getByRole('button', { name: /right wall, add photo/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /continue to the scale/i })).toBeDisabled();

    firePhoto(container);

    await screen.findByText(/all four wall photos saved/i);
    expect(captureApi.detectReference).not.toHaveBeenCalled();
    const next = screen.getByRole('button', { name: /continue to the scale/i });
    await waitFor(() => expect(next).toBeEnabled());
    fireEvent.click(next);

    expect(await screen.findByText('Confirm the scale')).toBeInTheDocument();
    expect(captureApi.uploadPhoto).toHaveBeenCalledWith('7', 'Back-Left', expect.any(File));
    // Detection and estimation both came back empty — the manual path is open.
    await screen.findByText(/nothing here had a size we could confirm/i);
  });

  it('returns to the scale step and re-detects when the reference photo is retaken', async () => {
    captureApi.get.mockResolvedValue(mkCapture({
      stage: 'generate',
      photos: photosFor(ALL_CORNERS),
      captured_corners: ALL_CORNERS,
      missing_corners: [],
      calibration,
    }));
    captureApi.uploadPhoto.mockResolvedValue({
      corner: 'Front-Right', quality: {}, calibration_cleared: true, capture: allFour(),
    });
    captureApi.detectReference.mockResolvedValue({ candidates: [] });
    captureApi.estimateReference.mockResolvedValue({ candidates: [] });

    const { container } = renderFlow();
    await waitFor(() => expect(captureApi.detectWalls).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /confirm scale/i }));
    await screen.findByText('Scale set');
    expect(captureApi.detectReference).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/← retake a photo/i));
    fireEvent.click(screen.getByRole('button', { name: /left wall, saved/i }));
    firePhoto(container);

    expect(await screen.findByText('Confirm the scale')).toBeInTheDocument();
    await waitFor(() => expect(captureApi.detectReference).toHaveBeenCalledWith('7', expect.any(Function)));
    await screen.findByText(/nothing here had a size we could confirm/i);
    expect(screen.queryByText(/scale set/i)).not.toBeInTheDocument();
  });

  it('moves from confirmed scale into wall traces before generating the snapshot', async () => {
    captureApi.get.mockResolvedValue(allFour());
    captureApi.detectReference.mockResolvedValue({
      candidates: [{
        key: 'door', label: 'Door leaf', corner: 'Front-Right',
        pixels: 800, image_width: 1600, image_height: 1200,
        suggested_length_m: 2.03, estimated: false,
        polygon: [[300, 200], [1300, 200], [1300, 1000], [300, 1000]],
      }],
    });
    captureApi.setCalibration.mockResolvedValue(mkCapture({
      stage: 'generate',
      photos: photosFor(ALL_CORNERS),
      captured_corners: ALL_CORNERS,
      missing_corners: [],
      calibration,
    }));
    let finishGeneration;
    captureApi.generate.mockImplementation(() => new Promise((resolve) => { finishGeneration = resolve; }));
    const generated = {
      width: 20, height: 15, confidence: 'high', rectangular: true,
      reasoning: 'Median of two facing readings.', warnings: [], measurements: [],
      capture: mkCapture({
        stage: 'review',
        photos: photosFor(ALL_CORNERS),
        captured_corners: ALL_CORNERS,
        missing_corners: [],
        calibration,
        derived: { width: 20, height: 15, confidence: 'High', polygon: [[0, 0], [20, 0], [20, 15], [0, 15]] },
      }),
    };

    renderFlow();

    fireEvent.click(await screen.findByRole('button', { name: /use this scale/i }));

    await waitFor(() => expect(captureApi.setCalibration).toHaveBeenCalledWith('7',
      expect.objectContaining({ corner: 'Front-Right', pixels: 800, image_width: 1600 })));
    expect(captureApi.generate).not.toHaveBeenCalled();

    const confirmWalls = await screen.findByRole('button', { name: /confirm & measure venue/i });
    await waitFor(() => expect(confirmWalls).toBeEnabled());
    fireEvent.click(confirmWalls);

    await waitFor(() => expect(captureApi.generate).toHaveBeenCalledWith('7', expect.any(Function), undefined));
    expect(screen.getByRole('progressbar', { name: /measuring the room/i })).toBeVisible();
    expect(screen.getByRole('button', { name: /wall photos/i })).toBeDisabled();
    finishGeneration(generated);
    expect(await screen.findByText(/20 × 15 m/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /proceed to layout editor/i })).toBeVisible();
  });
});
