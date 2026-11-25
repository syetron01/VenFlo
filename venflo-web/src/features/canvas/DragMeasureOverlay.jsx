/**
 * DragMeasureOverlay — live dimensioning overlay shown while an asset is dragged.
 *
 * Renders (all in meters, at the blueprint scale):
 *  - Dashed guide lines from the asset's footprint edges to the venue walls,
 *    labelled with the clearance distance to each wall
 *  - Dashed lines to the two nearest other assets, labelled with the
 *    edge-to-edge (aisle) gap
 *  - A live position badge showing the asset's current (x, y)
 *
 * Rotation-aware: a turned asset is measured on its rotated footprint — the
 * bounding box to the walls, footprint-to-footprint for aisles — so the number
 * on screen is the number the rule engine will report. `rotation` follows the
 * same convention as the canvas: degrees clockwise about the footprint centre.
 *
 * All geometry is passed in meters (blueprint coordinates).
 */

import { memo, useMemo } from 'react';
import { Group, Line, Rect, Text } from 'react-konva';
import { venueBoundarySegments } from '../../utils/venueGeometry';

const C_GUIDE = '#E0A82E';   // wall guides (amber)
const C_ASSET = '#1A2B6D';   // asset-to-asset guides (navy)
const C_LABEL = '#6B7280';

function raySegmentHit(ox, oy, dx, dy, [ax, ay], [bx, by]) {
  const vx = bx - ax, vy = by - ay;
  const det = dx * vy - dy * vx;
  if (Math.abs(det) < 1e-9) return null;
  const t = ((ax - ox) * vy - (ay - oy) * vx) / det;
  const u = ((ax - ox) * dy - (ay - oy) * dx) / det;
  return t >= -1e-6 && u >= -1e-6 && u <= 1 + 1e-6 ? Math.max(0, t) : null;
}

function rayClearance(ox, oy, dx, dy, segments, fallback) {
  let best = Infinity;
  for (const seg of segments) {
    const t = raySegmentHit(ox, oy, dx, dy, seg[0], seg[1]);
    if (t !== null && t < best) best = t;
  }
  return Number.isFinite(best) ? best : fallback;
}

function rad(deg) {
  return ((deg || 0) * Math.PI) / 180;
}

function obbCorners(x, y, w, h, rotation) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const c = Math.cos(rad(rotation));
  const s = Math.sin(rad(rotation));
  const hw = w / 2;
  const hh = h / 2;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]
    .map(([dx, dy]) => [cx + dx * c - dy * s, cy + dx * s + dy * c]);
}

/** Axis-aligned aisle width, mirroring the engine's _rect_gap semantics. */
function axisGap(ax, ay, aw, ah, bx, by, bw, bh) {
  const gapX = Math.max(bx - (ax + aw), ax - (bx + bw));
  const gapY = Math.max(by - (ay + ah), ay - (by + bh));
  if (gapX > 0 && gapY <= 0) return gapX;
  if (gapY > 0 && gapX <= 0) return gapY;
  return null;
}

function pointSegDist(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const denom = abx * abx + aby * aby;
  const t = denom === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / denom));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function projectPoly(points, axis) {
  const dots = points.map(([px, py]) => px * axis[0] + py * axis[1]);
  return [Math.min(...dots), Math.max(...dots)];
}

function polysIntersect(pa, pb) {
  for (const poly of [pa, pb]) {
    for (let i = 0; i < poly.length; i += 1) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const axis = [-(y2 - y1), x2 - x1];
      const [a0, a1] = projectPoly(pa, axis);
      const [b0, b1] = projectPoly(pb, axis);
      if (a1 <= b0 || b1 <= a0) return false;
    }
  }
  return true;
}

function polyMinDistance(pa, pb) {
  if (polysIntersect(pa, pb)) return 0;
  let best = Infinity;
  for (const [poly, other] of [[pa, pb], [pb, pa]]) {
    for (const [px, py] of poly) {
      for (let i = 0; i < other.length; i += 1) {
        const [ax, ay] = other[i];
        const [bx, by] = other[(i + 1) % other.length];
        best = Math.min(best, pointSegDist(px, py, ax, ay, bx, by));
      }
    }
  }
  return best;
}

/** Passage width between two placements, rotations included; null = no aisle. */
function aisleGap(a, b) {
  const arot = Math.round(a.rotation || 0);
  const brot = Math.round(b.rotation || 0);
  if (arot % 180 === 0 && brot % 180 === 0) {
    return axisGap(a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h);
  }
  const d = polyMinDistance(
    obbCorners(a.x, a.y, a.w, a.h, a.rotation),
    obbCorners(b.x, b.y, b.w, b.h, b.rotation),
  );
  return d <= 1e-9 ? null : d;
}

/** Rotated bounding box of a placement, in metres: {x, y, w, h}. */
function rotatedBounds({ x, y, w, h, rotation }) {
  const c = Math.abs(Math.cos(rad(rotation)));
  const s = Math.abs(Math.sin(rad(rotation)));
  const bw = c * w + s * h;
  const bh = s * w + c * h;
  return { x: x + w / 2 - bw / 2, y: y + h / 2 - bh / 2, w: bw, h: bh };
}

function MLabel({ x, y, text, fill = C_LABEL, width = 56, bg = true }) {
  return (
    <Group x={x - width / 2} y={y - 8} listening={false}>
      {bg && <Rect width={width} height={14} fill="white" opacity={0.85} cornerRadius={3} perfectDrawEnabled={false} listening={false} />}
      <Text width={width} height={14} align="center" verticalAlign="middle" text={text} fontSize={9} fill={fill} fontStyle="bold" perfectDrawEnabled={false} listening={false} />
    </Group>
  );
}

