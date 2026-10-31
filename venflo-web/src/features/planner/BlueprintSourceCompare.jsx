import { useState } from 'react';
import LayoutPreview from '../canvas/LayoutPreview';
import { CaptureImg } from './captureUi';

function projectedWalls(geometry, bounds) {
  if (!bounds || !geometry?.width || !geometry?.height) return [];
  const map = ([x, y]) => [bounds[0] + x / geometry.width * (bounds[2] - bounds[0]),
    bounds[1] + y / geometry.height * (bounds[3] - bounds[1])];
  const graph = geometry.floorplan;
  if (graph?.nodes?.length && graph?.walls?.length) {
    const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
    return graph.walls.flatMap((wall) => {
      const a = nodes.get(wall.start), b = nodes.get(wall.end);
      return a && b ? [{ id: wall.id, start: map([a.x, a.y]), end: map([b.x, b.y]) }] : [];
    });
  }
  const points = geometry.boundary?.points || [];
  return points.map((point, index) => ({ id: `edge-${index}`, start: map(point), end: map(points[(index + 1) % points.length]) }));
}

export default function BlueprintSourceCompare({ draft }) {
  const [showOverlay, setShowOverlay] = useState(true);
  const [opacity, setOpacity] = useState(75);
  const geometry = draft.geometry;
  const quality = draft.quality || {};
  const evidence = quality.evidence || {};
  const bounds = evidence.plan_bounds;
  const walls = projectedWalls(geometry, bounds);
  const missing = new Set((quality.missing_room_names || []).map((name) => name.toLowerCase()));
  const showOpeningCandidates = (quality.warnings || []).some((warning) => warning.code === 'openings_to_verify');
  const imageWidth = draft.width || 4;
  const imageHeight = draft.height || 3;

  return <div className="grid gap-3 lg:grid-cols-2" aria-label="Compare source blueprint and generated draft">
    <section className="min-w-0 overflow-hidden rounded-xl border border-venflo-border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-venflo-border px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-venflo-text">Source drawing</h2>
          <p className="text-xs text-venflo-text-soft">Check every wall, room and opening against this image.</p>
        </div>
        {walls.length > 0 && <label className="flex items-center gap-2 text-xs font-semibold text-venflo-blue">
          <input type="checkbox" checked={showOverlay} onChange={(event) => setShowOverlay(event.target.checked)}
            className="accent-venflo-blue" /> Show traced walls
        </label>}
      </div>
      <div className="overflow-auto bg-white p-3">
        <div className="relative mx-auto w-full" style={{ aspectRatio: `${imageWidth} / ${imageHeight}` }}>
          <CaptureImg url={draft.image_url} alt="Prepared source blueprint" className="absolute inset-0 h-full w-full object-fill" />
          {showOverlay && walls.length > 0 && <svg data-testid="source-wall-overlay" aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none"
            style={{ opacity: opacity / 100 }}>
            {walls.map((wall) => <line key={wall.id} x1={wall.start[0]} y1={wall.start[1]}
              x2={wall.end[0]} y2={wall.end[1]} stroke="#0C9DAB" strokeWidth="3" vectorEffect="non-scaling-stroke" />)}
            {(evidence.rooms || []).filter((room) => missing.has(room.name.toLowerCase())).map((room, index) =>
              <rect key={`${room.name}-${index}`} x={room.box[0]} y={room.box[1]}
                width={room.box[2] - room.box[0]} height={room.box[3] - room.box[1]}
                fill="rgba(224,168,46,.18)" stroke="#B47C0A" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
            {showOpeningCandidates && (evidence.openings || []).map((opening, index) =>
              <rect key={`opening-${index}`} x={opening.box[0]} y={opening.box[1]}
                width={opening.box[2] - opening.box[0]} height={opening.box[3] - opening.box[1]}
                fill="none" stroke="#B47C0A" strokeDasharray="4 3" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
          </svg>}
        </div>
      </div>
      {walls.length > 0 && <div className="flex flex-wrap items-center gap-3 border-t border-venflo-border px-4 py-2.5 text-xs text-venflo-text-soft">
        <span><span className="mr-1 font-bold text-[#0C9DAB]">Teal</span> draft walls</span>
        {!!missing.size && <span><span className="mr-1 font-bold text-[#9A6B00]">Amber</span> source labels missing from the draft</span>}
        {showOpeningCandidates && <span><span className="mr-1 font-bold text-[#9A6B00]">Dashed amber</span> source opening candidates to verify</span>}
        <label className="ml-auto flex items-center gap-2">Overlay opacity
          <input aria-label="Overlay opacity" type="range" min="20" max="100" value={opacity}
            onChange={(event) => setOpacity(Number(event.target.value))} disabled={!showOverlay} />
        </label>
      </div>}
      {walls.length > 0 && <p className="px-4 pb-3 text-[11px] text-venflo-text-soft">Alignment is approximate. Confirm wall positions against the source before approval.</p>}
      {!walls.length && <p className="border-t border-venflo-border px-4 py-3 text-xs text-venflo-text-soft">Automatic alignment was unavailable. Compare the source and draft side by side.</p>}
    </section>
    <section className="min-w-0 overflow-hidden rounded-xl border border-venflo-border bg-white">
      <div className="border-b border-venflo-border px-4 py-3">
        <h2 className="text-sm font-bold text-venflo-text">Generated draft</h2>
        <p className="text-xs text-venflo-text-soft">This is the geometry the project will use after approval.</p>
      </div>
      <LayoutPreview venue={geometry} maxHeight={500} />
    </section>
  </div>;
}
