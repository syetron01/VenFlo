/**
 * LayoutPreview — read-only floor plan with a click target.
 *
 * The Layout Editor's canvas is an editing surface: drag, snap, undo, layers.
 * This is the other half of the pair — a plan you look at while you talk to
 * the Layout Assistant. Nothing here moves an asset; the one interaction is
 * clicking a spot, which is how "add tables here" gets a coordinate. That
 * click is the only place a position enters the assistant, and it comes from
 * the planner rather than from a language model.
 *
 * The geometry drawn is the geometry the compliance engine measures (served by
 * GET /assistant/projects/:id/context), so the plan beside the chat is the
 * plan being scored — not a second drawing that could drift from it.
 *
 * All coordinates in metres; `scale` is derived to fit the container.
 */

import { useEffect, useRef, useState } from 'react';
import { Stage, Layer, Group, Line, Circle } from 'react-konva';
import BlueprintVenue from './BlueprintVenue';
import AssetFootprint from './AssetFootprint';

/* Room for the dimension lines BlueprintVenue draws outside the walls. */
const PAD = 46;
const TARGET = '#D9932F';

export default function LayoutPreview({
  venue,
  placements = [],
  assets = [],
  focus = null,          // [x, y] in metres, or null
  onPickPoint,           // (point|null) => void; omit for a plain read-only plan
  highlight = [],        // AsstP_IDs to mark as just-changed
  maxHeight = 420,
  showGrid = false,
}) {
  const wrapRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: maxHeight });

  /* Fit the room to whatever width the column gives us. */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const measure = () => setBox({ w: el.clientWidth, h: maxHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [maxHeight]);

  const W = venue?.width || 20;
  const H = venue?.height || 15;
  const scale = box.w > 0
    ? Math.max(.1, Math.min((box.w - PAD * 2) / (W + 1.2), (maxHeight - PAD * 2) / (H + 1.2)))
    : 0;
  // BlueprintVenue's dimension lines sit 1.2 scaled metres beyond the walls.
  const originX = Math.max(PAD + 1.2 * scale, (box.w - W * scale) / 2);
  const stageH = (H + 1.2) * scale + PAD * 2;

  const highlighted = new Set(highlight.map(String));

  const handleClick = (e) => {
    if (!onPickPoint || !scale) return;
    const stage = e.target.getStage();
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const x = (pointer.x - originX) / scale;
    const y = (pointer.y - PAD) / scale;
    // A click outside the room clears the target rather than pinning a point
    // the solver could never use.
    if (x < 0 || y < 0 || x > W || y > H) {
      onPickPoint(null);
      return;
    }
    onPickPoint([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  };

  return (
    <div ref={wrapRef} className="w-full bg-white rounded-lg overflow-hidden"
      style={{ height: stageH || maxHeight, cursor: onPickPoint ? 'crosshair' : 'default' }}>
      {scale > 0 && (
        <Stage width={box.w} height={stageH} onClick={handleClick} onTap={handleClick}>
          {showGrid && (
            <Layer listening={false}>
              {(() => {
                const lines = [];
                const startCol = -Math.ceil(originX / scale);
                const endCol = Math.ceil((box.w - originX) / scale);
                for (let c = startCol; c <= endCol; c += 1) {
                  const x = originX + c * scale;
                  lines.push(
                    <Line key={`gx-${c}`} points={[x, 0, x, stageH]}
                      stroke="#E5E7EB" strokeWidth={1} />
                  );
                }
                const startRow = -Math.ceil(PAD / scale);
                const endRow = Math.ceil((stageH - PAD) / scale);
                for (let r = startRow; r <= endRow; r += 1) {
                  const y = PAD + r * scale;
                  lines.push(
                    <Line key={`gy-${r}`} points={[0, y, box.w, y]}
                      stroke="#E5E7EB" strokeWidth={1} />
                  );
                }
                return lines;
              })()}
            </Layer>
          )}
          <Layer>
            <Group x={originX} y={PAD}>
              <BlueprintVenue
                width={W}
                height={H}
                doors={venue?.doors || []}
                windows={venue?.windows || []}
                columns={venue?.columns || []}
                partitions={venue?.partitions || []}
                boundary={venue?.boundary}
                scale={scale}
                interactive={false}
              />

              {placements.map((p) => {
                const asset = assets.find((a) => String(a.Asset_ID) === String(p.AsstP_AssetID));
                const wPx = (p.AsstP_Width || asset?.Asset_Dimensions?.width || 1) * scale;
                const hPx = (p.AsstP_Height || asset?.Asset_Dimensions?.height || 1) * scale;
                const isNew = highlighted.has(String(p.AsstP_ID));
                return (
                  <Group key={p.AsstP_ID} listening={false}
                    x={p.AsstP_X * scale} y={p.AsstP_Y * scale}>
                    <AssetFootprint asset={asset} width={wPx} height={hPx} config={p.AsstP_Config ?? null} selected={isNew}
                      rotation={p.AsstP_Rotation || 0} label={p.AsstP_Label || asset?.Asset_Name || ''} />
                  </Group>
                );
              })}

              {/* The planner's target point — what "here" refers to. */}
              {focus && (
                <Group listening={false} x={focus[0] * scale} y={focus[1] * scale}>
                  <Circle radius={13} stroke={TARGET} strokeWidth={2} dash={[4, 3]} />
                  <Circle radius={3} fill={TARGET} />
                  <Line points={[-19, 0, -16, 0]} stroke={TARGET} strokeWidth={2} />
                  <Line points={[16, 0, 19, 0]} stroke={TARGET} strokeWidth={2} />
                  <Line points={[0, -19, 0, -16]} stroke={TARGET} strokeWidth={2} />
                  <Line points={[0, 16, 0, 19]} stroke={TARGET} strokeWidth={2} />
                </Group>
              )}
            </Group>
          </Layer>
        </Stage>
      )}
    </div>
  );
}
