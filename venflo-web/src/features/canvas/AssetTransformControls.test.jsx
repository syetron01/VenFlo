import { createRef } from 'react';
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssetTransformControls from './AssetTransformControls';
const controls = vi.hoisted(() => ({ props: null }));
vi.mock('react-konva', async () => {
  const { useImperativeHandle } = await import('react');
  return { Transformer: ({ ref, ...props }) => {
    controls.props = props;
    useImperativeHandle(ref, () => ({ nodes() {}, forceUpdate() {}, moveToTop() {}, getLayer: () => ({ batchDraw() {} }) }));
    return null;
  } };
});
function node() {
  return { x: () => 125, y: () => 112.5, scaleX: () => 1.5, scaleY: () => 2, rotation: () => 90,
    getParent: () => ({}), zIndex: vi.fn(() => 0), moveTo: vi.fn(), scale: vi.fn(), position: vi.fn() };
}
describe('asset handles', () => {
  it('previews without saving on pointer moves, then saves dimensions and rotation once on release', () => {
    const asset = node(), label = node(), onCommit = vi.fn(), onActiveChange = vi.fn();
    const props = { placement: { AsstP_ID: 7, AsstP_X: 4, AsstP_Y: 4, AsstP_Rotation: 0 }, size: { w: 2, h: 1 }, enabled: true,
      nodesRef: { current: new Map([[7, asset]]) }, labelNodesRef: { current: new Map([[7, label]]) },
      sceneRef: { current: { clearCache: vi.fn() } }, dragLayerRef: createRef(), previewRef: { current: { update: vi.fn(), clear: vi.fn() } },
      viewRef: { current: { x: 0, y: 0, zoom: 100 } }, room: { width: 20, height: 15 }, onCommit, onActiveChange };
    render(<AssetTransformControls {...props} />);
    act(() => controls.props.onTransformStart());
    act(() => { for (let i = 0; i < 20; i++) controls.props.onTransform(); });
    expect(onCommit).not.toHaveBeenCalled();
    expect(label.position).toHaveBeenCalled();
    act(() => controls.props.onTransformEnd());
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(7,
      { AsstP_X: 4, AsstP_Y: 4, AsstP_Width: 2, AsstP_Height: 1, AsstP_Rotation: 0 },
      { AsstP_X: 3.5, AsstP_Y: 3.5, AsstP_Width: 3, AsstP_Height: 2, AsstP_Rotation: 90 });
    expect(asset.scale).toHaveBeenCalledWith({ x: 1, y: 1 });
    expect(onActiveChange).toHaveBeenLastCalledWith(false);
  });
});
