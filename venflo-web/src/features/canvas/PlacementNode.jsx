import { Fragment, memo, useCallback, useEffect, useRef } from 'react';
import { Group, Rect } from 'react-konva';
import AssetSprite from './AssetSprite';
import AssetLabel from './AssetLabel';

/**
 * PlacementNode — memoized Konva representation of a single placed asset.
 *
 * Isolates per-asset rendering, hover highlights (imperative Konva draw with
 * zero React state updates), and stable event delegation via `actionsRef` so
 * hovering, selecting, or dragging one asset does not reconcile or re-bind
 * listeners on sibling placements.
 */
function PlacementNode({
  placement,
  asset,
  wPx,
  hPx,
  scale,
  isSelected,
  isInvalid,
  isAiHighlighted,
  isAutoArrangeMoved,
  draggable,
  listening,
  showAssetNames,
  actionsRef,
}) {
  const hoverRectRef = useRef(null);
  const placementId = placement.AsstP_ID;

  // Hide hover outline immediately if the asset becomes selected, invalid, or non-interactive.
  useEffect(() => {
    const rect = hoverRectRef.current;
    if (!rect) return;
    if ((isSelected || isInvalid || !listening) && rect.visible()) {
      rect.visible(false);
      rect.getLayer()?.batchDraw();
    }
  }, [isSelected, isInvalid, listening]);

  const setGroupRef = useCallback((node) => {
    actionsRef.current.registerNode(placementId, node);
  }, [actionsRef, placementId]);

  const setLabelRef = useCallback((node) => {
    actionsRef.current.registerLabelNode(placementId, node);
  }, [actionsRef, placementId]);

  const handleClick = useCallback((e) => {
    actionsRef.current.onClick(placement, e);
  }, [actionsRef, placement]);

  const handleTap = useCallback(() => {
    actionsRef.current.onTap(placement);
  }, [actionsRef, placement]);

  const handleDblClick = useCallback((e) => {
    actionsRef.current.onDblClick(placement, e);
  }, [actionsRef, placement]);

  const handleDblTap = useCallback(() => {
    actionsRef.current.onDblTap(placement);
  }, [actionsRef, placement]);

  const handleMouseEnter = useCallback(() => {
    if (!actionsRef.current.canHover()) return;
    if (isSelected || isInvalid) return;
    const rect = hoverRectRef.current;
    if (rect && !rect.visible()) {
      rect.visible(true);
      rect.getLayer()?.batchDraw();
    }
  }, [actionsRef, isSelected, isInvalid]);

  const handleMouseLeave = useCallback(() => {
    const rect = hoverRectRef.current;
    if (rect && rect.visible()) {
      rect.visible(false);
      rect.getLayer()?.batchDraw();
    }
  }, []);

  const handleDragStart = useCallback(() => {
    const rect = hoverRectRef.current;
    if (rect && rect.visible()) {
      rect.visible(false);
    }
    actionsRef.current.onDragStart(placement, isSelected);
  }, [actionsRef, placement, isSelected]);

  const handleDragMove = useCallback((e) => {
    actionsRef.current.onDragMove(placement, asset, wPx, hPx, e);
  }, [actionsRef, placement, asset, wPx, hPx]);

  const handleDragEnd = useCallback(() => {
    actionsRef.current.onDragEnd(placement);
  }, [actionsRef, placement]);

  return (
    <Fragment>
      <Group
        ref={setGroupRef}
        x={placement.AsstP_X * scale + wPx / 2}
        y={placement.AsstP_Y * scale + hPx / 2}
        offsetX={wPx / 2}
        offsetY={hPx / 2}
        rotation={placement.AsstP_Rotation || 0}
        draggable={draggable}
        listening={listening}
        onClick={handleClick}
        onTap={handleTap}
        onDblClick={handleDblClick}
        onDblTap={handleDblTap}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
      >
        {isAiHighlighted && (
          <Rect
            x={-4}
            y={-4}
            width={wPx + 8}
            height={hPx + 8}
            stroke="#2563EB"
            strokeWidth={3}
            dash={[6, 3]}
            cornerRadius={6}
            perfectDrawEnabled={false}
            listening={false}
          />
        )}
        {isAutoArrangeMoved && (
          <Rect
            x={-3}
            y={-3}
            width={wPx + 6}
            height={hPx + 6}
            stroke="#0284C7"
            strokeWidth={2}
            dash={[4, 2]}
            cornerRadius={4}
            perfectDrawEnabled={false}
            listening={false}
          />
        )}
        <AssetSprite
          asset={asset}
          width={wPx}
          height={hPx}
          config={placement.AsstP_Config}
          selected={isSelected}
          hovered={false}
          invalid={isInvalid}
          showLabel={false}
          stretchArtwork
        />
        <Rect
          ref={hoverRectRef}
          width={wPx}
          height={hPx}
          stroke="#3366D7"
          strokeWidth={1.5}
          opacity={0.75}
          visible={false}
          perfectDrawEnabled={false}
          listening={false}
        />
      </Group>
      <AssetLabel
        ref={setLabelRef}
        placement={placement}
        size={{ w: wPx / scale, h: hPx / scale }}
        scale={scale}
        text={placement.AsstP_Label || asset.Asset_Name || ''}
        visible={showAssetNames}
      />
    </Fragment>
  );
}

export default memo(PlacementNode);
