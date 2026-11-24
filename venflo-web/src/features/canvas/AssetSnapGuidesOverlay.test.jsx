import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssetSnapGuidesOverlay from './AssetSnapGuidesOverlay';

vi.mock('react-konva', () => ({
  Group: ({ children, name }) => <div data-testid={name}>{children}</div>,
  Line: ({ points }) => <div data-testid="snap-line" data-points={points.join(',')} />,
  Rect: () => null,
  Text: ({ text }) => <span>{text}</span>,
}));

describe('AssetSnapGuidesOverlay', () => {
  it('renders dashed alignment lines without text words and numeric equal-spacing labels', () => {
    render(
      <AssetSnapGuidesOverlay
        scale={25}
        guides={[
          { kind: 'align', axis: 'x', value: 5, start: 1, end: 6 },
          { kind: 'center-sub', axis: 'x', value: 6, start: 1, end: 6 },
          { kind: 'align', axis: 'x', value: 7, start: 1, end: 6 },
          {
            kind: 'spacing',
            axis: 'x',
            gap: 1.5,
            spans: [
              { from: 4, to: 5.5, cross: 4.5 },
              { from: 7.5, to: 9, cross: 4.5 },
            ],
          },
        ]}
      />
    );

    expect(screen.getByTestId('asset-snap-guides')).toBeInTheDocument();
    expect(screen.queryByText('Align')).toBeNull();
    expect(screen.queryByText('Center')).toBeNull();
    expect(screen.getAllByText('1.50 m')).toHaveLength(2);
    expect(screen.getAllByTestId('snap-line').length).toBeGreaterThanOrEqual(12);
  });
});
