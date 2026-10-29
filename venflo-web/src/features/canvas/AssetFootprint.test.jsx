import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssetFootprint from './AssetFootprint';
vi.mock('../../utils/assetArtwork', () => ({ resolveArtwork: () => ({ src: 'test-art' }),
  loadArtwork: async () => ({ width: 100, height: 100 }) }));
vi.mock('react-konva', () => ({
  Group: ({ children, rotation, name }) => <div data-rotation={rotation} data-name={name}>{children}</div>,
  Rect: () => null,
  Image: ({ width, height }) => <span data-testid="artwork" data-width={width} data-height={height} />,
  Text: ({ text }) => <span>{text}</span>,
}));
describe('shared asset appearance', () => {
  it('uses edited dimensions rather than the original artwork aspect ratio, with a horizontal sibling name', async () => {
    const { container } = render(<AssetFootprint asset={{}} width={120} height={30} rotation={45} label="Registration desk" />);
    const artwork = await screen.findByTestId('artwork');
    expect(artwork).toHaveAttribute('data-width', '120');
    expect(artwork).toHaveAttribute('data-height', '30');
    const name = screen.getByText('Registration desk');
    expect(container.querySelector('[data-rotation="45"]')).toContainElement(artwork);
    expect(container.querySelector('[data-rotation="45"]')).not.toContainElement(name);
    expect(name.closest('[data-name="asset-name"]')).toHaveAttribute('data-rotation', '0');
  });
  it('shows names even for small footprints', async () => {
    render(<AssetFootprint asset={{}} width={8} height={5} rotation={90} label="Exit sign" />);
    await waitFor(() => expect(screen.getByText('Exit sign')).toBeInTheDocument());
  });
});
