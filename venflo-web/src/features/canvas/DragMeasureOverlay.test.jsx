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
  it('measures wall clearance to an actual diagonal wall rather than the bounding box', () => {
    const mesh = { type: 'Polygon', coordinates: [[[0, 0], [20, 0], [0, 20], [0, 0]]] };
    render(<DragMeasureOverlay width={20} height={20} room={{ width: 20, height: 20, boundary: { walkable: mesh } }}
      asset={{ id: 1, x: 2, y: 4, w: 2, h: 2, rotation: 0 }} placements={[]} />);
    // At y = 5 (centre of asset), the diagonal wall x + y = 20 is at x = 15.
    // Right edge of asset is at x = 4, so right clearance is 15 - 4 = 11.00m (and bottom clearance at x = 3 is 17 - 6 = 11.00m).
    expect(screen.getAllByText('11.00m')).toHaveLength(2);
    expect(screen.queryByText('16.00m')).toBeNull();
  });

  it('shows live W × H dimensions badge while resizing', () => {
    const { rerender } = render(
      <DragMeasureOverlay width={20} height={15} asset={{ id: 1, x: 2, y: 3, w: 2.4, h: 0.9, rotation: 0, resizing: true }} placements={[]} />
    );
    expect(screen.getByText('2.40 × 0.90 m')).toBeInTheDocument();

    rerender(
      <DragMeasureOverlay width={20} height={15} asset={{ id: 1, x: 2, y: 3, w: 2.4, h: 0.9, rotation: 0, resizing: false }} placements={[]} />
    );
    expect(screen.queryByText('2.40 × 0.90 m')).toBeNull();
  });
});
