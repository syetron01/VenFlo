/**
 * BlueprintVenue — architectural floor-plan rendering of the venue shell.
 *
 * Conventions (standard architectural drafting):
 *  - Walls: double parallel lines (wall assemblies); exterior walls thick
 *  - Doors: leaf line + quarter-circle swing arc; wall breaks at the opening
 *  - Windows: openings with thin glazing lines + jamb ticks
 *  - Dimensions: extension lines + 45° ticks + centered numbers, outside walls
 *
 * Elements are data-driven:
 *   doors:   { id, wall, position, width, type, hinge, swing }
 *   windows: { id, wall, position, width }
 * wall ∈ 'bottom' | 'top' | 'left' | 'right'; position = center of opening (m).
 * hinge ∈ 'left' | 'right' (horizontal walls) or 'top' | 'bottom' (vertical walls).
 *
 * All props in meters; `scale` = pixels per meter.
 */

import { useState } from 'react';
import ArchitectureVenue from './ArchitectureVenue';
import { Group, Line, Arc, Rect, Text, Circle } from 'react-konva';
import { doorOrientation, openingSegment, partitionPolygons } from '../../utils/venueGeometry';
import { openingDragBound } from './openingDrag';

const WALL_T = 0.25;      // exterior wall thickness (m)
const C_LINE = '#1B1D29'; // linework color (dark navy, blueprint style)
const C_DIM = '#6B7280';  // dimension/annotation color
const C_SEL = '#1A2B6D';  // selection highlight

/* Door type highlighting: entrances green, exits red, other doors neutral */
const DOOR_TYPE_COLORS = { entrance: '#1E8E5A', exit: '#D33B3B' };
const DOOR_LABEL_W = 56;
const DOOR_LABEL_H = 15;

