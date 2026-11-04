import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    generate: vi.fn(),
    apply: vi.fn(),
    traceWall: vi.fn(),
    reset: vi.fn(),
  },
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
    captureApi.listReferences.mockResolvedValue([]);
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
      corner: 'Front-Left', quality: {}, calibration_cleared: false, capture: allFour(),
    });
    captureApi.detectReference.mockResolvedValue({ candidates: [] });
    captureApi.estimateReference.mockResolvedValue({ candidates: [] });

    const { container } = renderFlow();
    await screen.findByText(/corner 1 of 4/i);
    expect(screen.getByRole('button', { name: /continue to the scale/i })).toBeDisabled();

    firePhoto(container);

    await screen.findByText(/all four corners captured/i);
    expect(captureApi.detectReference).not.toHaveBeenCalled();
    const next = screen.getByRole('button', { name: /continue to the scale/i });
    await waitFor(() => expect(next).toBeEnabled());
    fireEvent.click(next);

    expect(await screen.findByText('Confirm the scale')).toBeInTheDocument();
    expect(captureApi.uploadPhoto).toHaveBeenCalledWith('7', 'Front-Left', expect.any(File));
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
      corner: 'Front-Left', quality: {}, calibration_cleared: true, capture: allFour(),
    });
    captureApi.detectReference.mockResolvedValue({ candidates: [] });
    captureApi.estimateReference.mockResolvedValue({ candidates: [] });

    const { container } = renderFlow();
    await screen.findByText('Scale set');
    expect(captureApi.detectReference).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/← retake a photo/i));
    firePhoto(container);

    expect(await screen.findByText('Confirm the scale')).toBeInTheDocument();
    await waitFor(() => expect(captureApi.detectReference).toHaveBeenCalledWith('7'));
    await screen.findByText(/nothing here had a size we could confirm/i);
    expect(screen.queryByText(/scale set/i)).not.toBeInTheDocument();
  });

  it('auto-generates once the planner confirms the scale', async () => {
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
    captureApi.generate.mockResolvedValue({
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
    });

    renderFlow();

    fireEvent.click(await screen.findByRole('button', { name: /use this scale/i }));

    await waitFor(() => expect(captureApi.setCalibration).toHaveBeenCalledWith('7',
      expect.objectContaining({ corner: 'Front-Right', pixels: 800, image_width: 1600 })));
    expect(captureApi.generate).toHaveBeenCalledWith('7');
    expect(await screen.findByText(/20 × 15 m/)).toBeInTheDocument();
  });
});
