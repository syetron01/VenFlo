import { describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import AssetSprite from './AssetSprite';

vi.mock('react-konva', () => {
  const Stub = ({ children, ...props }) => <div {...props}>{children}</div>;
  return { Group: Stub, Image: Stub, Rect: Stub, Text: Stub };
});

describe('AssetSprite', () => {
  it('falls back to a placeholder for assets without artwork instead of crashing', async () => {
    const { container } = render(
      <AssetSprite asset={{ Asset_Name: 'Unknown furniture' }} width={60} height={40} />
    );
    await act(async () => {});
    expect(container.querySelector('[stroke="#536274"]')).toBeTruthy();
  });
});