/* Door geometry: [wall][hinge][swing] → { arcRotation, leaf vector (unit, y-down) } */
const DOOR_MAP = {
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

const WALLS = ['bottom', 'top', 'left', 'right'];

function segmentsAlong(from, to, openings) {
  const result = [];
  let cur = from;
  const sorted = [...openings].sort((a, b) => a.start - b.start);
  for (const o of sorted) {
    if (o.start > cur) result.push([cur, o.start]);
    cur = Math.max(cur, o.end);
  }
  if (cur < to) result.push([cur, to]);
  return result;
}

export default function BlueprintVenue({
  width, height, doors = [], windows = [], columns = [], partitions = [], boundary = null, scale = 25,
  selected = null, onSelect = () => {}, onMove = () => {},
  dimensions = true,
  interactive = true, // false → read-only shell (Simulation / Flow Analytics)
}) {
  const W = width * scale;
  const H = height * scale;
  const t = WALL_T * scale;
  const dim1 = 1.2 * scale;
  const dim2 = 2.0 * scale;
  const isPolygon = boundary?.kind === 'polygon' && (boundary.points || []).length >= 3;
  const boundaryPoints = isPolygon ? boundary.points : null;

  /* Opening segment along an irregular boundary edge (metres → px). */
  const edgeSegmentPx = (opening) => {
    return openingSegment(opening,{ width,height,boundary })?.map(value=>value*scale);
  };

  /* Live drag preview: wall openings follow the mouse; the node itself stays
     Konva-owned until drag end (React prop updates mid-drag corrupt Konva's
     drag offsets — so we preview via the wall gaps and commit on drop). */
  const [dragPreview, setDragPreview] = useState(null); // { kind, id, position }
  if(boundary?.architecture)return <ArchitectureVenue boundary={boundary} width={width} height={height} scale={scale} dimensions={dimensions}/>;

  /* Openings per wall — dragged element uses its preview position */
  const positionOf = (kind, id, fallback) =>
    dragPreview && dragPreview.kind === kind && dragPreview.id === id ? dragPreview.position : fallback;
  const openingsFor = (wall) => [
    ...doors.filter((d) => d.wall === wall).map((d) => {
      const p = positionOf('door', d.id, d.position);
      return { start: p - d.width / 2, end: p + d.width / 2 };
    }),
    ...windows.filter((w) => w.wall === wall).map((w) => {
      const p = positionOf('window', w.id, w.position);
      return { start: p - w.width / 2, end: p + w.width / 2 };
    }),
  ];
  const segs = Object.fromEntries(WALLS.map((w) => [w, segmentsAlong(0, (w === 'bottom' || w === 'top') ? width : height, openingsFor(w))]));

  /* Drag helpers */
  const clampPosition = (wall, draggedPx, elWidth) => {
    const lengthPx = (wall === 'bottom' || wall === 'top') ? W : H;
    const margin = 0.5 * scale;
    const halfW = (elWidth * scale) / 2;
    const min = margin + halfW;
    const max = lengthPx - margin - halfW;
    const v = (wall === 'bottom' || wall === 'top') ? draggedPx.x : draggedPx.y;
    return Math.min(max, Math.max(min, v)) / scale;
  };

  const wallLines = {
    bottom: (s, e, i) => (
      <Group key={`bw${i}`}>
        <Line points={[s * scale, H, e * scale, H]} stroke={C_LINE} strokeWidth={3} />
        <Line points={[s * scale, H - t, e * scale, H - t]} stroke={C_LINE} strokeWidth={2} />
      </Group>
    ),
    top: (s, e, i) => (
      <Group key={`tw${i}`}>
        <Line points={[s * scale, 0, e * scale, 0]} stroke={C_LINE} strokeWidth={3} />
        <Line points={[s * scale, t, e * scale, t]} stroke={C_LINE} strokeWidth={2} />
      </Group>
    ),
    left: (s, e, i) => (
      <Group key={`lw${i}`}>
        <Line points={[0, s * scale, 0, e * scale]} stroke={C_LINE} strokeWidth={3} />
        <Line points={[t, s * scale, t, e * scale]} stroke={C_LINE} strokeWidth={2} />
      </Group>
    ),
    right: (s, e, i) => (
      <Group key={`rw${i}`}>
        <Line points={[W, s * scale, W, e * scale]} stroke={C_LINE} strokeWidth={3} />
        <Line points={[W - t, s * scale, W - t, e * scale]} stroke={C_LINE} strokeWidth={2} />
      </Group>
    ),
  };

  return (
    <Group>
      {isPolygon?<Line points={boundaryPoints.flatMap(([x,y])=>[x*scale,y*scale])} closed fill="#FFFFFF" listening={false}/>:<Rect width={W} height={H} fill="#FFFFFF" listening={false}/>}
      {/* ============ WALLS / BOUNDARY ============ */}
      {isPolygon ? (
        <Line
          points={boundaryPoints.flatMap(([x, y]) => [x * scale, y * scale])}
          closed
          stroke={C_LINE}
          strokeWidth={3}
          listening={false}
        />
      ) : (
        WALLS.map((wall) => segs[wall].map(([s, e], i) => wallLines[wall](s, e, i)))
      )}

      {/* ============ STRUCTURAL COLUMNS ============ */}
      {columns.map((column, index) => column.shape === 'circle' ? (
        <Circle key={column.id || `column-${index}`} x={(Number(column.x)+Number(column.width)/2)*scale}
          y={(Number(column.y)+Number(column.height)/2)*scale} radius={Number(column.width)*scale/2}
          fill="#4A5568" stroke={C_LINE} strokeWidth={1} listening={false} />
      ) : (
        <Rect
          key={column.id || `column-${index}`}
          x={Number(column.x) * scale}
          y={Number(column.y) * scale}
          width={Math.max(Number(column.width) * scale, 2)}
          height={Math.max(Number(column.height) * scale, 2)}
          fill="#4A5568"
          stroke={C_LINE}
          strokeWidth={1}
          listening={false}
        />
      ))}
      {partitions.flatMap(partition=>partitionPolygons(partition).map((points,index)=>(
        <Line key={`${partition.id}-${index}`} points={points.flatMap(p=>p.map(value=>value*scale))}
          closed fill="#4A5568" stroke={C_LINE} strokeWidth={1} listening={false}/>
      )))}

      {/* ============ DOORS ON AN IRREGULAR BOUNDARY ============ */}
      {isPolygon && doors.map((door) => {
        const points = edgeSegmentPx(door);
        if (!points) return null;
        const isSel = selected?.kind === 'door' && selected?.id === door.id;
        const typeColor = DOOR_TYPE_COLORS[door.type] || C_LINE;
        return (
          <Line key={door.id} points={points} stroke={isSel ? C_SEL : typeColor}
            strokeWidth={4} listening={false} />
        );
      })}

      {/* ============ WINDOWS ON AN IRREGULAR BOUNDARY ============ */}
      {isPolygon && windows.map((win) => {
        const points = edgeSegmentPx(win);
        if (!points) return null;
        return (
          <Line key={win.id} points={points} stroke="#4FA8E8" strokeWidth={2.5} listening={false} />
        );
      })}

      {/* ============ DOORS ============ */}
      {!isPolygon && doors.map((door) => {
        const halfW = (door.width / 2) * scale;
        const isSel = selected?.kind === 'door' && selected?.id === door.id;
        const typeColor = DOOR_TYPE_COLORS[door.type] || null;
        const doorStroke = isSel ? C_SEL : (typeColor || C_LINE);
        const { hinge, swing } = doorOrientation(door);
        const map = DOOR_MAP[door.wall]?.[hinge]?.[swing];
        if (!map) return null;
        // Group anchored at opening center on the wall; children use relative coords
        const gx = door.wall === 'bottom' || door.wall === 'top' ? door.position * scale : (door.wall === 'left' ? 0 : W);
        const gy = door.wall === 'bottom' || door.wall === 'top' ? (door.wall === 'bottom' ? H : 0) : door.position * scale;
        // hinge offset relative to group origin (opening center)
        const hingeRel = {
          bottom: { x: hinge === 'left' ? -halfW : halfW, y: 0 },
          top: { x: hinge === 'left' ? -halfW : halfW, y: 0 },
          left: { x: 0, y: hinge === 'top' ? -halfW : halfW },
          right: { x: 0, y: hinge === 'top' ? -halfW : halfW },
        }[door.wall];
        const leafEnd = { x: hingeRel.x + map.leaf[0] * door.width * scale, y: hingeRel.y + map.leaf[1] * door.width * scale };
        // Jamb ticks (relative): at ±halfW along the wall axis
        const jambA = door.wall === 'bottom' || door.wall === 'top' ? { x: -halfW, y: 0 } : { x: 0, y: -halfW };
        const jambB = door.wall === 'bottom' || door.wall === 'top' ? { x: halfW, y: 0 } : { x: 0, y: halfW };
        // Jamb tick spans across the wall band: from outer face inward by t, oriented per wall
        const tick = (at) => {
          const horiz = door.wall === 'bottom' || door.wall === 'top';
          if (door.wall === 'bottom') return <Line points={[at.x, 0, at.x, -t]} stroke={doorStroke} strokeWidth={1.5} />;
          if (door.wall === 'top') return <Line points={[at.x, 0, at.x, t]} stroke={doorStroke} strokeWidth={1.5} />;
          if (door.wall === 'left') return <Line points={[0, at.y, t, at.y]} stroke={doorStroke} strokeWidth={1.5} />;
          return <Line points={[0, at.y, -t, at.y]} stroke={doorStroke} strokeWidth={1.5} />;
        };
        // Type label pill just outside the wall (entrance green / exit red).
        // Left-wall labels sit past the left dimension text to avoid overlap.
        const labelPos = {
          bottom: { x: -DOOR_LABEL_W / 2, y: t + 3 },
          top: { x: -DOOR_LABEL_W / 2, y: -t - 3 - DOOR_LABEL_H },
          left: { x: -t - 18 - DOOR_LABEL_W, y: -DOOR_LABEL_H / 2 },
          right: { x: t + 3, y: -DOOR_LABEL_H / 2 },
        }[door.wall];
        // Invisible hit zone: opening + swing arc + padding (thin lines are hard to click)
        const pad = 10;
        const hitX = Math.min(-halfW, leafEnd.x) - pad;
        const hitY = Math.min(0, leafEnd.y) - pad;
        const hitW = Math.max(halfW, leafEnd.x) - hitX + pad;
        const hitH = Math.max(0, leafEnd.y) - hitY + pad;
        return (
          <Group key={door.id} x={gx} y={gy}
            draggable={interactive} listening={interactive}
            onClick={(e) => { e.cancelBubble = true; onSelect({ kind: 'door', id: door.id }); }}
            onTap={(e) => { e.cancelBubble = true; onSelect({ kind: 'door', id: door.id }); }}
            onDblClick={(e) => { e.cancelBubble = true; onSelect({ kind: 'door', id: door.id, dblClick: true }); }}
            onDblTap={(e) => { e.cancelBubble = true; onSelect({ kind: 'door', id: door.id, dblClick: true }); }}
            dragBoundFunc={function (pos) {
              return openingDragBound(pos, this.getParent().getAbsoluteTransform(), door.wall, { x: gx, y: gy });
            }}
            onDragMove={(e) => {
              // Hard-enforce wall attachment every frame (belt & braces with dragBoundFunc)
              const horiz = door.wall === 'bottom' || door.wall === 'top';
              if (horiz) e.target.y(gy); else e.target.x(gx);
              // Preview-only: wall gap follows the mouse; node stays Konva-owned
              const newPos = clampPosition(door.wall, e.target.position(), door.width);
              setDragPreview({ kind: 'door', id: door.id, position: newPos });
            }}
            onDragEnd={(e) => {
              const horiz = door.wall === 'bottom' || door.wall === 'top';
              const p = e.target.position(); // absolute dragged position
              if (horiz) e.target.y(gy); else e.target.x(gx);
              const finalPos = clampPosition(door.wall, p, door.width);
              setDragPreview(null);
              onMove({ kind: 'door', id: door.id }, finalPos, { final: true });
              // Force the node to the committed position immediately (don't rely on re-render)
              e.target.position(horiz ? { x: finalPos * scale, y: gy } : { x: gx, y: finalPos * scale });
            }}
          >
            <Rect x={hitX} y={hitY} width={hitW} height={hitH} fill="transparent" />
            <Line points={[hingeRel.x, hingeRel.y, leafEnd.x, leafEnd.y]} stroke={doorStroke} strokeWidth={isSel ? 2.5 : (typeColor ? 2 : 1.5)} />
            <Arc x={hingeRel.x} y={hingeRel.y} innerRadius={door.width * scale} outerRadius={door.width * scale}
              angle={90} rotation={map.rot} stroke={isSel ? C_SEL : (typeColor || C_DIM)} strokeWidth={isSel ? 2 : (typeColor ? 1.5 : 1)} />
            {tick(jambA)}
            {tick(jambB)}
            {isSel && <Line points={[hingeRel.x - 9, hingeRel.y, hingeRel.x + 9, hingeRel.y]} stroke={C_SEL} strokeWidth={2} dash={[4, 3]} />}
            {/* ENTRANCE / EXIT label pill outside the wall */}
            {typeColor && (
              <Group listening={false} x={labelPos.x} y={labelPos.y}>
                <Rect width={DOOR_LABEL_W} height={DOOR_LABEL_H} fill="white" opacity={0.92} cornerRadius={3}
                  stroke={typeColor} strokeWidth={0.8} />
                <Text width={DOOR_LABEL_W} height={DOOR_LABEL_H} align="center" verticalAlign="middle"
                  text={door.type.toUpperCase()} fontSize={8.5} fontStyle="bold" fill={typeColor}
                  fontFamily="'IBM Plex Mono', monospace" />
              </Group>
            )}
          </Group>
        );
      })}

      {/* ============ WINDOWS ============ */}
      {!isPolygon && windows.map((win) => {
        const halfW = (win.width / 2) * scale;
        const isSel = selected?.kind === 'window' && selected?.id === win.id;
        const gx = win.wall === 'bottom' || win.wall === 'top' ? win.position * scale : (win.wall === 'left' ? 0 : W);
        const gy = win.wall === 'bottom' || win.wall === 'top' ? (win.wall === 'bottom' ? H : 0) : win.position * scale;
        const glazing = {
          left: [
            <Line key="g1" points={[t * 0.35, -halfW, t * 0.35, halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="g2" points={[t * 0.65, -halfW, t * 0.65, halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="j1" points={[0, -halfW, t, -halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
            <Line key="j2" points={[0, halfW, t, halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
          ],
          right: [
            <Line key="g1" points={[-t * 0.35, -halfW, -t * 0.35, halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="g2" points={[-t * 0.65, -halfW, -t * 0.65, halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="j1" points={[0, -halfW, -t, -halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
            <Line key="j2" points={[0, halfW, -t, halfW]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
          ],
          bottom: [
            <Line key="g1" points={[-halfW, -t * 0.35, halfW, -t * 0.35]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="g2" points={[-halfW, -t * 0.65, halfW, -t * 0.65]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="j1" points={[-halfW, 0, -halfW, -t]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
            <Line key="j2" points={[halfW, 0, halfW, -t]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
          ],
          top: [
            <Line key="g1" points={[-halfW, t * 0.35, halfW, t * 0.35]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="g2" points={[-halfW, t * 0.65, halfW, t * 0.65]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={isSel ? 2 : 1} />,
            <Line key="j1" points={[-halfW, 0, -halfW, t]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
            <Line key="j2" points={[halfW, 0, halfW, t]} stroke={isSel ? C_SEL : C_LINE} strokeWidth={1.5} />,
          ],
        }[win.wall];
        const horiz = win.wall === 'bottom' || win.wall === 'top';
        const pad = 10;
        return (
          <Group key={win.id} x={gx} y={gy}
            draggable={interactive} listening={interactive}
            onClick={(e) => { e.cancelBubble = true; onSelect({ kind: 'window', id: win.id }); }}
            onTap={(e) => { e.cancelBubble = true; onSelect({ kind: 'window', id: win.id }); }}
            onDblClick={(e) => { e.cancelBubble = true; onSelect({ kind: 'window', id: win.id, dblClick: true }); }}
            onDblTap={(e) => { e.cancelBubble = true; onSelect({ kind: 'window', id: win.id, dblClick: true }); }}
            dragBoundFunc={function (pos) {
              return openingDragBound(pos, this.getParent().getAbsoluteTransform(), win.wall, { x: gx, y: gy });
            }}
            onDragMove={(e) => {
              // Hard-enforce wall attachment every frame
              if (horiz) e.target.y(gy); else e.target.x(gx);
              const newPos = clampPosition(win.wall, e.target.position(), win.width);
              setDragPreview({ kind: 'window', id: win.id, position: newPos });
            }}
            onDragEnd={(e) => {
              const p = e.target.position(); // absolute dragged position
              if (horiz) e.target.y(gy); else e.target.x(gx);
              const finalPos = clampPosition(win.wall, p, win.width);
              setDragPreview(null);
              onMove({ kind: 'window', id: win.id }, finalPos, { final: true });
              // Force the node to the committed position immediately (don't rely on re-render)
              e.target.position(horiz ? { x: finalPos * scale, y: gy } : { x: gx, y: finalPos * scale });
            }}
          >
            {/* Invisible hit zone: opening + wall band + padding */}
            <Rect
              x={horiz ? -halfW - pad : -t - pad}
              y={horiz ? -t - pad : -halfW - pad}
              width={horiz ? halfW * 2 + pad * 2 : t * 2 + pad * 2}
              height={horiz ? t * 2 + pad * 2 : halfW * 2 + pad * 2}
              fill="transparent"
            />
            {glazing}
          </Group>
        );
      })}

      {/* ============ DIMENSIONS ============ */}
      {dimensions && <>
      <Group listening={false}>
        <Line points={[0, H + dim1, W, H + dim1]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[0, H, 0, H + dim1]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[W, H, W, H + dim1]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[0, H + dim1, -6, H + dim1 + 6]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[W, H + dim1, W + 6, H + dim1 + 6]} stroke={C_DIM} strokeWidth={1} />
        <Text x={W / 2 - 20} y={H + dim1 + 4} width={40} align="center" text={width.toFixed(2)}
          fontSize={10} fill={C_LINE} fontFamily="'Space Grotesk', sans-serif" />
      </Group>
      <Group listening={false}>
        <Line points={[-dim1, 0, -dim1, H]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[-dim1, 0, 0, 0]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[-dim1, H, 0, H]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[-dim1, 0, -dim1 - 6, 6]} stroke={C_DIM} strokeWidth={1} />
        <Line points={[-dim1, H, -dim1 - 6, H - 6]} stroke={C_DIM} strokeWidth={1} />
        <Text x={-dim1 - 24} y={H / 2 - 18} width={36} align="center" rotation={-90} text={height.toFixed(2)}
          fontSize={10} fill={C_LINE} fontFamily="'Space Grotesk', sans-serif" />
      </Group>
      </>}
    </Group>
  );
}
