import { CORNERS } from './captureFlow';

// ---------------------------------------------------------------------------
// The survey plan — the one loud element on the screen.
//
// Room drawn top-down: front wall at the bottom, back at the top, so the
// corner names map to the positions they describe. Corner stations fill as
// they are photographed; the active station casts a sight-line across the room
// to the wall that shot has to capture; wall edges thicken as they are
// outlined and carry their measurement once one exists.
// ---------------------------------------------------------------------------

// The drawing area the room is fitted into. Square until the room has been
// measured, then redrawn to its real proportions — at that point the plan has
// stopped being a diagram of the task and become a drawing of the venue.
const FRAME = { cx: 130, cy: 104, w: 156, h: 140 };

function planBox(result) {
  const { cx, cy, w, h } = FRAME;
  let bw = w, bh = h;
  if (result?.width > 0 && result?.height > 0) {
    const scale = Math.min(w / result.width, h / result.height);
    bw = result.width * scale;
    bh = result.height * scale;
  }
  return { x0: cx - bw / 2, y0: cy - bh / 2, x1: cx + bw / 2, y1: cy + bh / 2 };
}

function cornerPoint(key, { x0, y0, x1, y1 }) {
  return {
    'Back-Left': [x0, y0], 'Back-Right': [x1, y0],
    'Front-Right': [x1, y1], 'Front-Left': [x0, y1],
  }[key];
}

function wallLine(wall, { x0, y0, x1, y1 }) {
  return {
    back: [x0, y0, x1, y0], front: [x0, y1, x1, y1],
    left: [x0, y0, x0, y1], right: [x1, y0, x1, y1],
  }[wall];
}

export default function VenuePlan({ captured, traced, active, onPick, result }) {
  const box = planBox(result);
  const { x0, y0, x1, y1 } = box;
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  const activeWall = active && CORNERS.find((c) => c.key === active)?.wall;

  // A view cone to the wall's two ends, not a sight-line to its midpoint. The
  // instruction is "get this wall's whole run in frame", and a single aimed
  // line reads as "point the camera diagonally at that spot" — which is the
  // very mistake that leaves a wall oblique and unmeasurable.
  const cone = active && !result && (() => {
    const [cx, cy] = cornerPoint(active, box);
    const [ax, ay, bx, by] = wallLine(activeWall, box);
    return `${cx},${cy} ${ax},${ay} ${bx},${by}`;
  })();

  return (
    <svg viewBox="0 0 260 208" className="w-full" role="img"
      aria-label="Plan of the room showing which corner to shoot and which wall to face">
      {/* Blueprint grid, kept faint — texture, not information. */}
      <defs>
        <pattern id="vp-grid" width="13" height="13" patternUnits="userSpaceOnUse">
          <path d="M13 0H0V13" fill="none" stroke="var(--color-venflo-border)" strokeWidth="0.5" />
        </pattern>
      </defs>
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="url(#vp-grid)" opacity="0.7" />

      {/* What the active station has to see: the whole target wall. */}
      {cone && (
        <polygon points={cone} fill="var(--color-venflo-accent)" fillOpacity="0.13"
          stroke="var(--color-venflo-accent)" strokeWidth="0.8"
          strokeDasharray="3 3" strokeOpacity="0.7" />
      )}

      {/* Walls. Hairline until outlined, then solid. */}
      {['back', 'front', 'left', 'right'].map((wall) => {
        const [ax, ay, bx, by] = wallLine(wall, box);
        const isTraced = Object.values(traced || {}).some((t) => t.label === wall);
        const isTarget = wall === activeWall;
        return (
          <line key={wall} x1={ax} y1={ay} x2={bx} y2={by}
            stroke={isTraced ? 'var(--color-venflo-green)'
              : isTarget ? 'var(--color-venflo-accent)' : 'var(--color-venflo-blue)'}
            strokeWidth={isTraced || isTarget ? 3.5 : 1.5}
            strokeLinecap="square" />
        );
      })}

      {/* Wall names, set in mono — they label a surveyed thing. */}
      {[['back', midX, y0 - 9, 'middle'], ['front', midX, y1 + 15, 'middle'],
        ['left', x0 - 8, midY, 'end'], ['right', x1 + 8, midY, 'start']]
        .map(([wall, tx, ty, anchor]) => (
          <text key={wall} x={tx} y={ty} textAnchor={anchor}
            className="font-mono" fontSize="8"
            letterSpacing="0.1em"
            fill={wall === activeWall ? 'var(--color-venflo-accent)' : 'var(--color-venflo-gray-500)'}
            fontWeight={wall === activeWall ? 700 : 400}
            dominantBaseline={anchor === 'middle' ? 'auto' : 'middle'}>
            {wall.toUpperCase()}
          </text>
        ))}

      {/* Measured dimensions replace nothing — they arrive where the room is. */}
      {result && (
        <g className="font-mono" fontSize="11" fontWeight="700"
          fill="var(--color-venflo-blue)" textAnchor="middle">
          <text x={midX} y={midY - 2}>{result.width} m</text>
          <text x={midX} y={midY + 12}>× {result.height} m</text>
        </g>
      )}

      {/* Corner stations, in shooting order. */}
      {CORNERS.map((c) => {
        const [cx, cy] = cornerPoint(c.key, box);
        const shot = captured.includes(c.key);
        const isActive = c.key === active;
        return (
          <g key={c.key} onClick={() => onPick(c.key)}
            className="cursor-pointer" role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(c.key); } }}
            aria-label={`${c.key}, face the ${c.wall} wall${shot ? ', photographed' : ''}`}>
            {isActive && (
              <circle cx={cx} cy={cy} r="12" fill="none"
                stroke="var(--color-venflo-accent)" strokeWidth="1.5" opacity="0.5" />
            )}
            <circle cx={cx} cy={cy} r="8.5"
              fill={shot ? 'var(--color-venflo-blue)' : 'white'}
              stroke={isActive ? 'var(--color-venflo-accent)' : 'var(--color-venflo-blue)'}
              strokeWidth="2" />
            <text x={cx} y={cy + 3.2} textAnchor="middle" className="font-mono"
              fontSize="9" fontWeight="700"
              fill={shot ? 'white' : 'var(--color-venflo-blue)'}>{c.n}</text>
          </g>
        );
      })}
    </svg>
  );
}
