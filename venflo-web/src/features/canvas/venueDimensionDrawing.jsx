import React from 'react';
import { Group, Line, Text } from 'react-konva';
import { wallEnds, interiorArcNodeSet } from './floorplanTools';
import { cornerAngle, ringBounds } from './floorplanInteraction';
import { CANVAS_SCALE } from './canvasScale';

const SCALE = CANVAS_SCALE;
const BLUE = '#3366D7';
const DARK_BLUE = '#1D4ED8';
const DIM_GRAY = '#475569';
const LINE_GRAY = '#8B98A9';

/**
 * Renders pure dimension value text without any surrounding shape/box.
 * Displays value directly along or beside the dimension line, rotated to match orientation.
 */
export function DimensionValue({
  x,
  y,
  text,
  rotation = 0,
  fontSize = 11,
  k = 1,
  variant = 'primary',
}) {
  const isPrimary = variant === 'primary';
  const textColor = isPrimary ? DARK_BLUE : DIM_GRAY;
  const w = text.length * fontSize * 0.72 + 8 * k;

  return (
    <Group x={x} y={y} rotation={rotation} listening={false}>
      <Text
        x={-w / 2}
        y={-fontSize / 2}
        width={w}
        align="center"
        text={text}
        fontSize={fontSize}
        fontStyle="bold"
        fill={textColor}
      />
    </Group>
  );
}

// Alias for backward compatibility
export const DimensionBadge = DimensionValue;

/**
 * Corner angle dimension that reflects the angle between incident edges.
 * Displays pure degree text without any shape or container box.
 * For small angles (< 60°), places the text outside the vertex with a dashed leader line.
 */
