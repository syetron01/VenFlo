import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssetLabel from './AssetLabel';
vi.mock('react-konva', () => ({
  Group: ({ children, rotation, visible }) => <div data-testid="asset-label" data-rotation={rotation} hidden={visible === false}>{children}</div>,
  Rect: () => null, Text: ({ text }) => <span>{text}</span>,
}));
describe('horizontal asset names', () => {
  it('renders a horizontal name for a rotated asset and supports hiding it', () => {
    const props = { placement: { AsstP_X: 2, AsstP_Y: 3, AsstP_Rotation: 135 }, size: { w: 4, h: 2 }, text: 'Registration desk' };
    const { rerender } = render(<AssetLabel {...props} />);
    expect(screen.getByTestId('asset-label')).toHaveAttribute('data-rotation', '0');
    expect(screen.getByText('Registration desk')).toBeVisible();
    rerender(<AssetLabel {...props} visible={false} />);
    expect(screen.getByText('Registration desk')).not.toBeVisible();
  });
});
