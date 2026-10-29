import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DragMeasureOverlay from './DragMeasureOverlay';
vi.mock('react-konva', () => ({
  Group: ({ children }) => <div>{children}</div>, Line: () => null, Rect: () => null,
  Text: ({ text }) => <span>{text}</span>,
}));

describe('nearest aisle guides', () => {
  it('ignores overlapping placements and measures only the nearest two valid neighbors', () => {
    render(<DragMeasureOverlay width={10} height={10} asset={{ id: 1, x: 4, y: 4, w: 1, h: 1, rotation: 0 }} placements={[
      { id: 2, x: 4.1, y: 4.1, w: 1, h: 1, rotation: 0 },
      { id: 3, x: 4, y: 0, w: 1, h: 1, rotation: 0 },
      { id: 4, x: 4, y: 2, w: 1, h: 1, rotation: 0 },
      { id: 5, x: 7, y: 4, w: 1, h: 1, rotation: 0 },
    ]} />);
    expect(screen.getByText('1.00m')).toBeInTheDocument();
    expect(screen.getByText('2.00m')).toBeInTheDocument();
    expect(screen.queryByText('3.00m')).toBeNull();
    expect(screen.getByText('(4.00, 4.00)')).toBeInTheDocument();
  });
});
