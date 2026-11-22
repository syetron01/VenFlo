import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Btn, CaptureImg } from './captureUi';
import { WALLS, wallPhotoUrl } from './captureFlow';

export default function CapturePhotos({ capture, active, busy, onPick, onUpload, onContinue, editorHref }) {
  const input = useRef(null);
  const hintId = useId();
  const [pending, setPending] = useState(null);
  const photos = capture?.photos || {};
  const count = capture?.captured_corners?.length || 0;
  const allCaptured = count === WALLS.length;
  const wall = WALLS.find(({ key }) => key === active) || WALLS[0];
  const shot = photos[wall.key];
  const warning = shot?.quality?.warnings?.[0];
  const advisory = shot?.quality?.advisories?.[0];

  useEffect(() => () => {
    if (pending) URL.revokeObjectURL(pending.url);
  }, [pending]);

  const chooseFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    setPending({ key: wall.key, url: URL.createObjectURL(file) });
    try {
      await onUpload(wall.key, file);
    } finally {
      setPending(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-venflo-blue">
            {allCaptured ? 'All four wall photos saved' : 'Photograph each wall'}
          </h2>
          <p className="mt-1 max-w-lg text-sm text-venflo-gray-500">
            {allCaptured ? 'Check the framing on each photo, then confirm the scale.'
              : 'Stand centered across from the wall and face it straight on. Keep the full wall and both adjoining edges in frame.'}
          </p>
        </div>
        <span className="rounded-full bg-venflo-navy-tint px-3 py-1 font-mono text-xs font-semibold text-venflo-blue">
          {count} / {WALLS.length} saved
        </span>
      </div>

      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={chooseFile} />

      <div className="overflow-hidden rounded-xl border border-venflo-border">
        <div className="relative grid h-[clamp(12rem,38vw,24rem)] place-items-center bg-venflo-blue-dark">
          {pending?.key === wall.key ? (
            <img src={pending.url} alt={wall.label} className="absolute inset-0 size-full object-contain" />
          ) : shot ? (
            <CaptureImg url={wallPhotoUrl(shot)} alt={wall.label} className="absolute inset-0 size-full object-contain" />
          ) : (
            <div className="grid place-items-center gap-3 px-4 text-center text-white/75">
              <div className="relative h-16 w-28 rounded-sm border border-white/40 bg-white/5" aria-hidden="true">
                <div className="absolute inset-y-2 left-[20%] right-[20%] border border-sky-300/80 bg-sky-400/15" />
                <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/30" />
              </div>
              <p className="text-xs">Keep the floor and ceiling lines visible</p>
            </div>
          )}
          {busy === wall.key && (
            <div className="absolute inset-0 overflow-hidden bg-venflo-blue-dark/40" aria-hidden="true">
              <div className="capture-scan-line" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-4">
          <div>
            <p className="text-sm font-semibold text-venflo-blue">{wall.label}</p>
            {warning ? <p className="mt-0.5 text-xs text-venflo-red">{warning}</p>
              : advisory && <p className="mt-0.5 text-xs text-[#7A5410]">{advisory}</p>}
          </div>
          <Btn type="button" onClick={() => input.current?.click()} disabled={!!busy}>
            {busy === wall.key ? 'Checking photo…' : shot ? 'Replace photo' : 'Choose photo'}
          </Btn>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Wall photos">
        {WALLS.map(({ key, label }) => {
          const photo = photos[key];
          const needsRetake = photo?.quality?.usable === false;
          const status = needsRetake ? 'Retake advised' : photo ? 'Saved' : 'Add photo';
          return (
            <button key={key} type="button" onClick={() => onPick(key)} disabled={!!busy}
              aria-pressed={key === wall.key} aria-label={`${label}, ${status.toLowerCase()}`}
              className={`flex min-w-0 items-center gap-2 rounded-lg border p-2 text-left
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue
                ${key === wall.key ? 'border-venflo-blue bg-venflo-navy-tint'
                  : 'border-venflo-border bg-white hover:bg-venflo-gray-50'}`}>
              <div className="hidden size-8 shrink-0 overflow-hidden rounded bg-venflo-gray-100 md:block">
                {photo && <CaptureImg url={wallPhotoUrl(photo)} className="size-full object-cover" />}
              </div>
              <span>
                <span className="block text-xs font-semibold text-venflo-blue">{label}</span>
                <span className={`block text-[11px] ${needsRetake ? 'text-venflo-red' : 'text-venflo-gray-500'}`}>
                  {status}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="sticky bottom-0 z-10 mt-5 border-t border-venflo-border bg-white py-4">
        <p id={hintId} role="status" className="mb-3 text-[13px] text-venflo-gray-500">
          {busy ? 'Saving your photo and checking its quality…'
            : allCaptured ? 'Next, confirm a known measurement to set the scale.'
              : `Add all 4 wall photos to continue (${count}/4 saved).`}
        </p>
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Btn type="button" onClick={onContinue} disabled={!allCaptured || !!busy} aria-describedby={hintId}>
            Continue to the scale
          </Btn>
          <Link to={editorHref} className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue sm:ml-auto">
            Skip and type the dimensions instead
          </Link>
        </div>
      </div>
    </div>
  );
}
