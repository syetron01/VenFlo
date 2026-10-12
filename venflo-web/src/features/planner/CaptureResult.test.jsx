import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CaptureResult from './CaptureResult';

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
  it('shows the measured room with its confidence', () => {
    render(<CaptureResult {...baseProps} result={{
      width: 20, height: 12, confidence: 'high',
      reasoning: 'Median of two facing readings per dimension.',
      rectangular: true, warnings: [], measurements: [],
    }} />);

    expect(screen.getByText(/20 × 12 m/)).toBeInTheDocument();
    expect(screen.getByText(/high confidence/i)).toBeInTheDocument();
    expect(screen.getByText(/use these dimensions/i)).toBeInTheDocument();
  });

  it('auto-opens the outline tools when generation flags walls', () => {
    render(<CaptureResult {...baseProps} error={{
      kind: 'generate', message: 'The AI is unreachable. You can outline the walls yourself instead.',
      traceRequired: ['Front-Left', 'Back-Right'],
    }} />);

    expect(screen.getByText(/outline any wall by hand/i)).toBeInTheDocument();
    expect(screen.getByText(/front-left, back-right/i)).toBeInTheDocument();
  });

  it('offers a reshoot when corners are unusable', () => {
    render(<CaptureResult {...baseProps} error={{
      kind: 'generate', message: 'Reshoot these corners before generating: Front-Left.',
      unusable: ['Front-Left'],
    }} />);

    expect(screen.getByText(/reshoot front-left/i)).toBeInTheDocument();
  });

  it('shows staged progress while generating', () => {
    render(<CaptureResult {...baseProps} busy="generate" />);
    expect(screen.getByText(/measuring the room/i)).toBeInTheDocument();
  });
});
