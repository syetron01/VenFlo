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
import { Circle, G, Image as SvgImage, Line, Path, Polyline, Rect, Text as SvgText, Defs, ClipPath } from 'react-native-svg';
import { useId, useMemo } from 'react';
import ArchitectureVenue, { meshPath, type VenueBoundary } from './ArchitectureVenue';
import { colors } from '../../theme/colors';
import { buildSmoothHeatmapUri } from './heatmapImage';
import AssetArtwork from './AssetArtwork';
import type { DynamicAssetConfig } from './dynamicAssets';
import type { Bottleneck, Door, HeatmapData, TravelTrace, Window as VenueWindow, ZoneAnchors } from '../../api/types';

const WALL_T = 0.25;
const DOOR_TYPE_COLORS: Record<string, string> = { entrance: colors.green, exit: colors.red };
const DOOR_LABEL_W = 56;
const DOOR_LABEL_H = 15;
const DIM_COLOR = '#6B7280';

const ANCHOR_COLORS: Record<string, string> = {
  food: '#E0A82E',
  comfort: '#1A2B6D',
  registration: '#1E8E5A',
  stage: '#D33B3B',
};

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
  name?: string;
  artworkKey?: string | null;
  artworkImage?: string | null;
  config?: DynamicAssetConfig | null;
  /** Degrees, applied about the rect centre — AsstP_X/Y stay top-left. */
  rotation?: number;
}

export interface CanvasViolation {
  Vltn_ID: number;
  x: number;
  y: number;
  severity: 'critical' | 'warning';
  /** Dimmed when a clearance focus is active and this violation is not a clearance rule. */
  dimmed?: boolean;
  ruleMetric?: string | null;
}

export interface CanvasExitMarker {
  id: string;
  wall: 'top' | 'bottom' | 'left' | 'right';
  /** Centre of the opening in metres along the wall. */
  position: number;
  width: number;
  meetsMin: boolean;
  /** Letter shown on the badge, matching the legend key. */
  key: string;
}

interface FloorPlanCanvasProps {
  boundary?: VenueBoundary | null;
  width: number;
  height: number;
  doors?: Door[];
  windows?: VenueWindow[];
  scale: number;
  placements?: CanvasPlacement[];
  violations?: CanvasViolation[];
  /** Shared-layout exit overlay: opening tint + lettered badge. */
  exitMarkers?: CanvasExitMarker[];
  heatmap?: HeatmapData | null;
  travelTrace?: TravelTrace | null;
  travelTraceColor?: string;
  unreachableAt?: [number, number] | null;
  crowdPath?: string | null;
  crowdPathNear?: string | null;
  zoneAnchors?: ZoneAnchors | null;
  bottleneck?: Bottleneck | null;
  selectedViolationId?: number | null;
  selectedPlacementId?: number | null;
  showLabels?: boolean;
  /** Dimension lines + metre labels outside the walls (blueprint parity). */
  showDimensions?: boolean;
  onSelectPlacement?: (id: number) => void;
  onSelectViolation?: (id: number) => void;
  onSelectBottleneck?: (zone: string | null) => void;
  bottleneckSelected?: boolean;
  /** Fired when the empty room background is tapped (web closes popovers this way). */
  onPressBackground?: () => void;
}

