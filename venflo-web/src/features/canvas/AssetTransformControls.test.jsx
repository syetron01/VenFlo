import { createRef } from 'react';
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssetTransformControls from './AssetTransformControls';
const controls = vi.hoisted(() => ({ props: null, forceUpdate: vi.fn(), batchDraw: vi.fn(), stageHandlers: {} }));
vi.mock('react-konva', async () => {
  const { useImperativeHandle } = await import('react');
  return { Transformer: ({ ref, ...props }) => {
    controls.props = props;
    useImperativeHandle(ref, () => ({
      nodes() {},
      forceUpdate: controls.forceUpdate,
      moveToTop() {},
      getLayer: () => ({ batchDraw: controls.batchDraw }),
      getStage: () => ({
        on: (events, fn) => { events.split(' ').forEach((ev) => { controls.stageHandlers[ev] = fn; }); },
        off: (ns) => { Object.keys(controls.stageHandlers).forEach((k) => { if (k.endsWith(ns)) delete controls.stageHandlers[k]; }); },
      }),
    }));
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

  it('hides resize anchors while keeping rotation enabled when resizeEnabled is false', () => {
    const asset = node();
    const baseProps = {
      placement: { AsstP_ID: 7, AsstP_X: 4, AsstP_Y: 4, AsstP_Rotation: 0 },
      size: { w: 2, h: 1 },
      enabled: true,
      nodesRef: { current: new Map([[7, asset]]) },
      labelNodesRef: { current: new Map() },
      sceneRef: { current: { clearCache: vi.fn() } },
      dragLayerRef: createRef(),
      previewRef: { current: { update: vi.fn(), clear: vi.fn() } },
      viewRef: { current: { x: 0, y: 0, zoom: 100 } },
      room: { width: 20, height: 15 },
      onCommit: vi.fn(),
      onActiveChange: vi.fn(),
    };
    const { rerender } = render(<AssetTransformControls {...baseProps} resizeEnabled={false} />);
    expect(controls.props.enabledAnchors).toEqual([]);
    expect(controls.props.rotateEnabled).toBe(true);

    rerender(<AssetTransformControls {...baseProps} resizeEnabled={true} />);
    expect(controls.props.enabledAnchors).toBeUndefined();
    expect(controls.props.rotateEnabled).toBe(true);
  });

  it('re-syncs transformer position when the stage pans or zooms', () => {
    controls.forceUpdate.mockClear();
    controls.batchDraw.mockClear();
    const asset = node();
    render(
      <AssetTransformControls
        placement={{ AsstP_ID: 7, AsstP_X: 4, AsstP_Y: 4, AsstP_Rotation: 0 }}
        size={{ w: 2, h: 1 }}
        enabled={true}
        nodesRef={{ current: new Map([[7, asset]]) }}
        labelNodesRef={{ current: new Map() }}
        sceneRef={{ current: { clearCache: vi.fn() } }}
        dragLayerRef={createRef()}
        previewRef={{ current: { update: vi.fn(), clear: vi.fn() } }}
        viewRef={{ current: { x: 0, y: 0, zoom: 100 } }}
        room={{ width: 20, height: 15 }}
        onCommit={vi.fn()}
        onActiveChange={vi.fn()}
      />
    );
    controls.forceUpdate.mockClear();
    controls.batchDraw.mockClear();

    act(() => controls.stageHandlers['yChange.venflo-tr']?.());
    expect(controls.forceUpdate).toHaveBeenCalledTimes(1);
    expect(controls.batchDraw).toHaveBeenCalledTimes(1);
  });
});