export function CornerAngleDimension({ ring, index, k }) {
  const n = ring.length;
  if (n < 3) return null;
  const p = ring[index];
  const prev = ring[(index - 1 + n) % n];
  const next = ring[(index + 1) % n];

  const u = [prev[0] - p[0], prev[1] - p[1]];
  const v = [next[0] - p[0], next[1] - p[1]];
  const lenU = Math.hypot(u[0], u[1]);
  const lenV = Math.hypot(v[0], v[1]);
  if (lenU < 1e-4 || lenV < 1e-4) return null;

  const hatU = [u[0] / lenU, u[1] / lenU];
  const hatV = [v[0] / lenV, v[1] / lenV];

  const theta = cornerAngle(ring, index);
  if (!Number.isFinite(theta)) return null;

  const px = p[0] * SCALE;
  const py = p[1] * SCALE;

  // Bisector calculation
  const b = [hatU[0] + hatV[0], hatU[1] + hatV[1]];
  const lenB = Math.hypot(b[0], b[1]);
  const hatB = lenB > 1e-4 ? [b[0] / lenB, b[1] / lenB] : [-hatU[1], hatU[0]];
  // If reflex angle (> 180), use interior side or normalized small angle
  const displayTheta = theta > 180 ? 360 - theta : theta;
  const intB = theta > 180 ? [-hatB[0], -hatB[1]] : hatB;

  const bisectorAngle = (Math.atan2(intB[1], intB[0]) * 180) / Math.PI;
  let textAngle = bisectorAngle + 90;
  if (textAngle > 90) textAngle -= 180;
  if (textAngle <= -90) textAngle += 180;

  const font = 10 * k;
  const text = `${displayTheta.toFixed(1)}°`;

  const maxArc = Math.min(22 * k, lenU * SCALE * 0.4, lenV * SCALE * 0.4);
  const arcR = Math.max(12 * k, maxArc);

  const angU = Math.atan2(hatU[1], hatU[0]);
  const angV = Math.atan2(hatV[1], hatV[0]);
  let diff = angV - angU;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  const cross = hatU[0] * hatV[1] - hatU[1] * hatV[0];
  if (theta > 180 && cross <= 0) {
    if (diff > 0) diff -= 2 * Math.PI;
  } else if (theta <= 180 && cross > 0) {
    if (diff < 0) diff += 2 * Math.PI;
  }

  const isRightAngle = Math.abs(displayTheta - 90) < 1.0;
  let arcElement = null;

  if (isRightAngle) {
    const s = Math.min(12 * k, arcR);
    arcElement = (
      <Line
        points={[
          px + hatU[0] * s, py + hatU[1] * s,
          px + (hatU[0] + hatV[0]) * s, py + (hatU[1] + hatV[1]) * s,
          px + hatV[0] * s, py + hatV[1] * s,
        ]}
        stroke={BLUE}
        strokeWidth={1.2 * k}
        listening={false}
      />
    );
  } else {
    const steps = Math.max(6, Math.min(12, Math.round(displayTheta / 15)));
    const arcPoints = [];
    for (let i = 0; i <= steps; i++) {
      const a = angU + diff * (i / steps);
      arcPoints.push(px + arcR * Math.cos(a), py + arcR * Math.sin(a));
    }
    arcElement = (
      <Line
        points={arcPoints}
        stroke={BLUE}
        strokeWidth={1.2 * k}
        dash={[3 * k, 2 * k]}
        listening={false}
      />
    );
  }

  const isSmallAngle = displayTheta < 60;
  let textX;
  let textY;
  let leader = null;

  if (isSmallAngle) {
    // For small angles, position outside along the reverse bisector
    const standoff = 24 * k;
    textX = px - intB[0] * standoff;
    textY = py - intB[1] * standoff;
    leader = (
      <Line
        points={[px, py, textX, textY]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
        dash={[2 * k, 2 * k]}
        listening={false}
      />
    );
  } else {
    // For normal/wide angles, position inside cleanly past vertex
    const minWallClearance = (12 * k) / Math.sin((displayTheta * Math.PI) / 360);
    const standoff = Math.max(26 * k, minWallClearance);
    textX = px + intB[0] * standoff;
    textY = py + intB[1] * standoff;
  }

  return (
    <Group key={`corner-angle-${index}`} listening={false}>
      {leader}
      {arcElement}
      <DimensionValue
        x={textX}
        y={textY}
        text={text}
        rotation={textAngle}
        fontSize={font}
        k={k}
        variant="primary"
      />
    </Group>
  );
}

/**
 * Wall dimension line with witness lines and perpendicular tick marks.
 * Displays pure value (e.g. "29.35 m") placed parallel to the line, without any shape.
 */
export function WallDimension({ wall, graph, faces, k, openings = [] }) {
  const [a, b] = wallEnds(graph, wall);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (!len || len < 1e-4) return null;

  const u = [dx / len, dy / len];
  let n = [-u[1], u[0]];

  const face = faces.find((f) => f.walls.some((w) => w.id === wall.id));
  if (face) {
    const bounds = ringBounds(face.ring);
    const center = [bounds.x + bounds.w / 2, bounds.y + bounds.h / 2];
    const mid = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    const toMid = [mid[0] - center[0], mid[1] - center[1]];
    if (toMid[0] * n[0] + toMid[1] * n[1] < 0) {
      n = [-n[0], -n[1]];
    }
  }

  const rawAngle = (Math.atan2(u[1], u[0]) * 180) / Math.PI;

  let textAngle = rawAngle;
  if (textAngle > 90) textAngle -= 180;
  if (textAngle <= -90) textAngle += 180;

  const dOffset = 24 * k;
  const aPx = [a.x * SCALE, a.y * SCALE];
  const bPx = [b.x * SCALE, b.y * SCALE];

  const da = [aPx[0] + n[0] * dOffset, aPx[1] + n[1] * dOffset];
  const db = [bPx[0] + n[0] * dOffset, bPx[1] + n[1] * dOffset];
  const midDim = [(da[0] + db[0]) / 2, (da[1] + db[1]) / 2];
  // Float text just outside the dimension line (away from wall)
  const textPos = [midDim[0] + n[0] * 7 * k, midDim[1] + n[1] * 7 * k];

  // Perpendicular ticks at ends
  const tickVec = [n[0] * 3.5 * k, n[1] * 3.5 * k];
  const wallOpenings = openings
    .filter((o) => o.wall_id === wall.id)
    .map((op) => ({
      id: op.id,
      p1: Math.max(0, op.position - op.width / 2),
      p2: Math.min(len, op.position + op.width / 2),
    }))
    .filter((op) => op.p2 > op.p1)
    .sort((x, y) => x.p1 - y.p1);

  const segments = [];
  if (wallOpenings.length > 0) {
    let cursor = 0;
    for (const op of wallOpenings) {
      if (op.p1 - cursor > 0.05) {
        segments.push({ key: `gap-${cursor.toFixed(3)}`, start: cursor, end: op.p1, kind: 'wall' });
      }
      if (op.p2 - op.p1 > 0.05) {
        segments.push({ key: `op-${op.id}`, start: op.p1, end: op.p2, kind: 'opening' });
      }
      cursor = Math.max(cursor, op.p2);
    }
    if (len - cursor > 0.05) {
      segments.push({ key: `gap-end-${cursor.toFixed(3)}`, start: cursor, end: len, kind: 'wall' });
    }
  }

  const font = 11 * k;
  const text = `${len.toFixed(2)} m`;

  return (
    <Group key={`wall-dim-${wall.id}`} listening={false}>
      {/* Witness lines from wall corners to dimension line */}
      <Line
        points={[
          aPx[0] + n[0] * 3 * k, aPx[1] + n[1] * 3 * k,
          da[0] + n[0] * 2 * k, da[1] + n[1] * 2 * k,
        ]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />
      <Line
        points={[
          bPx[0] + n[0] * 3 * k, bPx[1] + n[1] * 3 * k,
          db[0] + n[0] * 2 * k, db[1] + n[1] * 2 * k,
        ]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />

      {/* Main dimension line */}
      <Line
        points={[da[0], da[1], db[0], db[1]]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />

      {/* Perpendicular ticks at wall ends */}
      <Line
        points={[da[0] - tickVec[0], da[1] - tickVec[1], da[0] + tickVec[0], da[1] + tickVec[1]]}
        stroke={BLUE}
        strokeWidth={1.4 * k}
      />
      <Line
        points={[db[0] - tickVec[0], db[1] - tickVec[1], db[0] + tickVec[0], db[1] + tickVec[1]]}
        stroke={BLUE}
        strokeWidth={1.4 * k}
      />

      {/* Sub-ticks for openings on this wall */}
      {wallOpenings.map((op) => {
        const pt1 = [aPx[0] + u[0] * op.p1 * SCALE + n[0] * dOffset, aPx[1] + u[1] * op.p1 * SCALE + n[1] * dOffset];
        const pt2 = [aPx[0] + u[0] * op.p2 * SCALE + n[0] * dOffset, aPx[1] + u[1] * op.p2 * SCALE + n[1] * dOffset];
        return (
          <Group key={`op-ticks-${op.id}`}>
            <Line
              points={[pt1[0] - tickVec[0] * 0.8, pt1[1] - tickVec[1] * 0.8, pt1[0] + tickVec[0] * 0.8, pt1[1] + tickVec[1] * 0.8]}
              stroke="#64748B"
              strokeWidth={1.2 * k}
            />
            <Line
              points={[pt2[0] - tickVec[0] * 0.8, pt2[1] - tickVec[1] * 0.8, pt2[0] + tickVec[0] * 0.8, pt2[1] + tickVec[1] * 0.8]}
              stroke="#64748B"
              strokeWidth={1.2 * k}
            />
          </Group>
        );
      })}

      {segments.length > 0 &&
        segments.map((seg) => {
          const segLen = seg.end - seg.start;
          const midM = (seg.start + seg.end) / 2;
          const segPx = segLen * SCALE;
          const segFont = segPx < 28 * k ? 8.5 * k : seg.kind === 'opening' ? 10 * k : 9.5 * k;
          const segPos = [
            aPx[0] + u[0] * midM * SCALE + n[0] * (dOffset + 7 * k),
            aPx[1] + u[1] * midM * SCALE + n[1] * (dOffset + 7 * k),
          ];
          return (
            <DimensionValue
              key={seg.key}
              x={segPos[0]}
              y={segPos[1]}
              text={`${segLen.toFixed(2)} m`}
              rotation={textAngle}
              fontSize={segFont}
              k={k}
              variant={seg.kind === 'opening' ? 'primary' : 'secondary'}
            />
          );
        })}

      <DimensionValue
        x={segments.length > 0 ? midDim[0] + n[0] * 18 * k : textPos[0]}
        y={segments.length > 0 ? midDim[1] + n[1] * 18 * k : textPos[1]}
        text={text}
        rotation={textAngle}
        fontSize={font}
        k={k}
        variant="primary"
      />
    </Group>
  );
}

/**
 * Door & Opening dimension system:
 * Shows opening clear span and clearance to both wall ends,
 * all aligned to the angle of the wall and displayed as pure values without any shape.
 */
export function OpeningDimension({ opening, shown, faces, k }) {
  const wall = shown?.walls.find((w) => w.id === opening.wall_id);
  if (!wall) return null;
  const [a, b] = wallEnds(shown, wall);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!len || len < 1e-4) return null;

  const u = [(b.x - a.x) / len, (b.y - a.y) / len];
  let n = [-u[1], u[0]];

  const face = faces.find((f) => f.walls.some((w) => w.id === wall.id));
  if (face) {
    const bounds = ringBounds(face.ring);
    const center = [bounds.x + bounds.w / 2, bounds.y + bounds.h / 2];
    const mid = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    const toMid = [mid[0] - center[0], mid[1] - center[1]];
    if (toMid[0] * n[0] + toMid[1] * n[1] < 0) {
      n = [-n[0], -n[1]];
    }
  }

  const rawAngle = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
  let textAngle = rawAngle;
  if (textAngle > 90) textAngle -= 180;
  if (textAngle <= -90) textAngle += 180;

  // Inner dimension line for opening segments
  const dDim = 22 * k;
  // Outer dimension line for total wall length (just like architectural example)
  const dOuter = 38 * k;

  const aPx = [a.x * SCALE, a.y * SCALE];
  const bPx = [b.x * SCALE, b.y * SCALE];

  const pos = opening.position;
  const w = opening.width;
  const s1 = Math.max(0, pos - w / 2);
  const s2 = Math.min(len, pos + w / 2);

  const dStart = [aPx[0] + n[0] * dDim, aPx[1] + n[1] * dDim];
  const dEnd = [bPx[0] + n[0] * dDim, bPx[1] + n[1] * dDim];
  const dOp1 = [aPx[0] + u[0] * s1 * SCALE + n[0] * dDim, aPx[1] + u[1] * s1 * SCALE + n[1] * dDim];
  const dOp2 = [aPx[0] + u[0] * s2 * SCALE + n[0] * dDim, aPx[1] + u[1] * s2 * SCALE + n[1] * dDim];
  const dOpMid = [aPx[0] + u[0] * pos * SCALE + n[0] * dDim, aPx[1] + u[1] * pos * SCALE + n[1] * dDim];

  const tickVec = [n[0] * 3.5 * k, n[1] * 3.5 * k];

  const leftDist = s1;
  const rightDist = len - s2;

  const font = 11 * k;
  const subFont = 10 * k;

  // Outer line endpoints
  const outA = [aPx[0] + n[0] * dOuter, aPx[1] + n[1] * dOuter];
  const outB = [bPx[0] + n[0] * dOuter, bPx[1] + n[1] * dOuter];
  const outMid = [(outA[0] + outB[0]) / 2, (outA[1] + outB[1]) / 2];

  return (
    <Group key={`opening-dims-${opening.id}`} listening={false}>
      {/* Witness lines extending to outer dimension line */}
      <Line
        points={[
          aPx[0] + n[0] * 3 * k, aPx[1] + n[1] * 3 * k,
          outA[0] + n[0] * 2 * k, outA[1] + n[1] * 2 * k,
        ]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />
      <Line
        points={[
          bPx[0] + n[0] * 3 * k, bPx[1] + n[1] * 3 * k,
          outB[0] + n[0] * 2 * k, outB[1] + n[1] * 2 * k,
        ]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />
      {/* Witness lines for opening aperture */}
      <Line
        points={[
          aPx[0] + u[0] * s1 * SCALE + n[0] * 3 * k, aPx[1] + u[1] * s1 * SCALE + n[1] * 3 * k,
          dOp1[0] + n[0] * 2 * k, dOp1[1] + n[1] * 2 * k,
        ]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />
      <Line
        points={[
          aPx[0] + u[0] * s2 * SCALE + n[0] * 3 * k, aPx[1] + u[1] * s2 * SCALE + n[1] * 3 * k,
          dOp2[0] + n[0] * 2 * k, dOp2[1] + n[1] * 2 * k,
        ]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />

      {/* Inner segmented dimension line */}
      <Line
        points={[dStart[0], dStart[1], dEnd[0], dEnd[1]]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />

      {/* Ticks on inner line */}
      {[dStart, dOp1, dOp2, dEnd].map((pt, idx) => (
        <Line
          key={`tick-${idx}`}
          points={[pt[0] - tickVec[0], pt[1] - tickVec[1], pt[0] + tickVec[0], pt[1] + tickVec[1]]}
          stroke={idx === 1 || idx === 2 ? BLUE : '#64748B'}
          strokeWidth={1.4 * k}
        />
      ))}

      {/* Left clearance value */}
      {leftDist > 0.05 && (
        <DimensionValue
          x={(dStart[0] + dOp1[0]) / 2 + n[0] * 6 * k}
          y={(dStart[1] + dOp1[1]) / 2 + n[1] * 6 * k}
          text={`${leftDist.toFixed(2)} m`}
          rotation={textAngle}
          fontSize={subFont}
          k={k}
          variant="secondary"
        />
      )}

      {/* Opening width value */}
      <DimensionValue
        x={dOpMid[0] + n[0] * 6 * k}
        y={dOpMid[1] + n[1] * 6 * k}
        text={`${w.toFixed(2)} m`}
        rotation={textAngle}
        fontSize={font}
        k={k}
        variant="primary"
      />

      {/* Right clearance value */}
      {rightDist > 0.05 && (
        <DimensionValue
          x={(dOp2[0] + dEnd[0]) / 2 + n[0] * 6 * k}
          y={(dOp2[1] + dEnd[1]) / 2 + n[1] * 6 * k}
          text={`${rightDist.toFixed(2)} m`}
          rotation={textAngle}
          fontSize={subFont}
          k={k}
          variant="secondary"
        />
      )}

      {/* Outer overall wall length dimension line */}
      <Line
        points={[outA[0], outA[1], outB[0], outB[1]]}
        stroke={LINE_GRAY}
        strokeWidth={1 * k}
      />
      <Line
        points={[outA[0] - tickVec[0], outA[1] - tickVec[1], outA[0] + tickVec[0], outA[1] + tickVec[1]]}
        stroke={BLUE}
        strokeWidth={1.4 * k}
      />
      <Line
        points={[outB[0] - tickVec[0], outB[1] - tickVec[1], outB[0] + tickVec[0], outB[1] + tickVec[1]]}
        stroke={BLUE}
        strokeWidth={1.4 * k}
      />
      <DimensionValue
        x={outMid[0] + n[0] * 6 * k}
        y={outMid[1] + n[1] * 6 * k}
        text={`${len.toFixed(2)} m`}
        rotation={textAngle}
        fontSize={font}
        k={k}
        variant="secondary"
      />
    </Group>
  );
}

export function ArcDimension({ arcId, graph, faces = [], k = 1 }) {
  const segs = (graph?.walls || []).filter((w) => w.arc_id === arcId);
  if (!segs.length) return null;
  const byId = new Map((graph?.nodes || []).map((n) => [n.id, n]));
  const pts = [];
  segs.forEach((w, i) => {
    const a = byId.get(w.start), b = byId.get(w.end);
    if (!a || !b) return;
    if (i === 0) pts.push([a.x, a.y]);
    pts.push([b.x, b.y]);
  });
  if (pts.length < 3) return null;
  const a = pts[0], m = pts[Math.floor(pts.length / 2)], b = pts[pts.length - 1];
  const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
  if (Math.abs(d) < 1e-4) return null;
  const a2 = a[0] * a[0] + a[1] * a[1], m2 = m[0] * m[0] + m[1] * m[1], b2 = b[0] * b[0] + b[1] * b[1];
  const ux = (a2 * (m[1] - b[1]) + m2 * (b[1] - a[1]) + b2 * (a[1] - m[1])) / d;
  const uy = (a2 * (b[0] - m[0]) + m2 * (a[0] - b[0]) + b2 * (m[0] - a[0])) / d;
  const r = Math.hypot(a[0] - ux, a[1] - uy);
  if (!Number.isFinite(r) || r < 0.05) return null;
  const angA = Math.atan2(a[1] - uy, a[0] - ux);
  const angB = Math.atan2(b[1] - uy, b[0] - ux);
  const angM = Math.atan2(m[1] - uy, m[0] - ux);
  const norm = (ang) => ((ang - angA) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  const relB = norm(angB), relM = norm(angM);
  const sweep = relM < relB ? relB : Math.PI * 2 - relB;
  const deg = (sweep * 180) / Math.PI;
  const room = faces.find((f) => f.walls?.some((w) => w.arc_id === arcId));
  let sign = 1;
  if (room?.ring?.length) {
    const rb = ringBounds(room.ring);
    const cx = rb.x + rb.w / 2, cy = rb.y + rb.h / 2;
    const outX = m[0] - ux, outY = m[1] - uy;
    if (outX * (m[0] - cx) + outY * (m[1] - cy) < 0) sign = -1;
  }
  const offsetM = (22 * k) / SCALE;
  const dimR = Math.max(0.1, r + sign * offsetM);
  const railPts = pts.flatMap(([px, py]) => {
    const len = Math.hypot(px - ux, py - uy) || 1;
    return [(ux + ((px - ux) / len) * dimR) * SCALE, (uy + ((py - uy) / len) * dimR) * SCALE];
  });
  const endTick = (pt) => {
    const len = Math.hypot(pt[0] - ux, pt[1] - uy) || 1;
    const nx = (pt[0] - ux) / len, ny = (pt[1] - uy) / len;
    const r0 = r + sign * (4 * k) / SCALE, r1 = dimR + sign * (4 * k) / SCALE;
    return [(ux + nx * r0) * SCALE, (uy + ny * r0) * SCALE, (ux + nx * r1) * SCALE, (uy + ny * r1) * SCALE];
  };
  const mLen = Math.hypot(m[0] - ux, m[1] - uy) || 1;
  const labelR = dimR + sign * (12 * k) / SCALE;
  const lx = (ux + ((m[0] - ux) / mLen) * labelR) * SCALE;
  const ly = (uy + ((m[1] - uy) / mLen) * labelR) * SCALE;
  return (
    <Group listening={false}>
      <Line points={endTick(a)} stroke="#93A8D6" strokeWidth={k} />
      <Line points={endTick(b)} stroke="#93A8D6" strokeWidth={k} />
      <Line points={railPts} stroke="#3366D7" strokeWidth={1.1 * k} />
      <DimensionValue x={lx} y={ly} text={`${deg.toFixed(1)}°`} fontSize={11 * k} k={k} variant="primary" />
    </Group>
  );
}

/**
 * Architectural Measurements component:
 * Renders plan boundary rails, detailed wall dimensions,
 * corner angles, and rotation text — all displayed as pure values without any shape.
 */
export function Measurements({ graph, faces, selection, zoom, live, angle }) {
  const k = 1 / (zoom / 100);
  const font = 11 * k;
  // General overall dimension standoff (positioned farther out than detail blue dimensions)
  const generalOffset = 58 * k;

  if (!graph?.nodes?.length) return null;

  const xs = graph.nodes.map((n) => n.x * SCALE);
  const ys = graph.nodes.map((n) => n.y * SCALE);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const rail = (vertical, side) => {
    const start = vertical ? minY : minX;
    const end = vertical ? maxY : maxX;
    const span = (end - start) / SCALE;
    if (span < 0.1) return null;

    const at = vertical
      ? (side < 0 ? minX - generalOffset : maxX + generalOffset)
      : (side < 0 ? minY - generalOffset : maxY + generalOffset);

    // Witness lines from corners out to the general dimension line
    const startWitness = vertical
      ? [minX - 4 * k, start, at - 3 * k, start]
      : [start, minY - 4 * k, start, at - 3 * k];
    const endWitness = vertical
      ? [minX - 4 * k, end, at - 3 * k, end]
      : [end, minY - 4 * k, end, at - 3 * k];

    const tickLen = 3.5 * k;
    const tick1 = vertical
      ? [at - tickLen, start, at + tickLen, start]
      : [start, at - tickLen, start, at + tickLen];
    const tick2 = vertical
      ? [at - tickLen, end, at + tickLen, end]
      : [end, at - tickLen, end, at + tickLen];

    const center = (start + end) / 2;
    const text = `${span.toFixed(2)} m`;

    return (
      <Group key={`general-dim-${vertical ? 'height' : 'width'}-${side}`} listening={false}>
        {/* Witness lines extending to the general dimension line */}
        <Line points={startWitness} stroke="#94A3B8" strokeWidth={k} />
        <Line points={endWitness} stroke="#94A3B8" strokeWidth={k} />

        {/* Continuous general dimension line */}
        <Line
          points={vertical ? [at, start, at, end] : [start, at, end, at]}
          stroke="#7D8797"
          strokeWidth={k}
        />

        {/* Perpendicular ticks at ends */}
        <Line points={tick1} stroke="#64748B" strokeWidth={1.4 * k} />
        <Line points={tick2} stroke="#64748B" strokeWidth={1.4 * k} />

        {/* General dimension value positioned outside the line */}
        <DimensionValue
          x={vertical ? at - 7 * k : center}
          y={vertical ? center : at - 7 * k}
          text={text}
          rotation={vertical ? -90 : 0}
          fontSize={font}
          k={k}
          variant="secondary"
        />
      </Group>
    );
  };

  const room = selection?.kind === 'space'
    ? faces.find((f) => f.id === selection.id)
    : live && selection?.kind === 'node'
    ? faces.find((f) => f.nodeIds.includes(selection.id))
    : null;

  const selectedWalls = selection?.kind === 'wall'
    ? graph.walls.filter((w) => w.id === selection.id)
    : selection?.kind === 'arc'
    ? graph.walls.filter((w) => w.arc_id === selection.id)
    : room
    ? room.walls
    : faces.length === 1
    ? faces[0].walls
    : [];

  const arcIds = [...new Set(selectedWalls.map((w) => w.arc_id).filter(Boolean))];
  const straightWalls = selectedWalls.filter((w) => !w.arc_id);
  const skipArcNodes = interiorArcNodeSet(graph);

  const reshaping = live === 'corner' || live === 'edge';
  const showCornerAngles = reshaping || selection?.kind === 'node' || selection?.kind === 'space';

  return (
    <Group listening={false}>
      {/* Outer bounding rails */}
      {[rail(false, -1), rail(true, -1)]}

      {/* Wall dimensions — pure values along dimension lines */}
      <Group name="venue-edit-controls">
        {straightWalls.map((w) => (
          <WallDimension
            key={`wall-dim-${w.id}`}
            wall={w}
            graph={graph}
            faces={faces}
            k={k}
            openings={graph.openings}
          />
        ))}
        {arcIds.map((arcId) => (
          <ArcDimension
            key={`arc-dim-${arcId}`}
            arcId={arcId}
            graph={graph}
            faces={faces}
            k={k}
          />
        ))}

        {/* Corner angles — only when relevant (reshaping, node selection, or non-90° angles) */}
        {showCornerAngles && room?.ring && room.ring.map((p, i) => {
          if (room.nodeIds?.[i] && skipArcNodes.has(room.nodeIds[i])) return null;
          const deg = cornerAngle(room.ring, i);
          // In standard room viewing, skip redundant 90° corners to keep view clean like architectural CAD
          if (Math.abs(deg - 90) < 0.5 && !reshaping && selection?.kind !== 'node') return null;
          return (
            <CornerAngleDimension
              key={`corner-angle-${i}`}
              ring={room.ring}
              index={i}
              k={k}
            />
          );
        })}

        {/* Plan rotation angle text */}
        {angle !== undefined && room && (() => {
          const b = ringBounds(room.ring);
          return (
            <DimensionValue
              x={(b.x + b.w / 2) * SCALE}
              y={(b.y + b.h / 2) * SCALE + 24 * k}
              text={`${angle.toFixed(1)}°`}
              fontSize={font}
              k={k}
              variant="primary"
            />
          );
        })()}
      </Group>

      {/* Source measurements */}
      {graph.dimensions?.map((d, i) => (
        <Group key={`dimension-${i}`}>
          <Line
            points={[...d.start, ...d.end].map((n) => n * SCALE)}
            stroke="#8693A5"
            strokeWidth={k}
          />
          <DimensionValue
            x={(d.start[0] + d.end[0]) / 2 * SCALE}
            y={(d.start[1] + d.end[1]) / 2 * SCALE - 14 * k}
            text={d.text}
            fontSize={font}
            k={k}
            variant="secondary"
          />
        </Group>
      ))}
    </Group>
  );
}