function DragMeasureOverlay({ asset, width, height, room, placements = [], scale = 25 }) {
  const bb = rotatedBounds(asset);
  const bx = bb.x * scale;
  const by = bb.y * scale;
  const bw = bb.w * scale;
  const bh = bb.h * scale;
  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  const cxM = bb.x + bb.w / 2;
  const cyM = bb.y + bb.h / 2;
  const segments = useMemo(() => (room ? venueBoundarySegments(room) : []), [room]);
  const dLeft = segments.length ? rayClearance(bb.x, cyM, -1, 0, segments, bb.x) : bb.x;
  const dRight = segments.length ? rayClearance(bb.x + bb.w, cyM, 1, 0, segments, width - bb.x - bb.w) : width - bb.x - bb.w;
  const dTop = segments.length ? rayClearance(cxM, bb.y, 0, -1, segments, bb.y) : bb.y;
  const dBottom = segments.length ? rayClearance(cxM, bb.y + bb.h, 0, 1, segments, height - bb.y - bb.h) : height - bb.y - bb.h;

  /* Wall clearances — from the rotated bounding box edge to the nearest wall along each axis. */
  const walls = [
    { points: [bx - dLeft * scale, cy, bx, cy], value: dLeft, mx: bx - (dLeft * scale) / 2, my: cy },
    { points: [bx + bw, cy, bx + bw + dRight * scale, cy], value: dRight, mx: bx + bw + (dRight * scale) / 2, my: cy },
    { points: [cx, by - dTop * scale, cx, by], value: dTop, mx: cx, my: by - (dTop * scale) / 2 },
    { points: [cx, by + bh, cx, by + bh + dBottom * scale], value: dBottom, mx: cx, my: by + bh + (dBottom * scale) / 2 },
  ];

  /* Nearest other assets (footprint-to-footprint aisle gap) */
  // Maintain only the nearest two valid aisles. Once two are known, a more
  // distant placement cannot contribute a guide, so skip its polygon math.
  const neighbors = [];
  for (const p of placements) {
    if (String(p.id) === String(asset.id)) continue;
    const dx = (p.x + p.w / 2) * scale - cx;
    const dy = (p.y + p.h / 2) * scale - cy;
    const dist = dx * dx + dy * dy;
    if (neighbors.length === 2 && dist >= neighbors[1].dist) continue;
    const gap = aisleGap(asset, p);
    if (gap === null) continue;
    const neighbor = { p, gap, dist };
    if (!neighbors.length || dist >= neighbors[0].dist) neighbors.splice(1, 0, neighbor);
    else neighbors.unshift(neighbor);
    neighbors.length = Math.min(neighbors.length, 2);
  }

  return (
    <Group listening={false}>
      {/* Wall guide lines (dashed) + clearance labels */}
      {walls.map((w, i) => (
        <Group key={`wall${i}`} listening={false}>
          <Line points={w.points} stroke={C_GUIDE} strokeWidth={1} dash={[4, 4]} perfectDrawEnabled={false} listening={false} />
          <MLabel x={w.mx} y={w.my} text={`${Math.max(0, w.value).toFixed(2)}m`} fill="#B87A14" />
        </Group>
      ))}

      {/* Nearest-asset guide lines (dashed) + aisle gap labels */}
      {neighbors.map((n, i) => {
        const pcx = (n.p.x + n.p.w / 2) * scale;
        const pcy = (n.p.y + n.p.h / 2) * scale;
        return (
          <Group key={`nb${i}`} listening={false}>
            <Line points={[cx, cy, pcx, pcy]} stroke={C_ASSET} strokeWidth={1} dash={[4, 4]} perfectDrawEnabled={false} listening={false} />
            <MLabel x={(cx + pcx) / 2} y={(cy + pcy) / 2} text={`${n.gap.toFixed(2)}m`} fill={C_ASSET} />
          </Group>
        );
      })}

      {/* Live position badge — top-right of the dragged asset's bounding box */}
      <Group x={bx + bw + 6} y={by - 24} listening={false}>
        <Rect width={72} height={20} fill="white" stroke={C_ASSET} strokeWidth={1} cornerRadius={4} opacity={0.95} perfectDrawEnabled={false} listening={false} />
        <Text width={72} height={20} align="center" verticalAlign="middle"
          text={`(${asset.x.toFixed(2)}, ${asset.y.toFixed(2)})`} fontSize={9} fill={C_ASSET} fontStyle="bold" perfectDrawEnabled={false} listening={false} />
      </Group>

      {/* Live W × H readout while resizing an asset */}
      {asset.resizing && Number.isFinite(asset.w) && Number.isFinite(asset.h) && (
        <Group x={bx + bw + 6} y={by - 2} listening={false}>
          <Rect width={86} height={20} fill={C_ASSET} cornerRadius={4} opacity={0.95} perfectDrawEnabled={false} listening={false} />
          <Text width={86} height={20} align="center" verticalAlign="middle"
            text={`${asset.w.toFixed(2)} × ${asset.h.toFixed(2)} m`} fontSize={9} fill="white" fontStyle="bold" perfectDrawEnabled={false} listening={false} />
        </Group>
      )}
    </Group>
  );
}

export default memo(DragMeasureOverlay);
