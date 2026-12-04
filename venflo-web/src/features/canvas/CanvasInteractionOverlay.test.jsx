import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CanvasInteractionOverlay from './CanvasInteractionOverlay';

vi.mock('react-konva', () => ({
  Rect: ({ x, y }) => <span data-testid="marquee">{x},{y}</span>,
  Group: ({ children }) => <div>{children}</div>,
  Line: ({ points }) => <span data-testid="ruler-line">{points?.join(',')}</span>,
  Circle: () => null,
  Label: ({ children }) => <div>{children}</div>,
  Tag: () => null,
  Text: ({ text }) => <span data-testid="ruler-text">{text}</span>,
}));
vi.mock('./DragMeasureOverlay', () => ({ default: ({ asset }) => <output>{asset.x},{asset.y}</output> }));
vi.mock('./PlacementIndentationOverlay', () => ({
  default: ({ placement }) => <div data-testid="placement-indentation">{placement.x},{placement.y}</div>,
}));
afterEach(() => vi.useRealTimers());

describe('canvas pointer previews', () => {
  it('updates only the overlay, coalescing pointer positions without rendering its parent', () => {
    vi.useFakeTimers();
    const ref = createRef(), parentRender = vi.fn();
    function Editor() {
      parentRender();
      return <CanvasInteractionOverlay ref={ref} width={20} height={15} placements={[]} scale={25} />;
    }
    render(<Editor />);
    act(() => {
      for (let i = 0; i < 100; i++) ref.current.update({ measure: { id: 1, x: i, y: 2 } });
      vi.advanceTimersByTime(17);
    });
    expect(screen.getByRole('status')).toHaveTextContent('99,2');
    expect(parentRender).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending preview when dragging or marquee selection ends', () => {
    vi.useFakeTimers();
    const ref = createRef();
    render(<CanvasInteractionOverlay ref={ref} width={20} height={15} placements={[]} scale={25} />);
    act(() => {
      ref.current.update({ marquee: { x: 10, y: 20, width: 30, height: 40 } });
      ref.current.clear();
      vi.runAllTimers();
    });
    expect(screen.queryByTestId('marquee')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByTestId('placement-indentation')).toBeNull();
  });

  it('renders and clears the placement indentation preview on requestAnimationFrame', () => {
    vi.useFakeTimers();
    const ref = createRef();
    render(<CanvasInteractionOverlay ref={ref} width={20} height={15} placements={[]} scale={25} />);
    act(() => {
      ref.current.update({ placement: { x: 3.5, y: 2.5, w: 2, h: 1, valid: true, shifted: false } });
      vi.advanceTimersByTime(17);
    });
    expect(screen.getByTestId('placement-indentation')).toHaveTextContent('3.5,2.5');
    act(() => {
      ref.current.clear();
      vi.runAllTimers();
    });
    expect(screen.queryByTestId('placement-indentation')).toBeNull();
  });

  it('renders and clears the ruler measurement overlay with distance in metres', () => {
    vi.useFakeTimers();
    const ref = createRef();
    render(<CanvasInteractionOverlay ref={ref} width={20} height={15} placements={[]} scale={25} />);
    act(() => {
      ref.current.update({ ruler: { start: [1, 2], end: [4, 6] } });
      vi.advanceTimersByTime(17);
    });
    expect(screen.getByTestId('ruler-text')).toHaveTextContent('5.00 m');
    act(() => {
      ref.current.clear();
      vi.runAllTimers();
    });
    expect(screen.queryByTestId('ruler-text')).toBeNull();
  });
});
