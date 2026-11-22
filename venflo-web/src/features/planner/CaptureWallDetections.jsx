import { useState } from 'react';
import { WALLS, wallPhotoUrl } from './captureFlow';
import { useMediaUrl } from './captureUi';

const COLORS = { center: '#38A5FF', side: '#41E391' };

export default function CaptureWallDetections({ capture, outlines, active, onPick }) {
  const [showOutlines, setShowOutlines] = useState(true);
  const available = WALLS.filter(({ key }) => capture?.photos?.[key]);
  const selected = available.find(({ key }) => key === active)
    || available.find(({ key }) => outlines?.[key]?.length)
    || available[0];
  const photo = capture?.photos?.[selected?.key];
  const src = useMediaUrl(wallPhotoUrl(photo));
  const visible = outlines?.[selected?.key] || [];
  if (!available.length || !Object.values(outlines || {}).some((walls) => walls.length)) return null;

  return (
    <section className="overflow-hidden rounded-xl border border-venflo-border" aria-label="Wall detections">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div>
          <h3 className="text-base font-bold text-venflo-blue">Wall detections</h3>
          <p className="mt-1 text-xs text-venflo-gray-500">Compare the outlines with the original photos.</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-venflo-blue">
          <input type="checkbox" checked={showOutlines} onChange={(event) => setShowOutlines(event.target.checked)}
            className="size-4 accent-venflo-blue" />
          Show outlines
        </label>
      </div>

      <div className="grid min-h-36 place-items-center bg-venflo-blue-dark">
        {src ? (
          <div className="relative max-w-full">
            <img src={src} alt={`${selected.label} photo`} className="block max-h-[32rem] max-w-full" />
            {showOutlines && visible.length > 0 && (
              <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1 1"
                preserveAspectRatio="none" role="img"
                aria-label={visible.map((wall) =>
                  `${wall.label} wall (${wall.position === 'center' ? 'blue' : 'green'}${wall.source === 'planner' ? ', manual trace' : ''})`).join(', ')}>
                {visible.map((wall, i) => {
                  const color = COLORS[wall.position];
                  return (
                    <polygon key={`${wall.label}-${i}`} points={wall.points.map((point) => point.join(',')).join(' ')}
                      fill={color} fillOpacity="0.27" stroke={color} strokeWidth="2"
                      strokeDasharray={wall.source === 'planner' ? '6 4' : undefined} vectorEffect="non-scaling-stroke" />
                  );
                })}
              </svg>
            )}
          </div>
        ) : <p className="px-4 py-6 text-sm text-white/80">{selected.label} preview</p>}
      </div>

      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-venflo-gray-700">
          <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ backgroundColor: COLORS.center }} />Center wall</span>
          <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ backgroundColor: COLORS.side }} />Left and right walls</span>
          {visible.some((wall) => wall.source === 'planner') && <span>Dashed outline · Manual trace</span>}
          {visible.length === 0 && <span role="status">No walls outlined in this photo.</span>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Detection photos">
          {available.map(({ key, label }) => (
            <button key={key} type="button" aria-pressed={key === selected.key} onClick={() => onPick(key)}
              aria-label={`${label}, ${outlines?.[key]?.length || 0} outlined`}
              className={`rounded-lg border px-2.5 py-2 text-xs font-semibold text-venflo-blue
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue
                ${key === selected.key ? 'border-venflo-blue bg-venflo-navy-tint' : 'border-venflo-border hover:bg-venflo-gray-50'}`}>
              {label}
              <span className="block text-[11px] font-normal text-venflo-gray-500">
                {outlines?.[key]?.length || 0} outlined
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
