import { memo, useCallback } from 'react';
import { Stage, Layer, Group, Circle, Line, Rect } from 'react-konva';
import BlueprintVenue from './BlueprintVenue';
import PlacementNode from './PlacementNode';
import AssetSprite from './AssetSprite';
import AssetTransformControls from './AssetTransformControls';
import CanvasInteractionOverlay from './CanvasInteractionOverlay';

const MemoBlueprintVenue = memo(BlueprintVenue);

/**
 * EditorCanvasStage — isolated, memoized Konva Stage for the Layout Editor.
 *
 * Keeps the 4-layer Konva scene graph completely decoupled from monolithic
 * editor UI state (asset search input, modals, dropdowns, AI chat composer,
 * inspector tabs) so unrelated UI interactions never reconcile the canvas.
 */
function EditorCanvasStage({
  stageRef,
  venueLayerRef,
  assetLayerRef,
  assetSceneRef,
  dragLayerRef,
  interactionOverlayRef,
  assetNodesRef,
  assetLabelNodesRef,
  viewRef,
  placementActionsRef,
  stageEventsRef,
  width,
  height,
  stageX,
  stageY,
  zoom,
  scale,
  venueEditing,
  venueCompiled,
  venueScene,
  venueDrawing,
  hideWalls,
  blueprint,
  irregularBoundary,
  pickMode,
  handActive,
  rulerMode,
  historyBusy,
  selectedElement,
  onBlueprintSelect,
  onBlueprintMove,
  visiblePlacements,
  projectPlacements,
  measurePlacements,
  assetById,
  assets,
  standardAssets,
  selectedIdSet,
  selection,
  lockedPositionIds,
  lockedDimensionIds,
  dragInvalidId,
  aiHighlightedIds,
  autoArrangeHighlightIds,
  autoArrangeMovedIdSet,
  showAssetNames,
  pendingDrops,
  aiPreview,
  autoArrangePreview,
  focus,
}) {
  const handleClick = useCallback((e) => stageEventsRef.current.onClick(e), [stageEventsRef]);
  const handleTap = useCallback((e) => stageEventsRef.current.onTap(e), [stageEventsRef]);
  const handleMouseMove = useCallback((e) => stageEventsRef.current.onMouseMove?.(e), [stageEventsRef]);
  const handleMouseDown = useCallback((e) => stageEventsRef.current.onMouseDown(e), [stageEventsRef]);
  const handleTransformActive = useCallback((active) => stageEventsRef.current.onTransformActiveChange(active), [stageEventsRef]);
  const handleTransformInvalid = useCallback(() => stageEventsRef.current.onTransformInvalid(), [stageEventsRef]);
  const handleTransformCommit = useCallback(
    (placementId, before, after) => stageEventsRef.current.onTransformCommit(placementId, before, after),
    [stageEventsRef]
  );

  const singleSelected = selection.length === 1 ? selection[0] : null;
  let singleSelectedSize = null;
  let singleResizeEnabled = false;
  if (singleSelected) {
    const singleAsset = assetById.get(String(singleSelected.AsstP_AssetID ?? singleSelected.Asset_ID));
    singleSelectedSize = {
      w: singleSelected.AsstP_Width || singleAsset?.Asset_Dimensions?.width || 1,
      h: singleSelected.AsstP_Height || singleAsset?.Asset_Dimensions?.height || 1,
    };
    const sid = String(singleSelected.AsstP_ID);
    singleResizeEnabled = !lockedDimensionIds.has(sid) && !lockedPositionIds.has(sid);
  }

  return (
    <Stage
      ref={stageRef}
      width={width}
      height={height}
      x={stageX}
      y={stageY}
      scaleX={zoom / 100}
      scaleY={zoom / 100}
      onClick={handleClick}
      onTap={handleTap}
      onMouseMove={venueEditing || rulerMode ? handleMouseMove : undefined}
      onMouseDown={handleMouseDown}
    >
      <Layer ref={venueLayerRef}>
        {/* Architectural blueprint venue shell: walls, doors, windows, dimensions */}
        {!hideWalls && (venueCompiled ? venueScene : (
          <MemoBlueprintVenue
            width={blueprint.width}
            height={blueprint.height}
            doors={blueprint.doors}
            windows={blueprint.windows}
            columns={blueprint.columns}
            partitions={blueprint.partitions}
            boundary={blueprint.boundary}
            scale={scale}
            interactive={!pickMode && !handActive && !irregularBoundary}
            selected={selectedElement}
            onSelect={onBlueprintSelect}
            onMove={onBlueprintMove}
          />
        ))}
      </Layer>
      <Layer ref={assetLayerRef}>
        {/* Placed assets — technical drawing style: light tint fill, dark outline, dark label */}
        <Group ref={assetSceneRef}>
          {visiblePlacements.map((p) => {
            const asset = assetById.get(String(p.AsstP_AssetID));
            const wPx = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * scale;
            const hPx = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * scale;
            const pid = String(p.AsstP_ID);
            const isSel = selectedIdSet.has(pid);
            const posLocked = lockedPositionIds.has(pid);
            return (
              <PlacementNode
                key={p.AsstP_ID}
                placement={p}
                asset={asset}
                wPx={wPx}
                hPx={hPx}
                scale={scale}
                isSelected={isSel}
                isInvalid={dragInvalidId === p.AsstP_ID}
                isAiHighlighted={aiHighlightedIds.has(p.AsstP_ID) || autoArrangeHighlightIds.has(p.AsstP_ID)}
                isAutoArrangeMoved={autoArrangeMovedIdSet.has(pid)}
                draggable={!handActive && !pickMode && !venueDrawing && !historyBusy && !posLocked}
                listening={!pickMode && !venueDrawing}
                showAssetNames={showAssetNames}
                actionsRef={placementActionsRef}
              />
            );
          })}
          {pendingDrops.map((item) => (
            <Group key={item.id} name="pending-placement" x={item.x * scale} y={item.y * scale} opacity={0.65} listening={false}>
              <AssetSprite asset={item.asset} width={item.w * scale} height={item.h * scale} showLabel={false} stretchArtwork />
            </Group>
          ))}
          {/* AI Preview Overlay: additions, moves, removals */}
          {aiPreview?.diff?.additions?.map((item, idx) => {
            const assetDef = standardAssets.find((a) => a.Asset_ID === item.Asset_ID || a.Asset_Name === item.name) || { Asset_Name: item.name };
            const wPx = (item.w || 1.5) * scale;
            const hPx = (item.h || 1.5) * scale;
            return (
              <Group key={`ai-add-${item.id || idx}`} name="ai-preview-add" x={item.x * scale} y={item.y * scale} opacity={0.8} listening={false}>
                <Rect width={wPx} height={hPx} stroke="#10B981" strokeWidth={2} dash={[5, 3]} cornerRadius={4} fill="rgba(16, 185, 129, 0.15)" perfectDrawEnabled={false} />
                <AssetSprite asset={assetDef} width={wPx} height={hPx} showLabel={false} stretchArtwork />
              </Group>
            );
          })}
          {aiPreview?.diff?.moves?.map((item, idx) => {
            const assetDef = standardAssets.find((a) => a.Asset_ID === item.Asset_ID || a.Asset_Name === item.name) || { Asset_Name: item.name };
            const wPx = (item.w || 1.5) * scale;
            const hPx = (item.h || 1.5) * scale;
            return (
              <Group key={`ai-move-${item.id || idx}`} name="ai-preview-move" listening={false}>
                <Line
                  points={[item.from[0] * scale + wPx / 2, item.from[1] * scale + hPx / 2, item.to[0] * scale + wPx / 2, item.to[1] * scale + hPx / 2]}
                  stroke="#0284C7" strokeWidth={2} dash={[4, 4]} perfectDrawEnabled={false}
                />
                <Group x={item.to[0] * scale} y={item.to[1] * scale} opacity={0.85}>
                  <Rect width={wPx} height={hPx} stroke="#0284C7" strokeWidth={2} dash={[5, 3]} cornerRadius={4} fill="rgba(2, 132, 199, 0.15)" perfectDrawEnabled={false} />
                  <AssetSprite asset={assetDef} width={wPx} height={hPx} config={existing?.AsstP_Config ?? null} showLabel={false} stretchArtwork />
                </Group>
              </Group>
            );
          })}
          {aiPreview?.diff?.removals?.map((item, idx) => {
            const existing = projectPlacements.find((p) => p.AsstP_ID === item.id);
            const wPx = (existing ? (existing.AsstP_Width || 1.5) : 1.5) * scale;
            const hPx = (existing ? (existing.AsstP_Height || 1.5) : 1.5) * scale;
            const xPx = (existing ? existing.AsstP_X : item.x) * scale;
            const yPx = (existing ? existing.AsstP_Y : item.y) * scale;
            return (
              <Group key={`ai-rem-${item.id || idx}`} name="ai-preview-rem" x={xPx} y={yPx} opacity={0.85} listening={false}>
                <Rect width={wPx} height={hPx} stroke="#EF4444" strokeWidth={2} cornerRadius={4} fill="rgba(239, 68, 68, 0.25)" perfectDrawEnabled={false} />
                <Line points={[0, 0, wPx, hPx]} stroke="#EF4444" strokeWidth={2} perfectDrawEnabled={false} />
                <Line points={[0, hPx, wPx, 0]} stroke="#EF4444" strokeWidth={2} perfectDrawEnabled={false} />
              </Group>
            );
          })}
          {/* Auto-Arrange Preview Overlay: moved asset vectors and ghosts */}
          {autoArrangePreview?.diff?.moves?.map((item, idx) => {
            const existing = projectPlacements.find((p) => String(p.AsstP_ID) === String(item.id));
            const assetDef = assets.find((a) => String(a.Asset_ID) === String(existing?.AsstP_AssetID)) ||
              standardAssets.find((a) => a.Asset_ID === item.Asset_ID || a.Asset_Name === item.name) ||
              { Asset_Name: item.name || item.label };
            const wPx = (item.w || existing?.AsstP_Width || 1.5) * scale;
            const hPx = (item.h || existing?.AsstP_Height || 1.5) * scale;
            return (
              <Group key={`aa-move-${item.id || idx}`} name="auto-arrange-preview-move" listening={false}>
                <Line
                  points={[
                    item.from[0] * scale + wPx / 2,
                    item.from[1] * scale + hPx / 2,
                    item.to[0] * scale + wPx / 2,
                    item.to[1] * scale + hPx / 2,
                  ]}
                  stroke="#0284C7"
                  strokeWidth={2}
                  dash={[4, 4]}
                  perfectDrawEnabled={false}
                />
                <Group x={item.to[0] * scale} y={item.to[1] * scale} opacity={0.85}>
                  <Rect
                    width={wPx}
                    height={hPx}
                    stroke="#0284C7"
                    strokeWidth={2}
                    dash={[5, 3]}
                    cornerRadius={4}
                    fill="rgba(2, 132, 199, 0.15)"
                    perfectDrawEnabled={false}
                  />
                  <AssetSprite asset={assetDef} width={wPx} height={hPx} config={existing?.AsstP_Config ?? null} showLabel={false} stretchArtwork />
                </Group>
              </Group>
            );
          })}
        </Group>
      </Layer>
      <Layer ref={dragLayerRef}>
        <AssetTransformControls
          placement={singleSelected}
          size={singleSelectedSize}
          enabled={!handActive && !pickMode && !historyBusy}
          resizeEnabled={singleResizeEnabled}
          placements={projectPlacements}
          nodesRef={assetNodesRef}
          labelNodesRef={assetLabelNodesRef}
          sceneRef={assetSceneRef}
          dragLayerRef={dragLayerRef}
          previewRef={interactionOverlayRef}
          viewRef={viewRef}
          room={blueprint}
          scale={scale}
          onActiveChange={handleTransformActive}
          onInvalid={handleTransformInvalid}
          onCommit={handleTransformCommit}
        />
      </Layer>
      <Layer listening={false}>
        <CanvasInteractionOverlay
          ref={interactionOverlayRef}
          width={blueprint.width}
          height={blueprint.height}
          room={blueprint}
          placements={measurePlacements}
          scale={scale}
        />
        {focus && (
          <Group listening={false} x={focus[0] * scale} y={focus[1] * scale}>
            <Circle radius={13} stroke="#D9932F" strokeWidth={2} dash={[4, 3]} perfectDrawEnabled={false} />
            <Circle radius={3} fill="#D9932F" perfectDrawEnabled={false} />
            <Line points={[-19, 0, -16, 0]} stroke="#D9932F" strokeWidth={2} perfectDrawEnabled={false} />
            <Line points={[16, 0, 19, 0]} stroke="#D9932F" strokeWidth={2} perfectDrawEnabled={false} />
            <Line points={[0, -19, 0, -16]} stroke="#D9932F" strokeWidth={2} perfectDrawEnabled={false} />
            <Line points={[0, 16, 0, 19]} stroke="#D9932F" strokeWidth={2} perfectDrawEnabled={false} />
          </Group>
        )}
      </Layer>
    </Stage>
  );
}

export default memo(EditorCanvasStage);
