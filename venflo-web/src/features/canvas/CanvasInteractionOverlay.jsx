import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Rect } from 'react-konva';
import DragMeasureOverlay from './DragMeasureOverlay';
import AssetSnapGuidesOverlay from './AssetSnapGuidesOverlay';
import PlacementIndentationOverlay from './PlacementIndentationOverlay';

// The pointer-rate preview owns its React state. Updating a guide or marquee
// must not reconcile the assets, blueprint, catalog and properties panel.
export default function CanvasInteractionOverlay({ ref, width, height, room, placements, scale }) {
  const [preview, setPreview] = useState({ measure: null, snapGuides: null, marquee: null, placement: null });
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
      pending.current = { measure: null, snapGuides: null, marquee: null, placement: null };
      setPreview(pending.current);
    },
  }), []);
  useEffect(() => () => {
    if (frame.current != null) cancelAnimationFrame(frame.current);
  }, []);
  return <>
    {preview.marquee && <Rect {...preview.marquee} fill="rgba(26,43,109,0.08)" stroke="#1A2B6D" strokeWidth={1} strokeScaleEnabled={false} listening={false} />}
    {preview.placement && <PlacementIndentationOverlay placement={preview.placement} scale={scale} />}
    {preview.measure && <DragMeasureOverlay asset={preview.measure} width={width} height={height} room={room} placements={placements} scale={scale} />}
    {preview.snapGuides?.length > 0 && <AssetSnapGuidesOverlay guides={preview.snapGuides} scale={scale} />}
  </>;
}
