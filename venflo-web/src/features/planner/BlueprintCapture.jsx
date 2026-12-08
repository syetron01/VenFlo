import { useEffect, useRef, useState } from 'react';
import { blueprintApi } from '../../api/endpoints';
import { CaptureImg } from './captureUi';

const CARD = 'rounded-md bg-white vf-card-shadow';
const PILL = 'inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[13.5px] font-semibold motion-safe:transition vf-lift disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue';
const PILL_PRIMARY = `${PILL} bg-venflo-blue text-white hover:bg-venflo-blue-light`;

export default function BlueprintCapture({ projectId, initialDraft, onDraft, onReview }) {
  const [draft, setDraft] = useState(initialDraft || { revision: 0 });
  const fileRef = useRef(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [dragging, setDragging] = useState(false);
  const isBusy = Boolean(busy);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  useEffect(() => {
    if (!isBusy) return undefined;
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [isBusy]);

  async function generate(current) {
    setBusy('Tracing floor plan points & detecting assets…');
    const next = await blueprintApi.generate(projectId, current.revision);
    setDraft(next);
    onDraft(next);
    onReview();
  }

  async function processFile(file) {
    if (!file || isBusy) return;
    setPreview(URL.createObjectURL(file));
    setDraft({ revision: draft.revision });
    setBusy('Uploading blueprint…');
    setError('');
    try {
      const next = await blueprintApi.upload(projectId, file, draft.revision, 'auto');
      setDraft(next);
      onDraft(next);
      await generate(next);
    } catch (e) {
      setError(e.message || 'Could not analyze this blueprint. Please try again.');
    } finally {
      setBusy('');
    }
  }

  function handleFileInput(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) processFile(file);
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) processFile(file);
  }

  async function retry() {
    setError('');
    try {
      await generate(draft);
    } catch (e) {
      setError(e.message || 'Could not analyze this blueprint. Please try again.');
    } finally {
      setBusy('');
    }
  }

  return (
    <section aria-label="Blueprint capture" aria-busy={isBusy} className="text-venflo-text lg:h-full lg:min-h-0">
      <div className="grid gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,28%)] lg:items-stretch">
        {/* ---- Main card: drop zone, or the uploaded preview ---- */}
        <div
          className={`${CARD} flex min-h-0 flex-col overflow-hidden p-4`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileRef}
            aria-label="Upload blueprint image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={isBusy}
            onChange={handleFileInput}
            className="sr-only"
          />

          {(preview || draft.image_url) ? (
            <>
              {error && (
                <div role="alert"
                  className="mb-3 flex shrink-0 items-center justify-between gap-3 rounded-full bg-venflo-red-tint px-4 py-2.5 text-sm text-venflo-red">
                  <span className="min-w-0 flex-1">{error}</span>
                  {draft.image_url && (
                    <button type="button" onClick={retry} disabled={isBusy}
                      className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-venflo-red hover:bg-white/60 disabled:opacity-40">
                      Retry analysis
                    </button>
                  )}
                </div>
              )}

              <div className="relative isolate flex min-h-[45vh] flex-1 items-center justify-center overflow-hidden rounded-md bg-venflo-gray-50 lg:min-h-0">
                {preview ? (
                  <img src={preview} alt="Uploaded blueprint" className="block max-h-full max-w-full object-contain" />
                ) : (
                  <CaptureImg url={draft.image_url} alt="Uploaded blueprint" className="block max-h-full max-w-full object-contain" />
                )}
                {isBusy && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/75 px-6 backdrop-blur-[6px]">
                    <div role="status" aria-live="polite" className="w-full max-w-sm text-center">
                      <div
                        aria-hidden="true"
                        className="mx-auto mb-5 h-10 w-10 rounded-full border-[3px] border-venflo-blue/15 border-t-venflo-blue motion-safe:animate-spin"
                      />
                      <p className="text-lg font-bold text-venflo-blue">Tracing your blueprint</p>
                      <p className="mt-2 text-sm font-semibold text-venflo-text">{busy}</p>
                      <p className="mt-2 text-xs leading-relaxed text-venflo-text-soft">
                        You’ll be able to adjust any traced points or detected assets before opening the editor.
                      </p>
                      <div
                        role="progressbar"
                        aria-label="Blueprint analysis progress"
                        aria-valuetext={busy}
                        className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-venflo-blue/10"
                      >
                        <div className="simulation-progress-track h-full w-1/3 rounded-full bg-venflo-blue" />
                      </div>
                      <p className="mt-3 text-[11px] text-venflo-text-soft" aria-live="off">
                        {elapsed}s elapsed
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <button type="button" onClick={() => fileRef.current?.click()}
                  className="text-[12.5px] font-semibold text-venflo-blue hover:underline">
                  Choose or drop another blueprint image
                </button>
                <span className="text-[11.5px] text-venflo-text-soft">JPEG, PNG or WebP · up to 12 MB · No setup required</span>
              </div>
            </>
          ) : (
            <>
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileRef.current?.click()}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
                className={`flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center gap-3 rounded-md border-2 border-dashed px-6 py-10 text-center transition-colors ${
                  dragging
                    ? 'border-venflo-blue bg-venflo-navy-tint'
                    : 'border-venflo-blue/50 bg-venflo-navy-tint hover:border-venflo-blue'
                }`}
              >
                <span aria-hidden="true"
                  className="grid size-16 place-items-center rounded-full bg-white text-venflo-blue shadow-sm">
                  <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
                    <rect x="6" y="8" width="36" height="32" rx="4" stroke="currentColor" strokeWidth="2" />
                    <path d="M20 8v32M20 24h22" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </span>
                <span className="text-lg font-bold text-venflo-blue">Choose or drop a blueprint photo or image</span>
                <span className="text-[12.5px] text-venflo-text-soft">JPEG, PNG or WebP · up to 12 MB · No setup required</span>
              </div>

              {error && (
                <div role="alert"
                  className="mt-3 shrink-0 rounded-full bg-venflo-red-tint px-4 py-2.5 text-sm text-venflo-red">
                  {error}
                </div>
              )}
            </>
          )}

          {draft.geometry && !busy && (
            <div className="mt-3 flex shrink-0 justify-end">
              <button type="button" className={PILL_PRIMARY} onClick={onReview}>Review traced floor plan</button>
            </div>
          )}
        </div>

        {/* ---- Side card: what the AI detects ---- */}
        <div className={`${CARD} flex min-h-0 flex-col p-5`}>
          <div className="shrink-0">
            <h2 className="text-xl font-bold text-venflo-blue">Upload a blueprint or room sketch</h2>
            <p className="mt-1 text-sm leading-relaxed text-venflo-text-soft">
              Upload any floor plan image or photo of a hand-drawn sketch. AI will automatically trace wall corners, doors, windows, and event assets so you can review or adjust points before opening the Layout Editor.
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-2" aria-label="Detected blueprint elements">
            {[
              ['Walls & corners', '#0C9DAB'],
              ['Doors & windows', '#D97706'],
              ['Tables, stages & assets', '#4F46E5'],
              ['Rooms & features', 'var(--color-venflo-blue)'],
            ].map(([label, color]) => (
              <div key={label} className="flex items-center gap-2 rounded-full bg-venflo-navy-tint px-3 py-2 text-[12.5px] font-medium text-venflo-text">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                {label}
              </div>
            ))}
          </div>

          <div className="mt-auto pt-4">
            <div className="rounded-md bg-venflo-navy-tint px-4 py-3 text-[12px] leading-relaxed text-venflo-gray-500">
              Photograph a printed floor plan or hand-drawn sketch directly from your webcam or mobile browser.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
