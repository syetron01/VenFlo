import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CaptureResult from './CaptureResult';

vi.mock('./captureUi', async (importOriginal) => ({
  ...(await importOriginal()),
  useMediaUrl: (url) => url ? 'blob:wall-photo' : null,
}));

const baseProps = {
  capture: { photos: {}, traced_walls: {} },
  result: null,
  error: null,
  busy: '',
  active: 'Front-Left',
  onPick: vi.fn(),
  onGenerate: vi.fn(),
  onApply: vi.fn(),
  onTrace: vi.fn(),
  onClearTrace: vi.fn(),
  onReshoot: vi.fn(),
  onStartOver: vi.fn(),
};

describe('CaptureResult', () => {
  it('shows the measured room snapshot', () => {
    render(<CaptureResult {...baseProps} result={{
      width: 20, height: 12, confidence: 'high',
      reasoning: 'Median of two facing readings per dimension.',
      rectangular: true, warnings: [], measurements: [],
    }} />);

    expect(screen.getByText(/20 × 12 m/)).toBeInTheDocument();
    expect(screen.getByText(/240\.0 m²/)).toBeInTheDocument();
    expect(screen.getByText(/proceed to layout editor/i)).toBeInTheDocument();
  });

  it('auto-opens the outline tools when generation flags walls', () => {
    render(<CaptureResult {...baseProps} error={{
      kind: 'generate', message: 'The AI is unreachable. You can outline the walls yourself instead.',
      traceRequired: ['Front-Left', 'Back-Right'],
    }} />);

    expect(screen.getByText(/outline any wall by hand/i)).toBeInTheDocument();
    expect(screen.getByText(/back wall, front wall/i)).toBeInTheDocument();
  });

  it('offers a reshoot when corners are unusable', () => {
    render(<CaptureResult {...baseProps} error={{
      kind: 'generate', message: 'Reshoot these corners before generating: Front-Left.',
      unusable: ['Front-Left'],
    }} />);

    expect(screen.getByRole('button', { name: /^retake back wall$/i })).toBeInTheDocument();
  });

  it('keeps the manual outline reachable when a dimension is missing', () => {
    render(<CaptureResult {...baseProps} active="Back-Right"
      capture={{ photos: { 'Back-Right': { url: null } }, traced_walls: {} }}
      error={{
        kind: 'generate',
        message: "Could not measure the room's width from these photographs.",
        traceRequired: [], unusable: [],
        estimate: { missing: ['width'] },
      }} />);

    expect(screen.getByRole('button', { name: 'Measure again' })).toBeInTheDocument();
    const info = screen.getByRole('button', { name: 'About Refine the outline by hand' });
    fireEvent.click(info);
    expect(info).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Open the wall editor and mark the four corners of the selected wall.')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Trace the front wall' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Refine the outline by hand' }));
    expect(screen.getByText(/outline any wall by hand/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Trace the front wall' })).toHaveFocus();
  });

  it('shows the latest completed analysis milestone', () => {
    render(<CaptureResult {...baseProps} busy="generate"
      progress={{ percent: 47, message: 'Identifying walls and doorways' }} />);
    expect(screen.getByRole('progressbar', { name: /analyzing wall photos/i })).toHaveAttribute('aria-valuenow', '47');
    expect(screen.getByText('47%')).toBeVisible();
  });

  it('adds an on-wall reference to a saved outline and measures with Next', async () => {
    const polygon = [[200, 0], [200, 1000], [800, 1000], [800, 0]];
    const onTrace = vi.fn().mockResolvedValue(true);
    const onGenerate = vi.fn().mockResolvedValue(true);
    const { container } = render(<CaptureResult {...baseProps} active="Front-Right"
      onTrace={onTrace} onGenerate={onGenerate}
      capture={{
        photos: { 'Front-Right': { url: '/capture/media/test.jpg' } },
        traced_walls: Object.fromEntries(
          ['Back-Right', 'Back-Left', 'Front-Left', 'Front-Right'].map((key) => [key, { polygon }])),
      }} />);

    fireEvent.click(screen.getByRole('checkbox', { name: /both ends of this wall/i }));
    fireEvent.click(screen.getByRole('button', { name: /add a known measurement/i }));
    fireEvent.change(screen.getByRole('spinbutton', { name: /reference length/i }), { target: { value: '2' } });
    const next = screen.getByRole('button', { name: 'Next' });
    expect(next).toBeDisabled();
    const photo = container.querySelector('img');
    vi.spyOn(photo.parentElement, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 100, height: 100,
    });
    fireEvent.click(photo, { clientX: 30, clientY: 60 });
    fireEvent.click(photo, { clientX: 40, clientY: 60 });
    fireEvent.click(next);

    expect(onTrace).toHaveBeenCalledWith('Front-Right', polygon, {
      full_wall: true, reference: { axis: 'width', length_m: 2, points: [[600, 300], [600, 400]] },
    });
    await waitFor(() => expect(onGenerate).toHaveBeenCalledOnce());
  });

  it('keeps the detected center and side walls visible when measurement fails', async () => {
    const points = [[0.1, 0.2], [0.8, 0.2], [0.8, 0.6]];
    render(<CaptureResult {...baseProps}
      capture={{ photos: { 'Front-Left': { url: '/capture/media/test.jpg' } } }}
      error={{
        kind: 'generate', message: 'Could not measure the room depth.',
        wallOutlines: { 'Front-Left': [
          { label: 'back', position: 'center', source: 'polygon', points },
          { label: 'left', position: 'side', source: 'polygon', points },
          { label: 'right', position: 'side', source: 'polygon', points },
        ] },
      }} />);

    const detections = screen.getByRole('region', { name: 'Wall detections' });
    const outlines = await within(detections).findByRole('img', { name: /back wall \(blue\)/i });
    expect([...outlines.querySelectorAll('polygon')].map((polygon) => polygon.getAttribute('fill')))
      .toEqual(['#38A5FF', '#41E391', '#41E391']);
    fireEvent.click(within(detections).getByRole('checkbox', { name: 'Show outlines' }));
    expect(outlines).not.toBeInTheDocument();
    expect(within(detections).getByRole('img', { name: 'Back wall photo' })).toBeVisible();
  });

  it('switching the trace corner discards pending wall points', async () => {
    const props = {
      ...baseProps,
      capture: {
        photos: { 'Front-Left': { url: null }, 'Front-Right': { url: null } },
        traced_walls: {},
      },
      error: {
        kind: 'generate',
        message: 'The AI is unreachable. You can outline the walls yourself instead.',
        traceRequired: ['Front-Left'],
      },
    };
    const { container, rerender } = render(<CaptureResult {...props} active="Front-Left" />);

    await screen.findByText(/outline any wall by hand/i);
    const img = container.querySelector('img');
    fireEvent.click(img);
    fireEvent.click(img);
    fireEvent.click(img);
    fireEvent.click(img);
    expect(screen.getByText('Ready to save with Next.')).toBeInTheDocument();

    rerender(<CaptureResult {...props} active="Front-Right" />);
    expect(screen.getByText(/click the wall.s corners/i)).toBeInTheDocument();
  });

  it('offers a 1-tap visible lower-bound chip when a dimension is clipped', async () => {
    const onGenerate = vi.fn().mockResolvedValue(true);
    render(<CaptureResult {...baseProps} onGenerate={onGenerate} error={{
      kind: 'generate',
      message: 'Could not measure the room depth.',
      traceRequired: [],
      unusable: [],
      estimate: {
        missing: ['depth'],
        lower_bounds: [{ dimension: 'depth', metres: 21.37, clipped: ['left', 'right'] }],
      },
    }} />);

    expect(screen.getByText('Need room depth')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /use ~21\.37 m/i }));
    expect(screen.getByLabelText(/room depth \(m\)/i)).toHaveValue(21.37);

    fireEvent.click(screen.getByRole('button', { name: /review floor plan/i }));
    expect(onGenerate).toHaveBeenCalledWith({ depth: 21.37 });
  });
});
