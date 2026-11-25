/**
 * assetSnapping — magnetic snapping engine for dragging assets on the canvas.
 *
 * All coordinates are in room metres. Runs per animation frame during drag
 * with zoom-aware capture thresholds and hysteresis so guides stay steady.
 *
 * Priority per independent axis (X and Y):
 *  1. Asset-to-asset alignment (edges, centers, flush side-by-side)
 *  2. Equal spacing (matching an adjacent pair's gap)
 *  3. Venue wall flush & venue centerlines
 *  4. Live 0.5 m grid fallback (when grid is visible)
 */

import { venueBoundarySegments } from '../../utils/venueGeometry';

const EPS = 1e-6;

function rad(deg) {
  return ((deg || 0) * Math.PI) / 180;
}

export function rotatedBox({ x, y, w, h, rotation = 0 }) {
  const c = Math.abs(Math.cos(rad(rotation)));
  const s = Math.abs(Math.sin(rad(rotation)));
  const bw = c * w + s * h;
  const bh = s * w + c * h;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return {
    left: cx - bw / 2,
    right: cx + bw / 2,
    top: cy - bh / 2,
    bottom: cy + bh / 2,
    cx,
    cy,
    w: bw,
    h: bh,
  };
}

export function combinedBox(items, dx = 0, dy = 0) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const item of items) {
    const b = rotatedBox({ ...item, x: item.x + dx, y: item.y + dy });
    if (b.left < left) left = b.left;
    if (b.right > right) right = b.right;
    if (b.top < top) top = b.top;
    if (b.bottom > bottom) bottom = b.bottom;
  }
  return {
    left,
    right,
    top,
    bottom,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    w: right - left,
    h: bottom - top,
  };
}

function spansOverlap(a0, a1, b0, b1, pad = 0.25) {
  return a1 + pad >= b0 && b1 + pad >= a0;
}

function pickBestCandidate(candidates, prevId, threshold) {
  let best = null;
  for (const c of candidates) {
    const limit = c.id === prevId ? threshold * 1.5 : threshold;
    if (c.dist > limit) continue;
    if (!best) {
      best = c;
      continue;
    }
    if (c.priority < best.priority) {
      best = c;
    } else if (c.priority === best.priority) {
      // Favor previously acquired magnet slightly to prevent flicker on ties.
      const cScore = c.dist - (c.id === prevId ? threshold * 0.15 : 0);
      const bScore = best.dist - (best.id === prevId ? threshold * 0.15 : 0);
      if (cScore < bScore) best = c;
    }
  }
  return best;
}

