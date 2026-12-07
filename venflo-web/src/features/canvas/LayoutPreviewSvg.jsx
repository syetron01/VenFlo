/**
 * LayoutPreviewSvg — read-only floor plan drawn as inline SVG.
 *
 * The editor draws with Konva because it must be draggable; this is the
 * glanceable twin. It deliberately shares the *geometry* with the editor and
 * the compliance engine rather than re-deriving it: room outline, openings and
 * fixed structure come from `utils/venueGeometry`, and each item's symbol comes
 * from `resolveArtwork` — the same artwork catalogue the editor rasterises into
 * every table, chair and stage. Only the drawing is separate, so a round table
 * is a round table here too.
 *
 * Left out on purpose: grid, dimension lines, labels, handles, selection.
 * Coordinates are metres; the viewBox does the fitting.
 */

import { memo } from 'react';
import {
  outlinePoints, openingSegment, structurePolygons, footprintPoints,
} from '../../utils/venueGeometry';
import { resolveArtwork } from '../../utils/assetArtwork';
import { computeDynamicLayout, getDynamicAssetSpec, normalizeDynamicConfig } from './dynamicAssets';

const WALL = '#26323f';      /* the editor's wall slate */
const EXIT = 'var(--color-venflo-green)';
const FALLBACK_FILL = '#dba77c';
const FALLBACK_STROKE = '#b9824f';

const MAX_ITEMS = 160;       /* past this, specks are dropped, not drawn */
const TINY_AREA = 0.25;      /* m² — below this an item is a dot at card size */

const pointsAttr = (points) => points.map(([x, y]) => `${x},${y}`).join(' ');

function Item({ placement, assets }) {
  const asset = assets.find((a) => String(a.Asset_ID) === String(placement.AsstP_AssetID ?? placement.Asset_ID));
  const w = placement.AsstP_Width ?? asset?.Asset_Dimensions?.width ?? 1;
  const h = placement.AsstP_Height ?? asset?.Asset_Dimensions?.height ?? 1;
  const rotation = Number(placement.AsstP_Rotation) || 0;

  const cx = Number(placement.AsstP_X || 0) + w / 2;
  const cy = Number(placement.AsstP_Y || 0) + h / 2;
  const dynamic = getDynamicAssetSpec(asset);
  if (dynamic) {
    const scale = 25;
    const { table, chairs } = computeDynamicLayout(dynamic.kind, w * scale, h * scale, normalizeDynamicConfig(asset, placement.AsstP_Config));
    return (
      <g transform={`translate(${cx} ${cy}) rotate(${rotation}) translate(${-w / 2} ${-h / 2}) scale(${1 / scale})`}>
        {chairs.map((c, idx) => (
          <g key={idx} transform={`translate(${c.x} ${c.y}) rotate(${c.rotation})`}>
            <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} rx={2} fill="#E2E8F0" stroke="#64748B" strokeWidth={0.9} />
            <rect x={-c.w / 2} y={c.h / 2 - Math.max(2, c.h * 0.28)} width={c.w} height={Math.max(2, c.h * 0.28)} rx={1.5} fill="#475569" />
          </g>
        ))}
        {table.kind === 'round' || table.kind === 'oval'
          ? <ellipse cx={table.cx} cy={table.cy} rx={table.rx} ry={table.ry} fill="#F3E8D9" stroke={asset?.Asset_Color || '#8B5A2B'} strokeWidth={1.6} />
          : <rect x={table.x} y={table.y} width={table.w} height={table.h} rx={4} fill="#F3E8D9" stroke={asset?.Asset_Color || '#8B5A2B'} strokeWidth={1.6} />}
      </g>
    );
  }

  /* Same symbol the editor draws. `resolveArtwork` is pure — it reads the
     shared catalogue, not the DOM — so it is safe inside this component. */
  const artwork = resolveArtwork(asset || {});

  if (artwork?.src) {
    return (
      <g transform={`translate(${cx} ${cy}) rotate(${rotation})`}>
        <image
          href={artwork.src}
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          preserveAspectRatio="none"
        />
      </g>
    );
  }

  /* No catalogue entry: the spec's tan block, still at the real size and angle. */
  return (
    <polygon
      points={pointsAttr(footprintPoints({
        x: placement.AsstP_X, y: placement.AsstP_Y, w, h, rotation,
      }))}
      fill={FALLBACK_FILL}
      stroke={FALLBACK_STROKE}
      strokeWidth="0.03"
    />
  );
}

