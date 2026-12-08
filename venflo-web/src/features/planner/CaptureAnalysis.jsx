import { useEffect, useState } from 'react';
import { WALLS, wallPhotoUrl } from './captureFlow';
import { CaptureImg } from './captureUi';
import './captureAnalysis.css';

/* How long each photo holds the frame while the scan runs. */
const PHOTO_INTERVAL_MS = 1600;

export default function CaptureAnalysis({ capture, title, description, progress }) {
  const percent = progress?.percent ?? 1;
  const photos = capture?.photos || {};
  // Every captured wall is scanned in one pass, but the frame shows them one at
  // a time: interchanging shots read as a scan in progress, where a four-up
  // grid read as a static contact sheet.
  const shots = WALLS
    .map(({ key, label }) => ({ key, label, photo: photos[key] }))
    .filter(({ photo }) => photo?.url);
  const shotKey = shots.map((shot) => shot.key).join('|');

  const [index, setIndex] = useState(0);
  const count = shots.length;

  useEffect(() => {
    setIndex(0);
  }, [shotKey]);

  useEffect(() => {
    if (count <= 1) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), PHOTO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [count, shotKey]);

  const current = count > 0 ? shots[Math.min(index, count - 1)] : null;
  const step = (delta) => {
    if (count < 2) return;
    setIndex((i) => (i + delta + count) % count);
  };

  return (
    <div className="overflow-hidden rounded-md bg-white vf-card-shadow">
      <div className="relative overflow-hidden bg-venflo-blue-dark p-2">
        <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md bg-venflo-blue-dark/70">
          {current ? (
            <CaptureImg
              key={current.key}
              url={wallPhotoUrl(current.photo)}
              className="h-full w-full object-contain opacity-80"
            />
          ) : null}
          {current ? (
            <span className="absolute bottom-1.5 left-1.5 rounded bg-slate-950/70 px-2 py-1 text-[10px] font-semibold text-white">
              {current.label}
              {count > 1 ? ` · ${Math.min(index, count - 1) + 1}/${count}` : ''}
            </span>
          ) : null}

          {count > 1 ? (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label="Previous photo"
                className="absolute left-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/60 text-white hover:bg-slate-950/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label="Next photo"
                className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/60 text-white hover:bg-slate-950/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                ›
              </button>
              <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1" aria-hidden="true">
                {shots.map((shot, i) => (
                  <span
                    key={shot.key}
                    className={`size-1.5 rounded-full ${i === Math.min(index, count - 1) ? 'bg-white' : 'bg-white/35'}`}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="capture-scan-line" />
        </div>
      </div>
      <div className="bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div role="status">
            <h2 className="text-lg font-bold text-venflo-blue">{title}</h2>
            <p className="mt-1 text-sm text-venflo-gray-500">{progress?.message || description}</p>
          </div>
          <span className="shrink-0 rounded bg-venflo-navy-tint px-2 py-1 font-mono text-xs text-venflo-blue"
            aria-hidden="true">{percent}%</span>
        </div>
        <div role="progressbar" aria-label={title} aria-valuenow={percent}
          className="mt-4 h-1.5 overflow-hidden rounded-full bg-venflo-navy-tint">
          <div className="h-full rounded-full bg-venflo-blue motion-safe:transition-[width]"
            style={{ width: `${percent}%` }} />
        </div>
      </div>
    </div>
  );
}
