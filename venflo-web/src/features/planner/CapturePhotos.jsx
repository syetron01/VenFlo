import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Btn, CaptureImg, Eyebrow } from './captureUi';
import { CORNERS } from './captureFlow';

/**
 * Step 01 — the guided capture loop. One corner at a time, in shooting order:
 * the card is always the shot the capture still needs, the strip is what has
 * already been taken, and the planner never assigns corners.
 */
export default function CapturePhotos({ capture, active, busy, onPick, onUpload, onContinue, editorHref }) {
  const cornerInput = useRef(null);
  const photos = capture?.photos || {};
  const captured = capture?.captured_corners || [];
  const allCaptured = captured.length === CORNERS.length;
  const corner = CORNERS.find((c) => c.key === active) || CORNERS[0];
  const shot = photos[corner.key];
  const warn = shot?.quality?.warnings || [];
  const advise = shot?.quality?.advisories || [];

  return (
    <div>
      <Eyebrow>Step 01</Eyebrow>
      <h2 className="text-[17px] font-bold text-venflo-blue mt-1">
        {allCaptured ? 'All four corners captured' : `Corner ${corner.n} of 4`}
      </h2>
      <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
        {allCaptured ? 'Review your photos below, then continue to confirm the scale.' : (
          <>
            Shoot clockwise. Stand at <strong className="font-mono">{corner.key}</strong> and
            face the <strong>{corner.wall} wall</strong> square-on, with its full run and
            the floor line in frame.
          </>
        )}
      </p>

      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        ref={(el) => { cornerInput.current = el; }}
        onChange={(e) => { onUpload(corner.key, e.target.files?.[0]); e.target.value = ''; }} />

      <div className="rounded-[--radius-md] border-2 border-venflo-border overflow-hidden bg-white">
        <div className="relative aspect-video bg-venflo-gray-100">
          {shot ? (
            <CaptureImg url={shot.url} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-content-center font-mono text-[34px] text-venflo-gray-300">
              {corner.n}
            </span>
          )}
          {busy === corner.key && (
            <span className="absolute inset-0 bg-white/80 grid place-content-center font-mono text-[11px] tracking-wider">
              CHECKING
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 px-3 py-2.5 border-t border-venflo-border">
          <div className="mr-auto min-w-0">
            <p className="font-mono text-[11px] tracking-wide text-venflo-gray-700">
              {corner.key.toUpperCase()} · FACE THE {corner.wall.toUpperCase()} WALL
            </p>
            {warn.length > 0 && <p className="text-[11.5px] text-venflo-red mt-0.5 leading-snug">{warn[0]}</p>}
            {!warn.length && advise.length > 0 && (
              <p className="text-[11.5px] text-[#7A5410] mt-0.5 leading-snug">{advise[0]}</p>
            )}
          </div>
          <Btn onClick={() => cornerInput.current?.click()} disabled={!!busy}>
            {shot ? 'Retake this corner' : 'Choose photo'}
          </Btn>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 mt-4">
        {CORNERS.map((c) => {
          const s = photos[c.key];
          const w = s?.quality?.warnings || [];
          return (
            <button key={c.key} type="button" onClick={() => onPick(c.key)} disabled={!!busy}
              aria-label={`${c.key}${s ? ', photographed' : ''}, tap to ${s ? 'retake' : 'select'}`}
              className={`relative aspect-square rounded-[--radius-md] border-2 overflow-hidden
                motion-safe:transition focus-visible:outline-2 focus-visible:outline-offset-2
                focus-visible:outline-venflo-accent ${
                c.key === corner.key ? 'border-venflo-accent'
                  : w.length ? 'border-venflo-red'
                    : s ? 'border-venflo-green' : 'border-venflo-border border-dashed hover:border-venflo-blue'}`}>
              {s ? (
                <CaptureImg url={s.url} className="w-full h-full object-cover" />
              ) : (
                <span className="absolute inset-0 grid place-content-center font-mono text-[18px] text-venflo-gray-300">
                  {c.n}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="font-mono text-[10.5px] tracking-wide text-venflo-gray-500 mt-2">
        {captured.length}/4 CAPTURED — TAP A THUMBNAIL TO RETAKE ITS CORNER
      </p>

      <div className="sticky bottom-0 z-10 mt-5 border-t border-venflo-border bg-white py-4">
        <p id="capture-continue-hint" role="status" className="text-[13px] text-venflo-gray-500 mb-3">
          {busy ? 'Saving your photo. Please wait…'
            : allCaptured ? 'All 4 photos saved. Next, confirm a known measurement to set the scale.'
              : `Add all 4 corner photos to continue (${captured.length}/4 saved).`}
        </p>
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Btn type="button" onClick={onContinue} disabled={!allCaptured || !!busy}
            aria-describedby="capture-continue-hint">
            Continue to the scale
          </Btn>
          <Link to={editorHref}
            className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue sm:ml-auto">
            Skip and type the dimensions instead
          </Link>
        </div>
      </div>
    </div>
  );
}
