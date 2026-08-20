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
import { Stage, Layer, Group, Rect, Text, Line, Circle } from 'react-konva';
import BlueprintVenue from './BlueprintVenue';

/* Room for the dimension lines BlueprintVenue draws outside the walls. */
const PAD = 46;
const ACCENT = '#1A2B6D';
const TARGET = '#D9932F';

export default function LayoutPreview({
  venue,
  placements = [],
  assets = [],
  focus = null,          // [x, y] in metres, or null
  onPickPoint,           // (point|null) => void; omit for a plain read-only plan
  highlight = [],        // AsstP_IDs to mark as just-changed
  maxHeight = 420,
}) {
  const wrapRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: maxHeight });

  /* Fit the room to whatever width the column gives us. */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const measure = () => setBox({ w: el.clientWidth, h: maxHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [maxHeight]);

  const W = venue?.width || 20;
  const H = venue?.height || 15;
  const scale = box.w > 0
    ? Math.max(4, Math.min((box.w - PAD * 2) / W, (maxHeight - PAD * 2) / H))
    : 0;
  const originX = Math.max(PAD, (box.w - W * scale) / 2);
  const stageH = H * scale + PAD * 2;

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
          <Layer>
            <Group x={originX} y={PAD}>
              <BlueprintVenue
                width={W}
                height={H}
                doors={venue?.doors || []}
                windows={venue?.windows || []}
                scale={scale}
                interactive={false}
              />

              {placements.map((p) => {
                const asset = assets.find((a) => String(a.Asset_ID) === String(p.AsstP_AssetID));
                const wPx = (p.AsstP_Width || asset?.Asset_Dimensions?.width || 1) * scale;
                const hPx = (p.AsstP_Height || asset?.Asset_Dimensions?.height || 1) * scale;
                const color = asset?.Asset_Color || '#888888';
                const isNew = highlighted.has(String(p.AsstP_ID));
                return (
                  <Group key={p.AsstP_ID} listening={false}
                    x={p.AsstP_X * scale + wPx / 2}
                    y={p.AsstP_Y * scale + hPx / 2}
                    offsetX={wPx / 2}
                    offsetY={hPx / 2}
                    rotation={p.AsstP_Rotation || 0}>
                    <Rect width={wPx} height={hPx}
                      fill={isNew ? color + '4D' : color + '1F'}
                      stroke={isNew ? ACCENT : '#1B1D29'}
                      strokeWidth={isNew ? 2.4 : 1.2}
                      cornerRadius={2} />
                    {/* Below ~34 px a label is unreadable noise on a preview. */}
                    {wPx > 34 && hPx > 16 && (
                      <Text text={p.AsstP_Label || asset?.Asset_Name || ''}
                        fontSize={Math.min(9, wPx / 5)} fill="#1B1D29"
                        width={wPx} height={hPx} align="center" verticalAlign="middle"
                        wrap="char" fontStyle="bold" />
                    )}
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
