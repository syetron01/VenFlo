/**
 * FloorPlanCanvas — architectural floor-plan rendering of the venue shell.
 *
 * Simplified react-native-svg port of venflo-web's BlueprintVenue.jsx
 * (Konva). This viewer is read-only, so drag interaction and live wall-gap
 * preview are dropped; the wall/door/window drafting geometry (double-line
 * walls, door leaf + swing arc, window glazing) is kept faithful to the web
 * version so a planner recognizes the same plan on both surfaces.
 *
 * All dimensions in props are meters; `scale` is pixels per meter.
 */
import { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { colors, heatColor } from '../../theme/colors';
import type { Door, HeatmapData, Window as VenueWindow } from '../../api/types';

const WALL_T = 0.25;
const DOOR_TYPE_COLORS: Record<string, string> = { entrance: colors.green, exit: colors.red };

type DoorMapEntry = { rot: number; leaf: [number, number] };
const DOOR_MAP: Record<string, Record<string, Record<string, DoorMapEntry>>> = {
  bottom: {
    left: { inward: { rot: -90, leaf: [0, -1] }, outward: { rot: 0, leaf: [0, 1] } },
    right: { inward: { rot: 180, leaf: [0, -1] }, outward: { rot: 90, leaf: [0, 1] } },
  },
  top: {
    left: { inward: { rot: 0, leaf: [0, 1] }, outward: { rot: -90, leaf: [0, -1] } },
    right: { inward: { rot: 90, leaf: [0, 1] }, outward: { rot: 180, leaf: [0, -1] } },
  },
  left: {
    top: { inward: { rot: 0, leaf: [1, 0] }, outward: { rot: 90, leaf: [-1, 0] } },
    bottom: { inward: { rot: -90, leaf: [1, 0] }, outward: { rot: 180, leaf: [-1, 0] } },
  },
  right: {
    top: { inward: { rot: 90, leaf: [-1, 0] }, outward: { rot: 0, leaf: [1, 0] } },
    bottom: { inward: { rot: 180, leaf: [-1, 0] }, outward: { rot: -90, leaf: [1, 0] } },
  },
};

const WALLS = ['bottom', 'top', 'left', 'right'] as const;

function segmentsAlong(from: number, to: number, openings: { start: number; end: number }[]) {
  const result: [number, number][] = [];
  let cur = from;
  const sorted = [...openings].sort((a, b) => a.start - b.start);
  for (const o of sorted) {
    if (o.start > cur) result.push([cur, o.start]);
    cur = Math.max(cur, o.end);
  }
  if (cur < to) result.push([cur, to]);
  return result;
}

export interface CanvasPlacement {
  AsstP_ID: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  color: string;
}

export interface CanvasViolation {
  Vltn_ID: number;
  x: number;
  y: number;
  severity: 'critical' | 'warning';
}

interface FloorPlanCanvasProps {
  width: number;
  height: number;
  doors?: Door[];
  windows?: VenueWindow[];
  scale: number;
  placements?: CanvasPlacement[];
  violations?: CanvasViolation[];
  heatmap?: HeatmapData | null;
  onSelectPlacement?: (id: number) => void;
  onSelectViolation?: (id: number) => void;
}

export default function FloorPlanCanvas({
  width,
  height,
  doors = [],
  windows = [],
  scale,
  placements = [],
  violations = [],
  heatmap,
  onSelectPlacement,
  onSelectViolation,
}: FloorPlanCanvasProps) {
  const W = width * scale;
  const H = height * scale;
  const t = WALL_T * scale;

  const openingsFor = (wall: string) => [
    ...doors.filter((d) => d.wall === wall).map((d) => ({ start: d.position - d.width / 2, end: d.position + d.width / 2 })),
    ...windows.filter((w) => w.wall === wall).map((w) => ({ start: w.position - w.width / 2, end: w.position + w.width / 2 })),
  ];
  const segs: Record<string, [number, number][]> = Object.fromEntries(
    WALLS.map((w) => [w, segmentsAlong(0, w === 'bottom' || w === 'top' ? width : height, openingsFor(w))])
  );

  const wallLine = (wall: (typeof WALLS)[number], s: number, e: number, key: string) => {
    if (wall === 'bottom')
      return (
        <G key={key}>
          <Line x1={s * scale} y1={H} x2={e * scale} y2={H} stroke={colors.text} strokeWidth={3} />
          <Line x1={s * scale} y1={H - t} x2={e * scale} y2={H - t} stroke={colors.text} strokeWidth={2} />
        </G>
      );
    if (wall === 'top')
      return (
        <G key={key}>
          <Line x1={s * scale} y1={0} x2={e * scale} y2={0} stroke={colors.text} strokeWidth={3} />
          <Line x1={s * scale} y1={t} x2={e * scale} y2={t} stroke={colors.text} strokeWidth={2} />
        </G>
      );
    if (wall === 'left')
      return (
        <G key={key}>
          <Line x1={0} y1={s * scale} x2={0} y2={e * scale} stroke={colors.text} strokeWidth={3} />
          <Line x1={t} y1={s * scale} x2={t} y2={e * scale} stroke={colors.text} strokeWidth={2} />
        </G>
      );
    return (
      <G key={key}>
        <Line x1={W} y1={s * scale} x2={W} y2={e * scale} stroke={colors.text} strokeWidth={3} />
        <Line x1={W - t} y1={s * scale} x2={W - t} y2={e * scale} stroke={colors.text} strokeWidth={2} />
      </G>
    );
  };

  return (
    <G>
      {/* Heatmap grid, drawn first so lines/pins sit above it */}
      {heatmap?.grid
        ? heatmap.grid.map((v, i) => {
            const color = heatColor(heatmap.max > 0 ? v / heatmap.max : 0);
            if (!color) return null;
            const cx = i % heatmap.gx;
            const cy = Math.floor(i / heatmap.gx);
            return (
              <Rect
                key={`h${i}`}
                x={cx * heatmap.cell * scale}
                y={cy * heatmap.cell * scale}
                width={heatmap.cell * scale}
                height={heatmap.cell * scale}
                fill={color}
                opacity={0.45}
              />
            );
          })
        : null}

      {/* Walls */}
      {WALLS.map((wall) => segs[wall].map(([s, e], i) => wallLine(wall, s, e, `${wall}${i}`)))}

      {/* Doors */}
      {doors.map((door) => {
        const halfW = (door.width / 2) * scale;
        const typeColor = door.type ? DOOR_TYPE_COLORS[door.type] : null;
        const stroke = typeColor || colors.text;
        const map = DOOR_MAP[door.wall]?.[door.hinge || 'left']?.[door.swing || 'inward'] || { rot: 0, leaf: [0, -1] as [number, number] };
        const horiz = door.wall === 'bottom' || door.wall === 'top';
        const gx = horiz ? door.position * scale : door.wall === 'left' ? 0 : W;
        const gy = horiz ? (door.wall === 'bottom' ? H : 0) : door.position * scale;
        const hingeRel =
          horiz
            ? { x: (door.hinge === 'left' ? -1 : 1) * halfW, y: 0 }
            : { x: 0, y: (door.hinge === 'top' ? -1 : 1) * halfW };
        const leafEnd = {
          x: hingeRel.x + map.leaf[0] * door.width * scale,
          y: hingeRel.y + map.leaf[1] * door.width * scale,
        };
        return (
          <G key={door.id}>
            <Line x1={gx + hingeRel.x} y1={gy + hingeRel.y} x2={gx + leafEnd.x} y2={gy + leafEnd.y} stroke={stroke} strokeWidth={typeColor ? 2 : 1.5} />
            {typeColor ? (
              <SvgText
                x={gx + (horiz ? 0 : t + 3)}
                y={gy - (horiz ? t + 6 : -4)}
                fontSize={8.5}
                fontWeight="bold"
                fill={typeColor}
                textAnchor="middle"
              >
                {door.type?.toUpperCase()}
              </SvgText>
            ) : null}
          </G>
        );
      })}

      {/* Windows */}
      {windows.map((win) => {
        const halfW = (win.width / 2) * scale;
        const horiz = win.wall === 'bottom' || win.wall === 'top';
        const gx = horiz ? win.position * scale : win.wall === 'left' ? 0 : W;
        const gy = horiz ? (win.wall === 'bottom' ? H : 0) : win.position * scale;
        const a1 = horiz ? { x: gx - halfW, y: gy - t * 0.35 } : { x: gx + t * 0.35, y: gy - halfW };
        const a2 = horiz ? { x: gx + halfW, y: gy - t * 0.35 } : { x: gx + t * 0.35, y: gy + halfW };
        const b1 = horiz ? { x: gx - halfW, y: gy - t * 0.65 } : { x: gx + t * 0.65, y: gy - halfW };
        const b2 = horiz ? { x: gx + halfW, y: gy - t * 0.65 } : { x: gx + t * 0.65, y: gy + halfW };
        return (
          <G key={win.id}>
            <Line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke={colors.text} strokeWidth={1} />
            <Line x1={b1.x} y1={b1.y} x2={b2.x} y2={b2.y} stroke={colors.text} strokeWidth={1} />
          </G>
        );
      })}

      {/* Placements */}
      {placements.map((p) => (
        <G key={p.AsstP_ID} onPress={() => onSelectPlacement?.(p.AsstP_ID)}>
          <Rect x={p.x * scale} y={p.y * scale} width={p.w * scale} height={p.h * scale} fill={p.color} opacity={0.85} rx={3} stroke={colors.text} strokeWidth={0.5} />
          <SvgText
            x={p.x * scale + (p.w * scale) / 2}
            y={p.y * scale + (p.h * scale) / 2 + 3}
            fontSize={9}
            fill="#fff"
            textAnchor="middle"
          >
            {p.label}
          </SvgText>
        </G>
      ))}

      {/* Violation pins */}
      {violations.map((v) => (
        <G key={v.Vltn_ID} onPress={() => onSelectViolation?.(v.Vltn_ID)}>
          <Circle cx={v.x * scale} cy={v.y * scale} r={7} fill={v.severity === 'critical' ? colors.red : colors.accent} stroke="#fff" strokeWidth={1.5} />
        </G>
      ))}
    </G>
  );
}
