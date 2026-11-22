import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PlacementIndentationOverlay from './PlacementIndentationOverlay';

vi.mock('react-konva', () => ({
  Group: ({ children, name, x, y }) => (
    <div data-testid={name || 'group'} data-x={x} data-y={y}>{children}</div>
  ),
  Rect: ({ width, height, fill, stroke }) => (
    <div data-testid="rect" data-width={width} data-height={height} data-fill={fill} data-stroke={stroke} />
  ),
  Line: ({ points, stroke }) => (
    <div data-testid="line" data-points={points?.join(',')} data-stroke={stroke} />
  ),
}));

vi.mock('./AssetSprite', () => ({
  default: ({ asset, width, height, invalid }) => (
    <div data-testid="ghost-sprite" data-name={asset?.Asset_Name} data-width={width} data-height={height} data-invalid={String(Boolean(invalid))} />
  ),
}));

describe('PlacementIndentationOverlay', () => {
  it('renders nothing when no placement preview is active', () => {
    const { container } = render(<PlacementIndentationOverlay placement={null} scale={25} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders the recessed indentation at exact scaled coordinates without any floating badge', () => {
    render(
      <PlacementIndentationOverlay
        placement={{ x: 4, y: 3, w: 2, h: 1, valid: true, asset: { Asset_Name: 'Table' } }}
        scale={25}
      />,
    );
    const root = screen.getByTestId('placement-indentation');
    expect(root).toHaveAttribute('data-x', '100');
    expect(root).toHaveAttribute('data-y', '75');
    expect(screen.getByTestId('ghost-sprite')).toHaveAttribute('data-width', '50');
    expect(screen.getByTestId('ghost-sprite')).toHaveAttribute('data-height', '25');
    expect(screen.queryByTestId('placement-indentation-badge')).toBeNull();
  });

  it('marks the indentation and ghost sprite invalid when placement is blocked', () => {
    render(
      <PlacementIndentationOverlay
        placement={{ x: 5, y: 4, w: 2, h: 1.5, valid: false, asset: { Asset_Name: 'Table' } }}
        scale={20}
      />,
    );
    expect(screen.getByTestId('ghost-sprite')).toHaveAttribute('data-invalid', 'true');
  });
});
