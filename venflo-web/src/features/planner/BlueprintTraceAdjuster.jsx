import { useRef, useState } from 'react';
import { CaptureImg } from './captureUi';

export const ASSET_KIND_OPTIONS = [
  { value: 'round_table', label: 'Round Table', shape: 'circle', width: 1.5, height: 1.5 },
  { value: 'rect_table', label: 'Rectangular Table', shape: 'rect', width: 2.4, height: 0.9 },
  { value: 'stage', label: 'Stage Platform', shape: 'rect', width: 4.0, height: 3.0 },
  { value: 'chair', label: 'Folding Chair', shape: 'rect', width: 0.45, height: 0.45 },
  { value: 'booth', label: 'Exhibition Booth', shape: 'rect', width: 3.0, height: 3.0 },
  { value: 'registration', label: 'Registration Desk', shape: 'rect', width: 2.0, height: 0.6 },
  { value: 'buffet', label: 'Buffet Station', shape: 'rect', width: 3.0, height: 0.8 },
  { value: 'sofa', label: 'VIP Lounge Sofa', shape: 'rect', width: 2.0, height: 0.8 },
  { value: 'cocktail_table', label: 'Cocktail High Table', shape: 'circle', width: 0.8, height: 0.8 },
  { value: 'exit_sign', label: 'Emergency Exit Sign', shape: 'rect', width: 0.3, height: 0.2 },
  { value: 'fire_extinguisher', label: 'Fire Extinguisher', shape: 'circle', width: 0.4, height: 0.3 },
  { value: 'signage', label: 'Directional Signage', shape: 'rect', width: 0.3, height: 0.1 },
];

const KIND_META = Object.fromEntries(ASSET_KIND_OPTIONS.map((opt) => [opt.value, opt]));

function getBounds(draft) {
  const b = draft?.quality?.evidence?.plan_bounds;
  if (Array.isArray(b) && b.length === 4 && b[2] > b[0] && b[3] > b[1]) return b;
  return [40, 40, 960, 960];
}

function getNodesAndWalls(geometry) {
  const fp = geometry?.floorplan;
  if (fp?.nodes?.length && fp?.walls?.length) {
    return { mode: 'graph', nodes: fp.nodes, walls: fp.walls, openings: fp.openings || [] };
  }
  const pts = geometry?.boundary?.points || [];
  const nodes = pts.map(([x, y], i) => ({ id: `pt-${i}`, x, y }));
  const walls = nodes.map((n, i) => ({ id: `edge-${i}`, start: n.id, end: nodes[(i + 1) % nodes.length].id }));
  return { mode: 'polygon', nodes, walls, openings: [] };
}

