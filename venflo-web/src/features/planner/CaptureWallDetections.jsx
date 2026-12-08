import { useRef, useState } from 'react';
import { WALLS, wallPhotoUrl } from './captureFlow';
import { useContainBox, useMediaUrl } from './captureUi';

const COLORS = { center: '#38A5FF', side: '#41E391' };

export default function CaptureWallDetections({ capture, outlines, active, onPick }) {
  const [showOutlines, setShowOutlines] = useState(true);
  const natural = useRef({ width: 0, height: 0 });
  const [stageRef, box, measure] = useContainBox(natural);
  const available = WALLS.filter(({ key }) => capture?.photos?.[key]);
  const selected = available.find(({ key }) => key === active)
    || available.find(({ key }) => outlines?.[key]?.length)
    || available[0];
  const photo = capture?.photos?.[selected?.key];
  const src = useMediaUrl(wallPhotoUrl(photo));
  const visible = outlines?.[selected?.key] || [];
  if (!available.length || !Object.values(outlines || {}).some((walls) => walls.length)) return null;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md bg-white vf-card-shadow" aria-label="Wall detections">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <h3 className="text-lg font-bold text-venflo-blue">Wall detections</h3>
          <p className="mt-1 text-[13px] text-venflo-gray-500">Compare the outlines with the original photos.</p>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] font-semibold text-venflo-blue">
          <input type="checkbox" checked={showOutlines} onChange={(event) => setShowOutlines(event.target.checked)}
            className="size-4 accent-venflo-blue" />
          Show outlines
        </label>
      </div>

      <div ref={stageRef} className="relative flex min-h-[45vh] flex-1 items-center justify-center overflow-hidden bg-venflo-blue-dark p-2 lg:min-h-0">
        {src ? (
          <div className="relative" style={box.w ? { width: box.w, height: box.h } : undefined}>
            <img src={src} alt={`${selected.label} photo`}
              className="block h-full w-full object-contain"
              onLoad={(event) => {
                natural.current = {
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                };
                measure();
              }} />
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
              className={`rounded-md px-3 py-2.5 text-left text-[12.5px] font-bold text-venflo-blue
                motion-safe:transition vf-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue
                ${key === selected.key ? 'border-2 border-venflo-blue bg-venflo-navy-tint' : 'border border-venflo-border bg-white hover:bg-venflo-gray-50'}`}>
              {label}
              <span className="mt-0.5 block text-[11px] font-semibold text-venflo-green">
                {outlines?.[key]?.length || 0} outlined
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
