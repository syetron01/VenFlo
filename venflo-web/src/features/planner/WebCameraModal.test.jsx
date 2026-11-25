import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import WebCameraModal from './WebCameraModal';

describe('WebCameraModal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <WebCameraModal open={false} onCapture={vi.fn()} onClose={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a device-camera fallback when getUserMedia is unavailable', async () => {
    const onClose = vi.fn();
    render(
      <WebCameraModal
        open
        mode="wall"
        title="Snap Front wall"
        onCapture={vi.fn()}
        onClose={onClose}
      />
    );

    expect(screen.getByRole('dialog', { name: /snap front wall/i })).toBeInTheDocument();
    expect(await screen.findByText(/live camera access is not supported/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /close camera/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