export default function BlueprintTraceAdjuster({
  draft,
  geometry,
  detectedAssets,
  onGeometryChange,
  onAssetsChange,
  dirty,
  onReset,
}) {
  const svgRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [showOverlay, setShowOverlay] = useState(true);

  const bounds = getBounds(draft);
  const bw = bounds[2] - bounds[0];
  const bh = bounds[3] - bounds[1];
  const venueW = Math.max(1, Number(geometry?.width) || 1);
  const venueH = Math.max(1, Number(geometry?.height) || 1);

  const toOverlay = (x, y) => [
    bounds[0] + (x / venueW) * bw,
    bounds[1] + (y / venueH) * bh,
  ];

  const fromClientPoint = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ox = ((clientX - rect.left) / rect.width) * 1000;
    const oy = ((clientY - rect.top) / rect.height) * 1000;
    const vx = ((ox - bounds[0]) / bw) * venueW;
    const vy = ((oy - bounds[1]) / bh) * venueH;
    return [
      Math.round(Math.max(0, Math.min(venueW, vx)) * 100) / 100,
      Math.round(Math.max(0, Math.min(venueH, vy)) * 100) / 100,
    ];
  };

  const { mode, nodes, walls, openings } = getNodesAndWalls(geometry);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const imageWidth = draft?.width || 4;
  const imageHeight = draft?.height || 3;

  function moveNode(nodeId, vx, vy) {
    if (mode === 'graph') {
      const nextNodes = geometry.floorplan.nodes.map((n) => (n.id === nodeId ? { ...n, x: vx, y: vy } : n));
      onGeometryChange({
        ...geometry,
        floorplan: { ...geometry.floorplan, nodes: nextNodes },
      });
    } else {
      const idx = Number(String(nodeId).replace('pt-', ''));
      const nextPoints = (geometry.boundary?.points || []).map((pt, i) => (i === idx ? [vx, vy] : pt));
      onGeometryChange({
        ...geometry,
        boundary: { ...geometry.boundary, points: nextPoints },
      });
    }
  }

  function moveAsset(assetId, vx, vy) {
    onAssetsChange(
      detectedAssets.map((a) => (a.id === assetId ? { ...a, x: vx, y: vy } : a)),
    );
  }

  function handlePointerMove(event) {
    if (!drag) return;
    const pt = fromClientPoint(event.clientX, event.clientY);
    if (!pt) return;
    if (drag.type === 'node') moveNode(drag.id, pt[0], pt[1]);
    else if (drag.type === 'asset') moveAsset(drag.id, pt[0], pt[1]);
  }

  function handlePointerUp(event) {
    if (!drag) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore if capture was already released
    }
    setDrag(null);
  }

  function startDrag(event, type, id) {
    event.stopPropagation();
    try {
      svgRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / fallback
    }
    if (type === 'asset') setSelectedAssetId(id);
    setDrag({ type, id });
  }

  function updateAsset(assetId, patch) {
    onAssetsChange(detectedAssets.map((a) => (a.id === assetId ? { ...a, ...patch } : a)));
  }

  function removeAsset(assetId) {
    onAssetsChange(detectedAssets.filter((a) => a.id !== assetId));
    if (selectedAssetId === assetId) setSelectedAssetId(null);
  }

  const selectedAsset = detectedAssets.find((a) => a.id === selectedAssetId) || null;

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-venflo-border bg-white" aria-label="Interactive blueprint trace">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-venflo-border px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-venflo-text">Traced points &amp; detected assets</h2>
          <p className="text-xs text-venflo-text-soft">
            Drag any teal corner point or purple asset directly on your photo to adjust before opening the editor.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {dirty && (
            <button
              type="button"
              onClick={onReset}
              className="rounded-md border border-venflo-border px-2.5 py-1 text-xs font-semibold text-venflo-text hover:bg-venflo-gray-50"
            >
              Reset adjustments
            </button>
          )}
          <label className="flex items-center gap-1.5 text-xs font-semibold text-venflo-blue">
            <input
              type="checkbox"
              checked={showOverlay}
              onChange={(e) => setShowOverlay(e.target.checked)}
              className="accent-venflo-blue"
            />
            Show trace
          </label>
        </div>
      </div>

      <div className="overflow-auto bg-[#F8FAFC] p-3">
        <div className="relative mx-auto w-full select-none" style={{ aspectRatio: `${imageWidth} / ${imageHeight}` }}>
          <CaptureImg url={draft.image_url} alt="Uploaded blueprint" className="absolute inset-0 h-full w-full object-fill" />
          {showOverlay && (
            <svg
              ref={svgRef}
              data-testid="interactive-trace-overlay"
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={() => setSelectedAssetId(null)}
              className="absolute inset-0 h-full w-full touch-none"
            >
              {/* Walls */}
              {walls.map((wall) => {
                const a = nodeMap.get(wall.start);
                const b = nodeMap.get(wall.end);
                if (!a || !b) return null;
                const [x1, y1] = toOverlay(a.x, a.y);
                const [x2, y2] = toOverlay(b.x, b.y);
                return (
                  <line
                    key={wall.id}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#0C9DAB"
                    strokeWidth="3.5"
                    strokeDasharray={wall.kind === 'movable' ? '8 5' : undefined}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}

              {/* Openings (doors / windows) */}
              {openings.map((op) => {
                const host = walls.find((w) => w.id === op.wall_id);
                if (!host) return null;
                const a = nodeMap.get(host.start);
                const b = nodeMap.get(host.end);
                if (!a || !b) return null;
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                if (len < 0.01) return null;
                const pos = Number(op.position) || 0;
                const half = (Number(op.width) || 0.9) / 2;
                const t1 = Math.max(0, Math.min(1, (pos - half) / len));
                const t2 = Math.max(0, Math.min(1, (pos + half) / len));
                const [x1, y1] = toOverlay(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
                const [x2, y2] = toOverlay(a.x + (b.x - a.x) * t2, a.y + (b.y - a.y) * t2);
                const color = op.kind === 'door' ? '#D97706' : op.kind === 'window' ? '#0284C7' : '#10B981';
                return (
                  <line
                    key={op.id}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={color}
                    strokeWidth="6"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}

              {/* Detected Assets */}
              {detectedAssets.map((asset) => {
                const [cx, cy] = toOverlay(asset.x, asset.y);
                const rx = Math.max(12, ((asset.width / venueW) * bw) / 2);
                const ry = Math.max(12, ((asset.height / venueH) * bh) / 2);
                const meta = KIND_META[asset.kind] || { shape: 'rect' };
                const isSelected = selectedAssetId === asset.id;
                return (
                  <g
                    key={asset.id}
                    data-testid={`trace-asset-${asset.id}`}
                    transform={`translate(${cx}, ${cy}) rotate(${asset.rotation || 0})`}
                    onPointerDown={(e) => startDrag(e, 'asset', asset.id)}
                    onClick={(e) => { e.stopPropagation(); setSelectedAssetId(asset.id); }}
                    className="cursor-grab active:cursor-grabbing"
                    role="button"
                    tabIndex={0}
                    aria-label={`Adjust asset ${asset.label}`}
                  >
                    {meta.shape === 'circle' ? (
                      <ellipse
                        rx={rx}
                        ry={ry}
                        fill={isSelected ? 'rgba(26, 43, 109, 0.32)' : 'rgba(79, 70, 229, 0.22)'}
                        stroke={isSelected ? '#1A2B6D' : '#4F46E5'}
                        strokeWidth={isSelected ? '3' : '2'}
                        vectorEffect="non-scaling-stroke"
                      />
                    ) : (
                      <rect
                        x={-rx}
                        y={-ry}
                        width={rx * 2}
                        height={ry * 2}
                        rx="4"
                        fill={isSelected ? 'rgba(26, 43, 109, 0.32)' : 'rgba(79, 70, 229, 0.22)'}
                        stroke={isSelected ? '#1A2B6D' : '#4F46E5'}
                        strokeWidth={isSelected ? '3' : '2'}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <text
                      x="0"
                      y="4"
                      textAnchor="middle"
                      fill="#1E1B4B"
                      fontSize="18"
                      fontWeight="700"
                      className="pointer-events-none select-none"
                    >
                      {asset.label}
                    </text>
                  </g>
                );
              })}

              {/* Draggable Wall Corner Points */}
              {nodes.map((node, index) => {
                const [nx, ny] = toOverlay(node.x, node.y);
                const isDragging = drag?.type === 'node' && drag.id === node.id;
                return (
                  <g
                    key={node.id}
                    data-testid={`trace-point-${node.id}`}
                    onPointerDown={(e) => startDrag(e, 'node', node.id)}
                    className="cursor-move"
                    role="button"
                    tabIndex={0}
                    aria-label={`Drag corner point ${index + 1}`}
                    onKeyDown={(e) => {
                      const step = 0.2;
                      if (e.key === 'ArrowLeft') { e.preventDefault(); moveNode(node.id, Math.max(0, +(node.x - step).toFixed(2)), node.y); }
                      if (e.key === 'ArrowRight') { e.preventDefault(); moveNode(node.id, Math.min(venueW, +(node.x + step).toFixed(2)), node.y); }
                      if (e.key === 'ArrowUp') { e.preventDefault(); moveNode(node.id, node.x, Math.max(0, +(node.y - step).toFixed(2))); }
                      if (e.key === 'ArrowDown') { e.preventDefault(); moveNode(node.id, node.x, Math.min(venueH, +(node.y + step).toFixed(2))); }
                    }}
                  >
                    <circle cx={nx} cy={ny} r="22" fill="transparent" />
                    <circle
                      cx={nx}
                      cy={ny}
                      r={isDragging ? '13' : '10'}
                      fill={isDragging ? '#1A2B6D' : '#0C9DAB'}
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 border-t border-venflo-border px-4 py-2.5 text-xs text-venflo-text-soft">
        <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full bg-[#0C9DAB]" /> Corner points &amp; walls</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full bg-[#D97706]" /> Doors</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full bg-[#0284C7]" /> Windows</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-sm bg-[#4F46E5]" /> Detected assets ({detectedAssets.length})</span>
      </div>

      {/* Quick asset bar if assets were detected */}
      {detectedAssets.length > 0 && (
        <div className="border-t border-venflo-border bg-white px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-venflo-text">Detected assets ({detectedAssets.length})</span>
            {selectedAsset && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Asset type"
                  value={selectedAsset.kind}
                  onChange={(e) => {
                    const nextMeta = KIND_META[e.target.value];
                    updateAsset(selectedAsset.id, {
                      kind: e.target.value,
                      width: nextMeta?.width ?? selectedAsset.width,
                      height: nextMeta?.height ?? selectedAsset.height,
                      asset_id: undefined,
                    });
                  }}
                  className="rounded border border-venflo-border bg-white px-2 py-1 text-xs text-venflo-text"
                >
                  {ASSET_KIND_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => updateAsset(selectedAsset.id, { rotation: ((selectedAsset.rotation || 0) + 90) % 360 })}
                  className="rounded border border-venflo-border px-2 py-1 font-semibold text-venflo-text hover:bg-venflo-gray-50"
                >
                  Rotate 90°
                </button>
                <button
                  type="button"
                  onClick={() => removeAsset(selectedAsset.id)}
                  className="rounded border border-venflo-red/30 px-2 py-1 font-semibold text-venflo-red hover:bg-venflo-red-tint"
                >
                  Remove
                </button>
              </div>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {detectedAssets.map((asset) => {
              const active = selectedAssetId === asset.id;
              return (
                <div
                  key={asset.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                    active ? 'border-venflo-blue bg-venflo-navy-tint font-semibold text-venflo-blue' : 'border-venflo-border bg-venflo-gray-50 text-venflo-text'
                  }`}
                >
                  <button type="button" onClick={() => setSelectedAssetId(asset.id)} className="focus:outline-none">
                    {asset.label}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${asset.label}`}
                    onClick={() => removeAsset(asset.id)}
                    className="ml-0.5 rounded-full px-1 text-venflo-text-soft hover:bg-venflo-red-tint hover:text-venflo-red"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
