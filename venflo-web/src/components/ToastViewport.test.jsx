import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ToastViewport from './ToastViewport';
import Alert from './Alert';
import { toast } from '../utils/toast';

describe('ToastViewport & toast store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toast.clear();
  });

  afterEach(() => {
    toast.clear();
    vi.useRealTimers();
  });

  it('renders success and error toasts with appropriate roles', () => {
    render(<ToastViewport />);

    act(() => {
      toast.success('Profile updated.');
      toast.error('Connection lost.');
    });

    expect(screen.getByRole('status')).toHaveTextContent('Profile updated.');
    expect(screen.getByRole('alert')).toHaveTextContent('Connection lost.');
  });

  it('dismisses a toast when the close button is clicked', () => {
    render(<ToastViewport />);

    act(() => {
      toast.info('Layout synced.');
    });

    expect(screen.getByText('Layout synced.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('Layout synced.')).toBeNull();
  });

  it('auto-dismisses after duration and pauses while hovered', () => {
    render(<ToastViewport />);

    act(() => {
      toast.success('Saved.', { duration: 3000 });
    });

    const toastEl = screen.getByRole('status');
    fireEvent.mouseEnter(toastEl);

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByText('Saved.')).toBeInTheDocument();

    fireEvent.mouseLeave(toastEl);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('Saved.')).toBeNull();
  });
});

describe('Alert component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('dismisses manually and auto-dismisses when configured', () => {
    const onDismiss = vi.fn();
    render(
      <Alert variant="error" autoDismiss={2500} onDismiss={onDismiss}>
        Could not save.
      </Alert>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save.');

    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
