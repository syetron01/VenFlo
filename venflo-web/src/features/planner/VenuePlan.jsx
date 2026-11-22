import { WALLS } from './captureFlow';

const FRAME = { cx: 130, cy: 104, w: 148, h: 126 };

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

export default function VenuePlan({ captured, active, result }) {
  const { x0, y0, x1, y1 } = planBox(result);
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  // The camera is centered across from the selected wall.
  const walls = {
    front: { edge: [x0, y1, x1, y1], camera: [midX, y0 + 13], label: [midX, y1 + 18] },
    right: { edge: [x1, y0, x1, y1], camera: [x0 + 13, midY], label: [x1 + 30, midY + 3] },
    back: { edge: [x0, y0, x1, y0], camera: [midX, y1 - 13], label: [midX, y0 - 11] },
    left: { edge: [x0, y0, x0, y1], camera: [x1 - 13, midY], label: [x0 - 30, midY + 3] },
  };
  const selected = WALLS.find(({ key }) => key === active);
  const view = selected && walls[selected.wall];
  const showCamera = view && !result;

  return (
    <svg viewBox="0 0 260 208" className="w-full" role="img" aria-label={result
      ? `Room plan, ${result.width} by ${result.height} metres`
      : `Room plan. Stand centered across from the ${selected?.label.toLowerCase() || 'selected wall'}.`}>
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="var(--color-venflo-gray-50)" />
      {showCamera && (
        <polygon points={`${view.camera.join(',')} ${view.edge.slice(0, 2).join(',')} ${view.edge.slice(2).join(',')}`}
          fill="var(--color-venflo-blue)" fillOpacity="0.08" stroke="var(--color-venflo-blue)"
          strokeDasharray="3 3" strokeOpacity="0.35" />
      )}
      {WALLS.map(({ key, wall }) => {
        const { edge: [ax, ay, bx, by], label: [tx, ty] } = walls[wall];
        const selectedWall = key === active;
        const saved = captured.includes(key);
        const color = selectedWall ? 'var(--color-venflo-blue)'
          : saved ? 'var(--color-venflo-green)' : 'var(--color-venflo-gray-500)';
        return (
          <g key={key} fill={color}>
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke={color} strokeWidth={selectedWall || saved ? 3 : 1.5} />
            <text x={tx} y={ty} textAnchor="middle" className="font-mono" fontSize="9"
              fontWeight={selectedWall ? 700 : 500}>{wall.toUpperCase()}</text>
          </g>
        );
      })}
      {showCamera && <circle cx={view.camera[0]} cy={view.camera[1]} r="4.5"
        fill="var(--color-venflo-blue)" stroke="white" strokeWidth="1.5" />}
      {result?.doors?.map((door) => {
        const horizontal = door.wall === 'top' || door.wall === 'bottom';
        const scale = horizontal ? (x1 - x0) / result.width : (y1 - y0) / result.height;
        const offset = door.position * scale;
        const half = door.width * scale / 2;
        const x = horizontal ? x0 + offset : door.wall === 'left' ? x0 : x1;
        const y = horizontal ? door.wall === 'top' ? y0 : y1 : y0 + offset;
        const dx = horizontal ? half : 0;
        const dy = horizontal ? 0 : half;
        return <line key={door.id} x1={x - dx} y1={y - dy} x2={x + dx} y2={y + dy}
          stroke="var(--color-venflo-accent)" strokeWidth="4" />;
      })}
      {result && (
        <g className="font-mono" fontSize="11" fontWeight="700" fill="var(--color-venflo-blue)" textAnchor="middle">
          <text x={midX} y={midY - 2}>{result.width} m</text>
          <text x={midX} y={midY + 12}>× {result.height} m</text>
        </g>
      )}
    </svg>
  );
}
