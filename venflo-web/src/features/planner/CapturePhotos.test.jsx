import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
  it.each([0, 1, 3])('keeps Continue visible with %i photos and explains what is missing', (count) => {
    const corners = ['Front-Left', 'Front-Right', 'Back-Right'].slice(0, count);
    const onContinue = vi.fn();
    render(<CapturePhotos {...baseProps} onContinue={onContinue} capture={capture({
      photos: Object.fromEntries(corners.map((key) => [key, { url: null }])),
      captured_corners: corners,
    })} />, { wrapper: MemoryRouter });

    const next = screen.getByRole('button', { name: /continue to the scale/i });
    expect(next).toBeVisible();
    expect(next).toBeDisabled();
    expect(next).toHaveAccessibleDescription(`Add all 4 wall photos to continue (${count}/4 saved).`);
    fireEvent.click(next);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('guides the selected wall with centered framing', () => {
    render(<CapturePhotos {...baseProps} capture={capture({
      photos: { 'Front-Left': { url: null } }, captured_corners: ['Front-Left'],
    })} active="Front-Right" />, { wrapper: MemoryRouter });

    expect(screen.getByRole('button', { name: /left wall/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/stand centered across from the wall/i)).toBeInTheDocument();
  });

  it('shows a photo quality warning on the guided card', () => {
    render(<CapturePhotos {...baseProps} capture={capture({
      photos: { 'Front-Left': { url: null, quality: { warnings: ['Blurred — hold steady.'] } } },
      captured_corners: ['Front-Left'],
    })} />, { wrapper: MemoryRouter });

    expect(screen.getByText(/blurred — hold steady/i)).toBeInTheDocument();
  });

  it('offers the scale confirmation once all four are captured', () => {
    const onContinue = vi.fn();
    const photos = Object.fromEntries(
      ['Front-Left', 'Front-Right', 'Back-Right', 'Back-Left'].map((k) => [k, { url: null }]));
    render(<CapturePhotos {...baseProps} onContinue={onContinue} capture={capture({
      photos, captured_corners: Object.keys(photos),
    })} />, { wrapper: MemoryRouter });

    expect(screen.getByText(/all four wall photos saved/i)).toBeInTheDocument();
    const next = screen.getByRole('button', { name: /continue to the scale/i });
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it('blocks continuation and photo changes while a retake is saving', () => {
    const corners = ['Front-Left', 'Front-Right', 'Back-Right', 'Back-Left'];
    render(<CapturePhotos {...baseProps} busy="Back-Left" capture={capture({
      photos: Object.fromEntries(corners.map((key) => [key, { url: null }])),
      captured_corners: corners,
    })} />, { wrapper: MemoryRouter });

    expect(screen.getByRole('button', { name: /continue to the scale/i })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Saving your photo and checking its quality…');
    expect(screen.getByRole('button', { name: /replace photo/i })).toBeDisabled();
    ['Front', 'Right', 'Back', 'Left'].forEach((wall) => {
      expect(screen.getByRole('button', { name: `${wall} wall, saved` })).toBeDisabled();
    });
  });
});