export default function FloorPlanCanvas({
  boundary,
  width,
  height,
  doors = [],
  windows = [],
  scale,
  placements = [],
  violations = [],
  exitMarkers = [],
  heatmap,
  travelTrace,
  travelTraceColor = '#1A2B6D',
  unreachableAt,
  crowdPath,
  crowdPathNear,
  zoneAnchors,
  bottleneck,
  selectedViolationId,
  selectedPlacementId,
  showLabels = true,
  showDimensions = false,
  onSelectPlacement,
  onSelectViolation,
  onSelectBottleneck,
  bottleneckSelected = false,
  onPressBackground,
}: FloorPlanCanvasProps) {
  const W = width * scale;
  const clipId=useId().replace(/:/g,'');
  const architecture=boundary?.architecture;
  const H = height * scale;
  const t = WALL_T * scale;
  const dim1 = 1.2 * scale;
  const heatmapUri = useMemo(() => buildSmoothHeatmapUri(heatmap), [heatmap]);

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
      {architecture&&<ArchitectureVenue boundary={boundary} scale={scale} background/>}
      {boundary?.walkable&&<Defs><ClipPath id={clipId}><Path d={meshPath(boundary.walkable)} scale={scale} clipRule="evenodd"/></ClipPath></Defs>}
      {/* Empty-room tap target — drawn first so shapes above still win the press */}
      {onPressBackground ? (
        <Rect x={0} y={0} width={W} height={H} fill="transparent" onPress={onPressBackground} />
      ) : null}

      {/* Walls */}
      {!architecture&&WALLS.map((wall) => segs[wall].map(([s, e], i) => wallLine(wall, s, e, `${wall}${i}`)))}

      {/* Doors — leaf, quarter-circle swing arc, jamb ticks, type pill */}
      {!architecture&&doors.map((door) => {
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
        // Swing arc runs from the far jamb to the leaf end (both r from hinge).
        const wallDir = horiz
          ? { x: door.hinge === 'left' ? 1 : -1, y: 0 }
          : { x: 0, y: door.hinge === 'top' ? 1 : -1 };
        const r = door.width * scale;
        const arcStart = { x: hingeRel.x + wallDir.x * r, y: hingeRel.y + wallDir.y * r };
        const cross =
          (arcStart.x - hingeRel.x) * (leafEnd.y - hingeRel.y) -
          (arcStart.y - hingeRel.y) * (leafEnd.x - hingeRel.x);
        const arcPath = `M ${gx + arcStart.x} ${gy + arcStart.y} A ${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${
          gx + leafEnd.x
        } ${gy + leafEnd.y}`;
        const jambTick = (relX: number, relY: number, key: string) => {
          if (door.wall === 'bottom') return <Line key={key} x1={gx + relX} y1={gy} x2={gx + relX} y2={gy - t} stroke={stroke} strokeWidth={1.5} />;
          if (door.wall === 'top') return <Line key={key} x1={gx + relX} y1={gy} x2={gx + relX} y2={gy + t} stroke={stroke} strokeWidth={1.5} />;
          if (door.wall === 'left') return <Line key={key} x1={gx} y1={gy + relY} x2={gx + t} y2={gy + relY} stroke={stroke} strokeWidth={1.5} />;
          return <Line key={key} x1={gx} y1={gy + relY} x2={gx - t} y2={gy + relY} stroke={stroke} strokeWidth={1.5} />;
        };
        const jambA = horiz ? { x: -halfW, y: 0 } : { x: 0, y: -halfW };
        const jambB = horiz ? { x: halfW, y: 0 } : { x: 0, y: halfW };
        const labelPos = {
          bottom: { x: gx - DOOR_LABEL_W / 2, y: gy + t + 3 },
          top: { x: gx - DOOR_LABEL_W / 2, y: gy - t - 3 - DOOR_LABEL_H },
          left: { x: gx - t - 18 - DOOR_LABEL_W, y: gy - DOOR_LABEL_H / 2 },
          right: { x: gx + t + 3, y: gy - DOOR_LABEL_H / 2 },
        }[door.wall];
        return (
          <G key={door.id}>
            <Line
              x1={gx + hingeRel.x}
              y1={gy + hingeRel.y}
              x2={gx + leafEnd.x}
              y2={gy + leafEnd.y}
              stroke={stroke}
              strokeWidth={typeColor ? 2 : 1.5}
            />
            <Path d={arcPath} fill="none" stroke={typeColor || '#6B7280'} strokeWidth={typeColor ? 1.5 : 1} />
            {jambTick(jambA.x, jambA.y, 'ja')}
            {jambTick(jambB.x, jambB.y, 'jb')}
            {typeColor ? (
              <G>
                <Rect
                  x={labelPos.x}
                  y={labelPos.y}
                  width={DOOR_LABEL_W}
                  height={DOOR_LABEL_H}
                  rx={3}
                  fill="#FFFFFF"
                  opacity={0.92}
                  stroke={typeColor}
                  strokeWidth={0.8}
                />
                <SvgText
                  x={labelPos.x + DOOR_LABEL_W / 2}
                  y={labelPos.y + 10.8}
                  fontSize={8.5}
                  fontWeight="bold"
                  fill={typeColor}
                  textAnchor="middle"
                >
                  {door.type?.toUpperCase()}
                </SvgText>
              </G>
            ) : null}
          </G>
        );
      })}

      {/* Shared-layout exit overlay: the opening tinted by code compliance,
          with a lettered badge nudged into the room. */}
      {exitMarkers.map((exit) => {
        const halfW = (exit.width / 2) * scale;
        const horiz = exit.wall === 'bottom' || exit.wall === 'top';
        const gx = horiz ? exit.position * scale : exit.wall === 'left' ? 0 : W;
        const gy = horiz ? (exit.wall === 'bottom' ? H : 0) : exit.position * scale;
        const color = exit.meetsMin ? colors.green : colors.red;
        const badge = {
          top: [gx, gy + 19],
          bottom: [gx, gy - 19],
          left: [gx + 19, gy],
          right: [gx - 19, gy],
        }[exit.wall];
        return (
          <G key={`exit-${exit.id}`}>
            <Line
              x1={horiz ? gx - halfW : gx}
              y1={horiz ? gy : gy - halfW}
              x2={horiz ? gx + halfW : gx}
              y2={horiz ? gy : gy + halfW}
              stroke={color}
              strokeWidth={6}
              strokeLinecap="round"
            />
            <Circle cx={badge[0]} cy={badge[1]} r={11} fill={color} />
            <SvgText
              x={badge[0]}
              y={badge[1] + 4}
              fontSize={12}
              fontWeight="bold"
              fill="#FFFFFF"
              textAnchor="middle"
            >
              {exit.key}
            </SvgText>
          </G>
        );
      })}

      {/* Windows — glazing lines + jamb ticks (offsets point into the room) */}
      {!architecture&&windows.map((win) => {
        const halfW = (win.width / 2) * scale;
        const horiz = win.wall === 'bottom' || win.wall === 'top';
        const gx = horiz ? win.position * scale : win.wall === 'left' ? 0 : W;
        const gy = horiz ? (win.wall === 'bottom' ? H : 0) : win.position * scale;
        const signX = win.wall === 'left' ? 1 : win.wall === 'right' ? -1 : 0;
        const signY = win.wall === 'bottom' ? -1 : win.wall === 'top' ? 1 : 0;
        const a1 = horiz ? { x: gx - halfW, y: gy + signY * t * 0.35 } : { x: gx + signX * t * 0.35, y: gy - halfW };
        const a2 = horiz ? { x: gx + halfW, y: gy + signY * t * 0.35 } : { x: gx + signX * t * 0.35, y: gy + halfW };
        const b1 = horiz ? { x: gx - halfW, y: gy + signY * t * 0.65 } : { x: gx + signX * t * 0.65, y: gy - halfW };
        const b2 = horiz ? { x: gx + halfW, y: gy + signY * t * 0.65 } : { x: gx + signX * t * 0.65, y: gy + halfW };
        const jamb = (relX: number, relY: number, key: string) => {
          if (win.wall === 'bottom') return <Line key={key} x1={gx + relX} y1={gy} x2={gx + relX} y2={gy - t} stroke={colors.text} strokeWidth={1.5} />;
          if (win.wall === 'top') return <Line key={key} x1={gx + relX} y1={gy} x2={gx + relX} y2={gy + t} stroke={colors.text} strokeWidth={1.5} />;
          if (win.wall === 'left') return <Line key={key} x1={gx} y1={gy + relY} x2={gx + t} y2={gy + relY} stroke={colors.text} strokeWidth={1.5} />;
          return <Line key={key} x1={gx} y1={gy + relY} x2={gx - t} y2={gy + relY} stroke={colors.text} strokeWidth={1.5} />;
        };
        return (
          <G key={win.id}>
            <Line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke={colors.text} strokeWidth={1} />
            <Line x1={b1.x} y1={b1.y} x2={b2.x} y2={b2.y} stroke={colors.text} strokeWidth={1} />
            {jamb(horiz ? -halfW : 0, horiz ? 0 : -halfW, 'wja')}
            {jamb(horiz ? halfW : 0, horiz ? 0 : halfW, 'wjb')}
          </G>
        );
      })}

      {/* Dimensions — bottom width + left height, outside the walls */}
      {showDimensions ? (
        <G>
          <Line x1={0} y1={H + dim1} x2={W} y2={H + dim1} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={0} y1={H} x2={0} y2={H + dim1} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={W} y1={H} x2={W} y2={H + dim1} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={0} y1={H + dim1} x2={-6} y2={H + dim1 + 6} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={W} y1={H + dim1} x2={W + 6} y2={H + dim1 + 6} stroke={DIM_COLOR} strokeWidth={1} />
          <SvgText x={W / 2} y={H + dim1 + 12} fontSize={10} fill={colors.text} textAnchor="middle">
            {width.toFixed(2)}
          </SvgText>

          <Line x1={-dim1} y1={0} x2={-dim1} y2={H} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={-dim1} y1={0} x2={0} y2={0} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={-dim1} y1={H} x2={0} y2={H} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={-dim1} y1={0} x2={-dim1 - 6} y2={6} stroke={DIM_COLOR} strokeWidth={1} />
          <Line x1={-dim1} y1={H} x2={-dim1 - 6} y2={H - 6} stroke={DIM_COLOR} strokeWidth={1} />
          <G transform={`rotate(-90 ${-dim1 - 14} ${H / 2})`}>
            <SvgText x={-dim1 - 14} y={H / 2 + 3.5} fontSize={10} fill={colors.text} textAnchor="middle">
              {height.toFixed(2)}
            </SvgText>
          </G>
        </G>
      ) : null}

      {/* Artwork and measured footprints rotate about the same centre. */}
      {placements.map((p) => {
        const w = p.w * scale;
        const h = p.h * scale;
        const selected = selectedPlacementId === p.AsstP_ID;
        return (
          <G key={p.AsstP_ID} opacity={heatmap?.grid ? 0.7 : 1} onPress={() => onSelectPlacement?.(p.AsstP_ID)}>
            <G transform={`translate(${p.x * scale} ${p.y * scale})`}>
              <G transform={`rotate(${p.rotation || 0} ${w / 2} ${h / 2})`}>
                <Rect width={w} height={h} fill="transparent" />
                <AssetArtwork width={w} height={h} name={p.name} artworkKey={p.artworkKey} artworkImage={p.artworkImage} color={p.color} config={p.config} />
                {selected && <Rect width={w} height={h} fill="none" stroke="#1A2B6D" strokeWidth={2} strokeDasharray="4 2" />}
                {showLabels && w >= 38 && h >= 18 ? (
                  <SvgText x={w / 2} y={h + 11} fontSize={9} fill={colors.text} textAnchor="middle">
                    {p.label}
                  </SvgText>
                ) : null}
              </G>
            </G>
          </G>
        );
      })}

      {/* Smooth bilinear heatmap overlay drawn ABOVE muted placements (matching web & PDF z-order) */}
      <G clipPath={boundary?.walkable ? `url(#${clipId})` : undefined}>
        {heatmapUri && heatmap && heatmap.gx > 0 ? (
          <SvgImage
            x={0}
            y={0}
            width={heatmap.gx * heatmap.cell * scale}
            height={Math.ceil(heatmap.grid.length / heatmap.gx) * heatmap.cell * scale}
            href={{ uri: heatmapUri }}
            preserveAspectRatio="none"
          />
        ) : null}
      </G>
      {architecture&&<ArchitectureVenue boundary={boundary} scale={scale} dimensions={showDimensions}/>}

      {/* Egress travel trace (fr5) — drawn above placements so the route stays visible */}
      {travelTrace && travelTrace.path.length > 1 ? (
        <G>
          <Polyline
            points={travelTrace.path.map(([x, y]) => `${x * scale},${y * scale}`).join(' ')}
            fill="none"
            stroke={travelTraceColor}
            strokeWidth={2.5}
            strokeDasharray="8,5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx={travelTrace.from[0] * scale} cy={travelTrace.from[1] * scale} r={5} fill={colors.green} stroke="#fff" strokeWidth={1.5} />
          <Circle cx={travelTrace.to[0] * scale} cy={travelTrace.to[1] * scale} r={5} fill={colors.red} stroke="#fff" strokeWidth={1.5} />
          <SvgText
            x={travelTrace.to[0] * scale}
            y={travelTrace.to[1] * scale - 10}
            fontSize={9.5}
            fontWeight="bold"
            fill={travelTraceColor}
            textAnchor="middle"
          >
            {`${travelTrace.distance}m / max ${travelTrace.max_allowed}m`}
          </SvgText>
        </G>
      ) : null}

      {unreachableAt && <G>
        <Circle cx={unreachableAt[0] * scale} cy={unreachableAt[1] * scale} r={7} fill={colors.red} stroke="#fff" strokeWidth={2} />
        <SvgText x={unreachableAt[0] * scale} y={unreachableAt[1] * scale + 4} fill="#fff" fontSize={11} fontWeight="bold" textAnchor="middle">!</SvgText>
      </G>}

      {/* Crowd agents — two prebuilt paths keep playback to two node updates */}
      {crowdPath ? <Path d={crowdPath} fill="#1E8E5A" opacity={0.9} /> : null}
      {crowdPathNear ? <Path d={crowdPathNear} fill="#1E8E5A" opacity={0.9} /> : null}

      {/* Simulation zone anchors */}
      {zoneAnchors
        ? (['food', 'comfort', 'registration', 'stage'] as const).map((key) => {
            const point = zoneAnchors[key];
            if (!point) return null;
            const color = ANCHOR_COLORS[key];
            return (
              <G key={key}>
                <Circle cx={point[0] * scale} cy={point[1] * scale} r={6} fill={color} stroke="#fff" strokeWidth={1.5} />
                <SvgText
                  x={point[0] * scale}
                  y={point[1] * scale - 10}
                  fontSize={8.5}
                  fontWeight="bold"
                  fill={color}
                  textAnchor="middle"
                >
                  {key}
                </SvgText>
              </G>
            );
          })
        : null}

      {/* Bottleneck marker (flow analytics) — tappable to inspect zone timeline */}
      {bottleneck?.cell ? (
        <G onPress={() => onSelectBottleneck?.(bottleneck.zone ?? null)}>
          <Circle
            cx={bottleneck.cell[0] * scale}
            cy={bottleneck.cell[1] * scale}
            r={22}
            fill="transparent"
          />
          {bottleneckSelected ? (
            <Circle
              cx={bottleneck.cell[0] * scale}
              cy={bottleneck.cell[1] * scale}
              r={14}
              fill="none"
              stroke={colors.red}
              strokeWidth={2}
              opacity={0.7}
            />
          ) : null}
          <Circle
            cx={bottleneck.cell[0] * scale}
            cy={bottleneck.cell[1] * scale}
            r={9}
            fill={colors.red}
            stroke="#fff"
            strokeWidth={2}
          />
          <Rect
            x={bottleneck.cell[0] * scale - 22}
            y={bottleneck.cell[1] * scale + 12}
            width={44}
            height={15}
            rx={7.5}
            fill="#fff"
            stroke={colors.red}
            strokeWidth={0.8}
          />
          <SvgText
            x={bottleneck.cell[0] * scale}
            y={bottleneck.cell[1] * scale + 23}
            fontSize={8.5}
            fontWeight="bold"
            fill={colors.red}
            textAnchor="middle"
          >
            {`${bottleneck.count} peak`}
          </SvgText>
        </G>
      ) : null}

      {/* Violation pins — web's teardrop marker; the tip sits on the coordinate.
          The open pin renders last so it stays above overlapping pins. */}
      {[...violations]
        .sort(
          (a, b) =>
            (a.Vltn_ID === selectedViolationId ? 1 : 0) - (b.Vltn_ID === selectedViolationId ? 1 : 0)
        )
        .map((v) => {
          const isSelected = v.Vltn_ID === selectedViolationId;
          const color = v.severity === 'critical' ? colors.red : colors.accent;
          const s = (isSelected ? 32 : 26) / 24; // authored in a 24 viewBox, tip at (12, 22)
          const opacity = v.dimmed || (selectedViolationId != null && !isSelected) ? 0.3 : 1;
          return (
            <G
              key={v.Vltn_ID}
              onPress={() => onSelectViolation?.(v.Vltn_ID)}
              opacity={opacity}
              transform={`translate(${v.x * scale} ${v.y * scale}) scale(${s}) translate(-12 -22)`}
            >
              {isSelected ? (
                <Circle cx={12} cy={10} r={13} fill={color} fillOpacity={0.18} stroke="#1A2B6D" strokeWidth={1.6} />
              ) : null}
              <Path d="M12 2C8 2 5 5.2 5 9.2 5 14.5 12 22 12 22s7-7.5 7-12.8C19 5.2 16 2 12 2z" fill={color} stroke={isSelected ? '#1A2B6D' : 'none'} strokeWidth={isSelected ? 1.4 : 0} />
              <Path
                d="M9.3 9.3l5.4 5.4M14.7 9.3l-5.4 5.4"
                stroke="#FFFFFF"
                strokeWidth={1.6}
                strokeLinecap="round"
              />
            </G>
          );
        })}
    </G>
  );
}