function LayoutPreviewSvg({
  geometry,
  placements = [],
  assets = [],
  status = 'ready',
  label = 'Layout preview',
}) {
  if (status === 'loading') {
    return (
      <div className="h-full w-full animate-pulse rounded-md bg-venflo-blue-tint/60" aria-hidden="true" />
    );
  }
  if (!geometry) return null;

  const width = Number(geometry?.width) || 20;
  const height = Number(geometry?.height) || 15;
  /* Just enough pad to stop the wall stroke clipping at the edge. */
  const pad = Math.max(width, height) * 0.025;
  const outline = outlinePoints(geometry);
  const structure = structurePolygons(geometry);

  /* 4.5% of the shorter side, with a floor so a small room still reads. */
  const wall = Math.max(Math.min(width, height) * 0.045, width * 0.006);

  const safePlacements = status === 'error' ? [] : placements;
  const drawable = safePlacements.length > MAX_ITEMS
    ? safePlacements.filter((p) => (Number(p.AsstP_Width) || 1) * (Number(p.AsstP_Height) || 1) >= TINY_AREA)
    : safePlacements;

  return (
    <svg
      viewBox={`${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2}`}
      preserveAspectRatio="xMidYMid meet"
      className="h-full w-full"
      role="img"
      aria-label={`${label}, ${width} by ${height} metres`}
      style={{ pointerEvents: 'none' }}
    >
      {/* White floor — the wall stroke sits over this */}
      <polygon points={pointsAttr(outline)} fill="#FFFFFF" />

      {/* Items, under the walls so the outline always reads */}
      {drawable.map((p) => (
        <Item key={p.AsstP_ID} placement={p} assets={assets} />
      ))}

      {/* Fixed structure: columns and partitions */}
      {structure.map((poly, i) => (
        <polygon
          key={`s${i}`}
          points={pointsAttr(poly)}
          fill={WALL}
          stroke={WALL}
          strokeWidth="0.02"
        />
      ))}

      {/* Walls — thick slate band with rounded corners */}
      <polygon
        points={pointsAttr(outline)}
        fill="none"
        stroke={WALL}
        strokeWidth={wall}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Windows — a thin bright rule breaking the wall band */}
      {(geometry?.windows || []).map((w, i) => {
        const seg = openingSegment(w, geometry);
        if (!seg) return null;
        const [x1, y1, x2, y2] = seg;
        return (
          <g key={`w${i}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FFFFFF" strokeWidth={wall * 1.35} />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={WALL} strokeWidth={wall * 0.3} />
          </g>
        );
      })}

      {/* Doors and exits — the wall is cut, then the leaf and its swing arc */}
      {(geometry?.doors || []).map((d, i) => {
        const seg = openingSegment(d, geometry);
        if (!seg) return null;
        const [x1, y1, x2, y2] = seg;
        const isExit = d.type === 'exit';
        const ink = isExit ? EXIT : WALL;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const span = Math.hypot(x2 - x1, y2 - y1) || wall;
        const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
        return (
          <g key={`d${i}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FFFFFF" strokeWidth={wall * 1.35} />
            <g transform={`rotate(${angle} ${mx} ${my})`}>
              <line x1={mx - span / 2} y1={my} x2={mx + span / 2} y2={my}
                    stroke={ink} strokeWidth={wall * 0.45} strokeLinecap="round" />
              <path
                d={`M${mx - span / 2},${my} L${mx - span / 2},${my - span}
                    A${span},${span} 0 0 1 ${mx + span / 2},${my}`}
                fill="none" stroke={ink} strokeWidth={wall * 0.18}
                strokeLinecap="round"
              />
            </g>
          </g>
        );
      })}
    </svg>
  );
}

export default memo(LayoutPreviewSvg);
