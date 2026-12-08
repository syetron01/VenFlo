import { WALLS, wallPhotoUrl } from './captureFlow';
import { CaptureImg } from './captureUi';
import './captureAnalysis.css';

export default function CaptureAnalysis({ capture, title, description, progress }) {
  const percent = progress?.percent ?? 1;
  const photos = capture?.photos || {};
  // Every captured wall is shown together and scanned in one pass.
  const shots = WALLS
    .map(({ key, label }) => ({ key, label, photo: photos[key] }))
    .filter(({ photo }) => photo?.url);

  return (
    <div className="overflow-hidden rounded-md bg-white vf-card-shadow">
      <div className="relative overflow-hidden bg-venflo-blue-dark p-2">
        <div className={`grid gap-2 ${shots.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {shots.length > 0 ? shots.map(({ key, label, photo }) => (
            <div key={key}
              className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md bg-venflo-blue-dark/70">
              <CaptureImg url={wallPhotoUrl(photo)} className="h-full w-full object-contain opacity-80" />
              <span className="absolute bottom-1.5 left-1.5 rounded bg-slate-950/70 px-2 py-1 text-[10px] font-semibold text-white">
                {label}
              </span>
            </div>
          )) : (
            <div className="aspect-[4/3] rounded-md bg-venflo-blue-dark/70" />
          )}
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
