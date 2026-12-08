import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CaptureScale from './CaptureScale';
import { captureApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', () => ({
  captureApi: {
    detectReference: vi.fn(),
    estimateReference: vi.fn(),
    setCalibration: vi.fn(),
  },
}));

const references = [{ key: 'door', label: 'Door leaf', length_m: 2.03 }];

const baseProps = {
  projectId: '7',
  capture: { photos: {}, captured_corners: [], calibration: null },
  active: 'Front-Left',
  references,
  onConfirmed: vi.fn(),
  onGenerate: vi.fn(),
  onBackToPhotos: vi.fn(),
};

const doorCandidate = {
  corner: 'Front-Right', key: 'door', label: 'Door leaf', suggested_length_m: 2.03,
  pixels: 800, image_width: 1600, image_height: 1200,
  polygon: [[700, 200], [1000, 200], [1000, 1000], [700, 1000]],
  estimated: false, oblique: false,
};

describe('CaptureScale', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('falls back to the estimate when detection finds nothing', async () => {
    captureApi.detectReference.mockResolvedValue({ candidates: [] });
    captureApi.estimateReference.mockResolvedValue({
      candidates: [{ ...doorCandidate, key: 'custom', label: 'Court line',
                     suggested_length_m: 4.9, estimated: true }],
    });
    render(<CaptureScale {...baseProps} />);

    expect((await screen.findAllByText(/court line/i)).length).toBeGreaterThan(0);
    expect(screen.getByText(/use this scale/i)).toBeInTheDocument();
  });

  it('falls back to the manual tap when the AI is unavailable', async () => {
    captureApi.detectReference.mockRejectedValue(new Error('no key'));
    captureApi.estimateReference.mockRejectedValue(new Error('no key'));
    render(<CaptureScale {...baseProps} />);

    expect(await screen.findByText(/isn't available right now/i)).toBeInTheDocument();
    expect(screen.getByText(/or measure it yourself/i)).toBeInTheDocument();
  });

  it('confirms the detected reference with its corner', async () => {
    captureApi.detectReference.mockResolvedValue({ candidates: [doorCandidate] });
    captureApi.setCalibration.mockResolvedValue({ calibration: { corner: 'Front-Right' } });
    const onConfirmed = vi.fn();
    render(<CaptureScale {...baseProps} onConfirmed={onConfirmed} />);

    fireEvent.click(await screen.findByText(/use this scale/i));
    await waitFor(() => expect(captureApi.setCalibration).toHaveBeenCalledWith('7',
      expect.objectContaining({ corner: 'Front-Right', length_m: 2.03, pixels: 800 })));
    expect(onConfirmed).toHaveBeenCalled();
  });

  it('shows the saved scale with a step-3 continue action when nothing is derived yet', () => {
    render(<CaptureScale {...baseProps} onContinueToWalls={vi.fn()} capture={{
      photos: {}, captured_corners: [], calibration: {
        label: 'Door leaf — found in Front-Right', length_m: 2.03, pixels: 800,
        estimated: false, corner: 'Front-Right',
        scale: { metres_per_pixel: 0.0025 },
      },
    }} />);

    expect(screen.getByText(/scale set/i)).toBeInTheDocument();
    expect(screen.getByText(/continue to wall traces/i)).toBeInTheDocument();
  });

  it('switching the active photo discards taps drawn on the previous one', async () => {
    captureApi.detectReference.mockResolvedValue({ candidates: [] });
    captureApi.estimateReference.mockResolvedValue({ candidates: [] });
    const props = {
      ...baseProps,
      capture: {
        photos: { 'Front-Left': { url: null }, 'Front-Right': { url: null } },
        captured_corners: ['Front-Left', 'Front-Right'],
        calibration: null,
      },
    };
    const { container, rerender } = render(<CaptureScale {...props} active="Front-Left" />);

    await screen.findByText(/nothing here had a size we could confirm/i);
    const img = container.querySelector('img');
    fireEvent.click(img);
    fireEvent.click(img);
    expect(screen.getByText('Click again to re-measure.')).toBeInTheDocument();

    rerender(<CaptureScale {...props} active="Front-Right" />);
    expect(screen.getByText('Click one end of the object.')).toBeInTheDocument();
  });

  it('switches in-place between AI detected and manual measurement modes', async () => {
    captureApi.detectReference.mockResolvedValue({ candidates: [doorCandidate] });
    render(<CaptureScale {...baseProps} capture={{
      photos: { 'Front-Left': { url: null }, 'Front-Right': { url: null } },
      captured_corners: ['Front-Left', 'Front-Right'],
      calibration: null,
    }} />);

    expect(await screen.findByText(/use this scale/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /or measure it yourself/i }));
    expect(screen.getByRole('button', { name: /save scale/i })).toBeInTheDocument();
    expect(screen.getByText('Click one end of the object.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /ai detected \(1\)/i }));
    expect(screen.getByRole('button', { name: /use this scale/i })).toBeInTheDocument();
  });
});
