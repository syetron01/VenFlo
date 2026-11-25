import { useEffect, useLayoutEffect, useRef } from 'react';
import { Transformer } from 'react-konva';
import { assetLabelPosition, readAssetTransform, transformPlacement, validTransformBox } from './assetTransform';
import { fitsVenue, hasAssetCollision } from '../../utils/venueGeometry';

export default function AssetTransformControls({ placement, size, enabled, resizeEnabled = true, placements = [], nodesRef, labelNodesRef,
  sceneRef, dragLayerRef, previewRef, viewRef, room, onCommit, onActiveChange, onInvalid, scale = 25 }) {
  const ref = useRef(null);
  const sessionRef = useRef(null);
  useLayoutEffect(() => {
    const transformer = ref.current;
    if (!transformer) return;
    const node = enabled && placement ? nodesRef.current.get(placement.AsstP_ID) : null;
    transformer.nodes(node ? [node] : []);
    transformer.forceUpdate();
    transformer.getLayer()?.batchDraw();
  }, [enabled, placement, nodesRef, size?.w, size?.h, resizeEnabled]);

  // Keep the transformer box aligned with the attached node whenever the stage
  // pans, scrolls, or zooms (the transformer lives on dragLayer while the node
  // lives on the asset layer).
  useEffect(() => {
    const transformer = ref.current;
    const stage = transformer?.getStage?.();
    if (!stage || !enabled || !placement) return undefined;
    const sync = () => {
      if (stage._venfloViewportSyncing) return;
      transformer.forceUpdate();
      transformer.getLayer()?.batchDraw();
    };
    stage.on('xChange.venflo-tr yChange.venflo-tr scaleXChange.venflo-tr scaleYChange.venflo-tr', sync);
    return () => {
      stage.off('.venflo-tr');
    };
  }, [enabled, placement]);

  const preview = () => {
    const session = sessionRef.current;
    if (!session) return;
    const value = readAssetTransform(session.node, session.size, scale);
    labelNodesRef.current.get(session.id)?.position(assetLabelPosition(value, scale));
    previewRef.current?.update({ measure: { id: session.id, ...value, resizing: true } });
  };

  return <Transformer ref={ref} name="asset-transform-controls" visible={Boolean(enabled && placement)}
    flipEnabled={false} keepRatio={false} ignoreStroke
    enabledAnchors={resizeEnabled ? undefined : []}
    rotateEnabled={true}
    anchorSize={9} anchorCornerRadius={2} anchorStroke="#1A2B6D" anchorFill="white"
    borderStroke="#1A2B6D" borderStrokeWidth={1.5} rotateAnchorOffset={28}
    rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]} rotationSnapTolerance={4}
    boundBoxFunc={(previous, next) => validTransformBox(next, viewRef.current, room, scale) ? next : previous}
    onTransformStart={() => {
      const node = nodesRef.current.get(placement.AsstP_ID);
      if (!node) return;
      sceneRef.current?.clearCache();
      const label = labelNodesRef.current.get(placement.AsstP_ID);
      const nodes = [node, label].filter(Boolean).map((item) => ({ node: item, parent: item.getParent(), index: item.zIndex() }));
      sessionRef.current = { id: placement.AsstP_ID, node, size: { ...size }, nodes,
        before: { AsstP_X: placement.AsstP_X, AsstP_Y: placement.AsstP_Y,
          AsstP_Width: size.w, AsstP_Height: size.h, AsstP_Rotation: placement.AsstP_Rotation || 0 } };
      nodes.forEach((item) => item.node.moveTo(dragLayerRef.current));
      ref.current.moveToTop();
      onActiveChange(true);
    }}
    onTransform={preview}
    onTransformEnd={() => {
      const session = sessionRef.current;
      sessionRef.current = null;
      if (!session) return;
      const after = transformPlacement(readAssetTransform(session.node, session.size, scale));
      const candidate = { x: after.AsstP_X, y: after.AsstP_Y, w: after.AsstP_Width, h: after.AsstP_Height, rotation: after.AsstP_Rotation, id: session.id };
      const valid = fitsVenue(candidate, room) && !hasAssetCollision(candidate, placements, new Set([String(session.id)]));
      session.node.scale({ x: 1, y: 1 });
      session.nodes.sort((a, b) => a.index - b.index).forEach(({ node, parent, index }) => { node.moveTo(parent); node.zIndex(index); });
      previewRef.current?.clear();
      onActiveChange(false);
      if(!valid){const before=session.before;
        session.node.position({x:(before.AsstP_X+before.AsstP_Width/2)*scale,y:(before.AsstP_Y+before.AsstP_Height/2)*scale});
        session.node.rotation(before.AsstP_Rotation);
        labelNodesRef.current.get(session.id)?.position(assetLabelPosition({x:before.AsstP_X,y:before.AsstP_Y,w:before.AsstP_Width,h:before.AsstP_Height,rotation:before.AsstP_Rotation},scale));
        onInvalid?.();
      } else if (Object.keys(after).some((key) => after[key] !== session.before[key])) onCommit(session.id, session.before, after);
      ref.current.forceUpdate();
    }}
  />;
}
