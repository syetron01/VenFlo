// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import OfflineBanner from './OfflineBanner';

const mockUseNetworkStatus = vi.fn();
vi.mock('../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => mockUseNetworkStatus(),
}));

const mockToastSuccess = vi.fn();
vi.mock('../utils/toast', () => ({
  toast: {
    success: (...args) => mockToastSuccess(...args),
  },
}));

describe('OfflineBanner', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders nothing when online', () => {
    mockUseNetworkStatus.mockReturnValue({
      isOffline: false,
      checking: false,
      retry: vi.fn(),
    });
    const { container } = render(<OfflineBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('renders banner with Retry button when offline and invokes retry on click', async () => {
    const retry = vi.fn().mockResolvedValue(false);
    mockUseNetworkStatus.mockReturnValue({
      isOffline: true,
      checking: false,
      retry,
    });

    render(<OfflineBanner />);
    expect(screen.getByTestId('offline-banner')).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(btn);
    await waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
  });

  it('shows Back online toast when transitioning from offline to online', () => {
    mockUseNetworkStatus.mockReturnValue({
      isOffline: true,
      checking: false,
      retry: vi.fn(),
    });
    const { rerender } = render(<OfflineBanner />);
    expect(mockToastSuccess).not.toHaveBeenCalled();

    mockUseNetworkStatus.mockReturnValue({
      isOffline: false,
      checking: false,
      retry: vi.fn(),
    });
    rerender(<OfflineBanner />);
    expect(mockToastSuccess).toHaveBeenCalledWith(
      'Back online — connection restored.',
      { id: 'venflo-network-restored' }
    );
  });
});
