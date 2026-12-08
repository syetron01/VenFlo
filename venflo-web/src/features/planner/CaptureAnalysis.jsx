import { WALLS, wallPhotoUrl } from './captureFlow';
import { CaptureImg } from './captureUi';
import './captureAnalysis.css';

export default function CaptureAnalysis({ capture, title, description, active, progress }) {
  const percent = progress?.percent ?? 1;
  const photos = capture?.photos || {};
  const wall = WALLS.find(({ key }) => key === active && photos[key])
    || WALLS.find(({ key }) => photos[key]);
  const photo = photos[wall?.key];

  return (
    <div className="overflow-hidden rounded-[--radius-lg] bg-white vf-card-shadow">
      <div className="relative grid h-[clamp(12rem,35vw,22rem)] place-items-center overflow-hidden bg-venflo-blue-dark">
        {photo?.url && <CaptureImg url={wallPhotoUrl(photo)} className="absolute inset-0 size-full object-contain opacity-80" />}
        <div className="absolute inset-0 overflow-hidden bg-venflo-blue-dark/30" aria-hidden="true">
          <div className="capture-scan-line" />
        </div>
        {wall && <span className="absolute bottom-3 left-3 rounded bg-slate-950/80 px-2.5 py-1.5 text-xs font-semibold text-white">
          {wall.label}
        </span>}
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