export function snapAssetDrag({
  moving = [],
  stationary = [],
  stationaryPrepared = null,
  room,
  rawDelta = { x: 0, y: 0 },
  zoom = 100,
  scale = 25,
  gridEnabled = true,
  snapEnabled = true,
  free = false,
  lockAxis = null, // 'x' | 'y' | null (from Shift)
  state = {},
}) {
  if (!moving.length || free || !snapEnabled) {
    return { dx: rawDelta.x, dy: rawDelta.y, guides: [], nextState: {} };
  }

  const pxPerMetre = (scale * Math.max(10, zoom)) / 100;
  const threshold = Math.min(0.3, Math.max(0.08, 8 / pxPerMetre));

  const m = combinedBox(moving, rawDelta.x, rawDelta.y);
  const others = stationaryPrepared || stationary.map((item) => ({ id: item.id, box: rotatedBox(item) }));

  const xCandidates = [];
  const yCandidates = [];

  // 1. Asset-to-asset alignment & flush edge-to-edge
  for (const { id, box: o } of others) {
    // X axis
    const xPairs = [
      ['ll', o.left - m.left, o.left, 'align'],
      ['rr', o.right - m.right, o.right, 'align'],
      ['cc', o.cx - m.cx, o.cx, 'center-align'],
      ['lr', o.right - m.left, o.right, 'flush'],
      ['rl', o.left - m.right, o.left, 'flush'],
    ];
    for (const [kind, delta, value, role] of xPairs) {
      const dist = Math.abs(delta);
      if (dist <= threshold * 1.5) {
        xCandidates.push({
          id: `asset-x-${id}-${kind}`,
          priority: 1,
          delta,
          dist,
          guide: {
            kind: role === 'flush' ? 'flush' : 'align',
            axis: 'x',
            value,
            start: Math.min(m.top, o.top),
            end: Math.max(m.bottom, o.bottom),
            anchors: [m.cy, o.cy],
            label: role === 'flush' ? 'Flush' : role === 'center-align' ? 'Center' : 'Align',
          },
        });
      }
    }

    // Y axis
    const yPairs = [
      ['tt', o.top - m.top, o.top, 'align'],
      ['bb', o.bottom - m.bottom, o.bottom, 'align'],
      ['cc', o.cy - m.cy, o.cy, 'center-align'],
      ['tb', o.bottom - m.top, o.bottom, 'flush'],
      ['bt', o.top - m.bottom, o.top, 'flush'],
    ];
    for (const [kind, delta, value, role] of yPairs) {
      const dist = Math.abs(delta);
      if (dist <= threshold * 1.5) {
        yCandidates.push({
          id: `asset-y-${id}-${kind}`,
          priority: 1,
          delta,
          dist,
          guide: {
            kind: role === 'flush' ? 'flush' : 'align',
            axis: 'y',
            value,
            start: Math.min(m.left, o.left),
            end: Math.max(m.right, o.right),
            anchors: [m.cx, o.cx],
            label: role === 'flush' ? 'Flush' : role === 'center-align' ? 'Center' : 'Align',
          },
        });
      }
    }
  }

  // 2. Equal-spacing (distribution) snapping
  const rowPeers = others
    .filter(({ box: o }) => spansOverlap(m.top, m.bottom, o.top, o.bottom, 0.3))
    .sort((a, b) => a.box.left - b.box.left);

  for (let i = 0; i < rowPeers.length - 1; i += 1) {
    const a = rowPeers[i];
    const b = rowPeers[i + 1];
    const gap = b.box.left - a.box.right;
    if (gap < 0.05 || gap > 10) continue;
    const guideY = (Math.max(m.top, a.box.top, b.box.top) + Math.min(m.bottom, a.box.bottom, b.box.bottom)) / 2 || m.cy;

    // Place moving to the right of b with same gap
    const rightDelta = (b.box.right + gap) - m.left;
    if (Math.abs(rightDelta) <= threshold * 1.5) {
      xCandidates.push({
        id: `space-x-right-${a.id}-${b.id}`,
        priority: 2,
        delta: rightDelta,
        dist: Math.abs(rightDelta),
        guide: {
          kind: 'spacing',
          axis: 'x',
          gap,
          spans: [
            { from: a.box.right, to: b.box.left, cross: guideY },
            { from: b.box.right, to: b.box.right + gap, cross: guideY },
          ],
        },
      });
    }

    // Place moving to the left of a with same gap
    const leftDelta = (a.box.left - gap) - m.right;
    if (Math.abs(leftDelta) <= threshold * 1.5) {
      xCandidates.push({
        id: `space-x-left-${a.id}-${b.id}`,
        priority: 2,
        delta: leftDelta,
        dist: Math.abs(leftDelta),
        guide: {
          kind: 'spacing',
          axis: 'x',
          gap,
          spans: [
            { from: a.box.left - gap, to: a.box.left, cross: guideY },
            { from: a.box.right, to: b.box.left, cross: guideY },
          ],
        },
      });
    }

    // Place moving centered between a and b if it fits
    const innerGap = (gap - m.w) / 2;
    if (innerGap >= 0.05) {
      const midDelta = (a.box.right + b.box.left) / 2 - m.cx;
      if (Math.abs(midDelta) <= threshold * 1.5) {
        const newLeft = m.left + midDelta;
        const newRight = m.right + midDelta;
        xCandidates.push({
          id: `space-x-mid-${a.id}-${b.id}`,
          priority: 2,
          delta: midDelta,
          dist: Math.abs(midDelta),
          guide: {
            kind: 'spacing',
            axis: 'x',
            gap: innerGap,
            spans: [
              { from: a.box.right, to: newLeft, cross: guideY },
              { from: newRight, to: b.box.left, cross: guideY },
            ],
          },
        });
      }
    }
  }

  const colPeers = others
    .filter(({ box: o }) => spansOverlap(m.left, m.right, o.left, o.right, 0.3))
    .sort((a, b) => a.box.top - b.box.top);

  for (let i = 0; i < colPeers.length - 1; i += 1) {
    const a = colPeers[i];
    const b = colPeers[i + 1];
    const gap = b.box.top - a.box.bottom;
    if (gap < 0.05 || gap > 10) continue;
    const guideX = (Math.max(m.left, a.box.left, b.box.left) + Math.min(m.right, a.box.right, b.box.right)) / 2 || m.cx;

    // Below b
    const belowDelta = (b.box.bottom + gap) - m.top;
    if (Math.abs(belowDelta) <= threshold * 1.5) {
      yCandidates.push({
        id: `space-y-below-${a.id}-${b.id}`,
        priority: 2,
        delta: belowDelta,
        dist: Math.abs(belowDelta),
        guide: {
          kind: 'spacing',
          axis: 'y',
          gap,
          spans: [
            { from: a.box.bottom, to: b.box.top, cross: guideX },
            { from: b.box.bottom, to: b.box.bottom + gap, cross: guideX },
          ],
        },
      });
    }

    // Above a
    const aboveDelta = (a.box.top - gap) - m.bottom;
    if (Math.abs(aboveDelta) <= threshold * 1.5) {
      yCandidates.push({
        id: `space-y-above-${a.id}-${b.id}`,
        priority: 2,
        delta: aboveDelta,
        dist: Math.abs(aboveDelta),
        guide: {
          kind: 'spacing',
          axis: 'y',
          gap,
          spans: [
            { from: a.box.top - gap, to: a.box.top, cross: guideX },
            { from: a.box.bottom, to: b.box.top, cross: guideX },
          ],
        },
      });
    }

    // Centered between a and b
    const innerGap = (gap - m.h) / 2;
    if (innerGap >= 0.05) {
      const midDelta = (a.box.bottom + b.box.top) / 2 - m.cy;
      if (Math.abs(midDelta) <= threshold * 1.5) {
        const newTop = m.top + midDelta;
        const newBottom = m.bottom + midDelta;
        yCandidates.push({
          id: `space-y-mid-${a.id}-${b.id}`,
          priority: 2,
          delta: midDelta,
          dist: Math.abs(midDelta),
          guide: {
            kind: 'spacing',
            axis: 'y',
            gap: innerGap,
            spans: [
              { from: a.box.bottom, to: newTop, cross: guideX },
              { from: newBottom, to: b.box.top, cross: guideX },
            ],
          },
        });
      }
    }
  }

  // 3. Venue wall flush & venue centerlines
  if (room && Number.isFinite(room.width) && Number.isFinite(room.height)) {
    const segments = venueBoundarySegments(room);
    const vWalls = [];
    const hWalls = [];
    for (const [[ax, ay], [bx, by]] of segments) {
      if (Math.abs(ax - bx) < EPS) {
        vWalls.push({ x: ax, y0: Math.min(ay, by), y1: Math.max(ay, by) });
      } else if (Math.abs(ay - by) < EPS) {
        hWalls.push({ y: ay, x0: Math.min(ax, bx), x1: Math.max(ax, bx) });
      }
    }
    if (!vWalls.length) {
      vWalls.push({ x: 0, y0: 0, y1: room.height }, { x: room.width, y0: 0, y1: room.height });
    }
    if (!hWalls.length) {
      hWalls.push({ y: 0, x0: 0, x1: room.width }, { y: room.height, x0: 0, x1: room.width });
    }

    vWalls.forEach((wall, idx) => {
      if (!spansOverlap(m.top, m.bottom, wall.y0, wall.y1, 0.25)) return;
      for (const [edge, delta] of [['left', wall.x - m.left], ['right', wall.x - m.right]]) {
        const dist = Math.abs(delta);
        if (dist <= threshold * 1.5) {
          xCandidates.push({
            id: `wall-x-${idx}-${edge}`,
            priority: 3,
            delta,
            dist,
            guide: { kind: 'wall', axis: 'x', value: wall.x, start: wall.y0, end: wall.y1, anchors: [m.cy], label: 'Wall' },
          });
        }
      }
    });

    hWalls.forEach((wall, idx) => {
      if (!spansOverlap(m.left, m.right, wall.x0, wall.x1, 0.25)) return;
      for (const [edge, delta] of [['top', wall.y - m.top], ['bottom', wall.y - m.bottom]]) {
        const dist = Math.abs(delta);
        if (dist <= threshold * 1.5) {
          yCandidates.push({
            id: `wall-y-${idx}-${edge}`,
            priority: 3,
            delta,
            dist,
            guide: { kind: 'wall', axis: 'y', value: wall.y, start: wall.x0, end: wall.x1, anchors: [m.cx], label: 'Wall' },
          });
        }
      }
    });

    // Venue centerlines
    const cx = room.width / 2;
    const cxDelta = cx - m.cx;
    if (Math.abs(cxDelta) <= threshold * 1.5) {
      xCandidates.push({
        id: 'venue-center-x',
        priority: 3,
        delta: cxDelta,
        dist: Math.abs(cxDelta),
        guide: { kind: 'center', axis: 'x', value: cx, start: 0, end: room.height, anchors: [m.cy], label: 'Center' },
      });
    }

    const cy = room.height / 2;
    const cyDelta = cy - m.cy;
    if (Math.abs(cyDelta) <= threshold * 1.5) {
      yCandidates.push({
        id: 'venue-center-y',
        priority: 3,
        delta: cyDelta,
        dist: Math.abs(cyDelta),
        guide: { kind: 'center', axis: 'y', value: cy, start: 0, end: room.width, anchors: [m.cx], label: 'Center' },
      });
    }
  }

  let bestX = lockAxis === 'y' ? null : pickBestCandidate(xCandidates, state.xId, threshold);
  let bestY = lockAxis === 'x' ? null : pickBestCandidate(yCandidates, state.yId, threshold);

  // Smooth free glide between magnets: only snap when a smart magnet is active,
  // avoiding clunky 0.5 m teleportation steps while dragging.
  let snapDx = rawDelta.x;
  let snapDy = rawDelta.y;
  const guides = [];
  const nextState = {};

  if (bestX) {
    snapDx += bestX.delta;
    nextState.xId = bestX.id;
  }

  if (bestY) {
    snapDy += bestY.delta;
    nextState.yId = bestY.id;
  }

  // Collect all matching visual guide lines at the final snapped position so
  // aligned assets show lines on both sides (left, right, center / top, bottom, center).
  const snappedM = combinedBox(moving, snapDx, snapDy);
  const ALIGN_EPS = 0.002;
  const lineMap = new Map();
  const addLine = (axis, value, start, end, kind = 'align') => {
    const key = `${axis}:${Math.round(value * 1000)}`;
    const existing = lineMap.get(key);
    if (existing) {
      existing.start = Math.min(existing.start, start);
      existing.end = Math.max(existing.end, end);
      if (kind !== 'center-sub') existing.kind = kind;
    } else {
      lineMap.set(key, { kind, axis, value, start, end });
    }
  };

  if (bestX) {
    if (bestX.guide.kind === 'spacing') {
      guides.push(bestX.guide);
    } else if (bestX.guide.kind === 'wall' || bestX.guide.kind === 'center') {
      addLine('x', bestX.guide.value, bestX.guide.start, bestX.guide.end, bestX.guide.kind);
    } else {
      for (const { box: o } of others) {
        const s = Math.min(snappedM.top, o.top);
        const e = Math.max(snappedM.bottom, o.bottom);
        const leftMatch = Math.abs(snappedM.left - o.left) <= ALIGN_EPS;
        const rightMatch = Math.abs(snappedM.right - o.right) <= ALIGN_EPS;
        const centerMatch = Math.abs(snappedM.cx - o.cx) <= ALIGN_EPS;
        if (leftMatch) addLine('x', o.left, s, e, 'align');
        if (rightMatch) addLine('x', o.right, s, e, 'align');
        if (centerMatch) addLine('x', o.cx, s, e, leftMatch && rightMatch ? 'center-sub' : 'align');
        if (Math.abs(snappedM.left - o.right) <= ALIGN_EPS) addLine('x', o.right, s, e, 'flush');
        if (Math.abs(snappedM.right - o.left) <= ALIGN_EPS) addLine('x', o.left, s, e, 'flush');
      }
    }
  }

  if (bestY) {
    if (bestY.guide.kind === 'spacing') {
      guides.push(bestY.guide);
    } else if (bestY.guide.kind === 'wall' || bestY.guide.kind === 'center') {
      addLine('y', bestY.guide.value, bestY.guide.start, bestY.guide.end, bestY.guide.kind);
    } else {
      for (const { box: o } of others) {
        const s = Math.min(snappedM.left, o.left);
        const e = Math.max(snappedM.right, o.right);
        const topMatch = Math.abs(snappedM.top - o.top) <= ALIGN_EPS;
        const bottomMatch = Math.abs(snappedM.bottom - o.bottom) <= ALIGN_EPS;
        const centerMatch = Math.abs(snappedM.cy - o.cy) <= ALIGN_EPS;
        if (topMatch) addLine('y', o.top, s, e, 'align');
        if (bottomMatch) addLine('y', o.bottom, s, e, 'align');
        if (centerMatch) addLine('y', o.cy, s, e, topMatch && bottomMatch ? 'center-sub' : 'align');
        if (Math.abs(snappedM.top - o.bottom) <= ALIGN_EPS) addLine('y', o.bottom, s, e, 'flush');
        if (Math.abs(snappedM.bottom - o.top) <= ALIGN_EPS) addLine('y', o.top, s, e, 'flush');
      }
    }
  }

  guides.unshift(...lineMap.values());

  return {
    dx: snapDx,
    dy: snapDy,
    guides,
    nextState,
  };
}
