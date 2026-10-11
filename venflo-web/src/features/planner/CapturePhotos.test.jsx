import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CapturePhotos from './CapturePhotos';

const capture = (overrides = {}) => ({
  photos: {}, captured_corners: [], ...overrides,
});

const baseProps = {
  active: 'Front-Left', busy: '', onPick: vi.fn(), onUpload: vi.fn(),
  onContinue: vi.fn(), editorHref: '/planner/projects/1/editor',
};

describe('CapturePhotos', () => {
  it('guides the next corner in shooting order', () => {
    render(<CapturePhotos {...baseProps} capture={capture({
      photos: { 'Front-Left': { url: null } }, captured_corners: ['Front-Left'],
    })} active="Front-Right" />, { wrapper: MemoryRouter });

    expect(screen.getByText(/corner 2 of 4/i)).toBeInTheDocument();
    expect(screen.getAllByText(/front-right/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/stand at/i)).toBeInTheDocument();
  });

  it('shows a photo quality warning on the guided card', () => {
    render(<CapturePhotos {...baseProps} capture={capture({
      photos: { 'Front-Left': { url: null, quality: { warnings: ['Blurred — hold steady.'] } } },
      captured_corners: ['Front-Left'],
    })} />, { wrapper: MemoryRouter });

    expect(screen.getByText(/blurred — hold steady/i)).toBeInTheDocument();
  });

  it('offers the scale confirmation once all four are captured', () => {
    const photos = Object.fromEntries(
      ['Front-Left', 'Front-Right', 'Back-Right', 'Back-Left'].map((k) => [k, { url: null }]));
    render(<CapturePhotos {...baseProps} capture={capture({
      photos, captured_corners: Object.keys(photos),
    })} />, { wrapper: MemoryRouter });

    expect(screen.getByText(/all four corners captured/i)).toBeInTheDocument();
    expect(screen.getByText(/continue to the scale/i)).toBeInTheDocument();
  });
});
