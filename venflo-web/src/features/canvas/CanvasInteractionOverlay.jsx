import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Circle, Group, Label, Line, Rect, Tag, Text } from 'react-konva';
import DragMeasureOverlay from './DragMeasureOverlay';
import AssetSnapGuidesOverlay from './AssetSnapGuidesOverlay';
import PlacementIndentationOverlay from './PlacementIndentationOverlay';

// The pointer-rate preview owns its React state. Updating a guide or marquee
// must not reconcile the assets, blueprint, catalog and properties panel.
export default function CanvasInteractionOverlay({ ref, width, height, room, placements, scale }) {
  const [preview, setPreview] = useState({ measure: null, snapGuides: null, marquee: null, placement: null, ruler: null });
  const pending = useRef(preview);
  const frame = useRef(null);
  useImperativeHandle(ref, () => ({
    update(changes) {
      pending.current = { ...pending.current, ...changes };
      if (frame.current != null) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        setPreview(pending.current);
      });
    },
    clear() {
      if (frame.current != null) cancelAnimationFrame(frame.current);
      frame.current = null;
      pending.current = { measure: null, snapGuides: null, marquee: null, placement: null, ruler: null };
      setPreview(pending.current);
    },
  }), []);
  useEffect(() => () => {
    if (frame.current != null) cancelAnimationFrame(frame.current);
  }, []);
  const ruler = preview.ruler;
  const rulerDist = ruler ? Math.hypot(ruler.end[0] - ruler.start[0], ruler.end[1] - ruler.start[1]) : 0;
  return <>
    {preview.marquee && <Rect {...preview.marquee} fill="rgba(26,43,109,0.08)" stroke="#1A2B6D" strokeWidth={1} strokeScaleEnabled={false} listening={false} />}
    {preview.placement && <PlacementIndentationOverlay placement={preview.placement} scale={scale} />}
    {preview.measure && <DragMeasureOverlay asset={preview.measure} width={width} height={height} room={room} placements={placements} scale={scale} />}
    {preview.snapGuides?.length > 0 && <AssetSnapGuidesOverlay guides={preview.snapGuides} scale={scale} />}
    {ruler && <Group listening={false}>
      <Line
        points={[ruler.start[0] * scale, ruler.start[1] * scale, ruler.end[0] * scale, ruler.end[1] * scale]}
        stroke="#3366D7"
        strokeWidth={1.75}
        strokeScaleEnabled={false}
        dash={[6, 4]}
      />
      <Circle x={ruler.start[0] * scale} y={ruler.start[1] * scale} radius={4} fill="#FFFFFF" stroke="#3366D7" strokeWidth={1.75} strokeScaleEnabled={false} />
      <Circle x={ruler.end[0] * scale} y={ruler.end[1] * scale} radius={4} fill="#FFFFFF" stroke="#3366D7" strokeWidth={1.75} strokeScaleEnabled={false} />
      <Label x={((ruler.start[0] + ruler.end[0]) / 2) * scale} y={((ruler.start[1] + ruler.end[1]) / 2) * scale - 10}>
        <Tag fill="#1B2B44" stroke="#3366D7" strokeWidth={1} cornerRadius={6} pointerDirection="down" pointerWidth={8} pointerHeight={5} />
        <Text text={`${rulerDist.toFixed(2)} m`} fontSize={11} fontStyle="bold" fill="#FFFFFF" padding={5} />
      </Label>
    </Group>}
  </>;
}
