/**
 * DragMeasureOverlay — live dimensioning overlay shown while an asset is dragged.
 *
 * Renders (all in meters, at the blueprint scale):
 *  - Dashed guide lines from the asset's four edges to the venue walls,
 *    labelled with the clearance distance to each wall
 *  - Dashed lines to the two nearest other assets, labelled with the
 *    edge-to-edge (aisle) gap
 *  - A live position badge showing the asset's current (x, y)
 *
 * All geometry is passed in meters (blueprint coordinates).
 */

import { Group, Line, Rect, Text } from 'react-konva';

const C_GUIDE = '#E0A82E';   // wall guides (amber)
const C_ASSET = '#1A2B6D';   // asset-to-asset guides (navy)
const C_LABEL = '#6B7280';

function rectGap(ax, ay, aw, ah, bx, by, bw, bh) {
  const gapX = Math.max(bx - (ax + aw), ax - (bx + bw));
  const gapY = Math.max(by - (ay + ah), ay - (by + bh));
  const candidates = [gapX, gapY].filter((g) => g > 0);
  return candidates.length ? Math.min(candidates) : null;
}

function MLabel({ x, y, text, fill = C_LABEL, width = 56, bg = true }) {
  return (
    <Group x={x - width / 2} y={y - 8}>
      {bg && <Rect width={width} height={14} fill="white" opacity={0.85} cornerRadius={3} />}
      <Text width={width} height={14} align="center" verticalAlign="middle" text={text} fontSize={9} fill={fill} fontStyle="bold" />
    </Group>
  );
}

export default function DragMeasureOverlay({ asset, width, height, placements = [], scale = 25 }) {
  const W = width * scale;
  const H = height * scale;
  const ax = asset.x * scale;
  const ay = asset.y * scale;
  const aw = asset.w * scale;
  const ah = asset.h * scale;
  const cx = ax + aw / 2;
  const cy = ay + ah / 2;

  /* Wall clearances */
  const walls = [
    { points: [0, cy, ax, cy], value: asset.x, mx: ax / 2, my: cy },                       // left
    { points: [ax + aw, cy, W, cy], value: width - asset.x - asset.w, mx: (ax + aw + W) / 2, my: cy }, // right
    { points: [cx, 0, cx, ay], value: asset.y, mx: cx, my: ay / 2 },                       // top
    { points: [cx, ay + ah, cx, H], value: height - asset.y - asset.h, mx: cx, my: (ay + ah + H) / 2 }, // bottom
  ];

  /* Nearest other assets (edge-to-edge aisle gap) */
  const neighbors = placements
    .filter((p) => String(p.id) !== String(asset.id))
    .map((p) => {
      const gap = rectGap(asset.x, asset.y, asset.w, asset.h, p.x, p.y, p.w, p.h);
      if (gap === null) return null;
      const pcx = (p.x + p.w / 2) * scale;
      const pcy = (p.y + p.h / 2) * scale;
      return { p, gap, dist: Math.hypot(pcx - cx, pcy - cy) };
    })
    .filter(Boolean)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 2);

  return (
    <Group listening={false}>
      {/* Wall guide lines (dashed) + clearance labels */}
      {walls.map((w, i) => (
        <Group key={`wall${i}`}>
          <Line points={w.points} stroke={C_GUIDE} strokeWidth={1} dash={[4, 4]} />
          <MLabel x={w.mx} y={w.my} text={`${Math.max(0, w.value).toFixed(2)}m`} fill="#B87A14" />
        </Group>
      ))}

      {/* Nearest-asset guide lines (dashed) + aisle gap labels */}
      {neighbors.map((n, i) => {
        const pcx = (n.p.x + n.p.w / 2) * scale;
        const pcy = (n.p.y + n.p.h / 2) * scale;
        return (
          <Group key={`nb${i}`}>
            <Line points={[cx, cy, pcx, pcy]} stroke={C_ASSET} strokeWidth={1} dash={[4, 4]} />
            <MLabel x={(cx + pcx) / 2} y={(cy + pcy) / 2} text={`${n.gap.toFixed(2)}m`} fill={C_ASSET} />
          </Group>
        );
      })}

      {/* Live position badge — top-right of the dragged asset */}
      <Group x={ax + aw + 6} y={ay - 24}>
        <Rect width={72} height={20} fill="white" stroke={C_ASSET} strokeWidth={1} cornerRadius={4} opacity={0.95} />
        <Text width={72} height={20} align="center" verticalAlign="middle"
          text={`(${asset.x.toFixed(2)}, ${asset.y.toFixed(2)})`} fontSize={9} fill={C_ASSET} fontStyle="bold" />
      </Group>
    </Group>
  );
}
