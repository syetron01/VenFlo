import { useEffect, useState } from 'react';
import { blueprintApi } from '../../api/endpoints';
import { CaptureImg } from './captureUi';
import WebCameraModal from './WebCameraModal';

export default function BlueprintCapture({ projectId, initialDraft, onDraft, onReview }) {
  const [draft, setDraft] = useState(initialDraft || { revision: 0 });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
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
    <section aria-label="Blueprint capture" aria-busy={isBusy} className="text-venflo-text">
      <h2 className="text-xl font-bold text-venflo-blue">Upload a blueprint or room sketch</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-venflo-text-soft">
        Upload any floor plan image or photo of a hand-drawn sketch. AI will automatically trace wall corners, doors, windows, and event assets so you can review or adjust points before opening the Layout Editor.
      </p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs text-venflo-text-soft" aria-label="Detected blueprint elements">
        <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Walls &amp; corners</span>
        <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Doors &amp; windows</span>
        <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Tables, stages &amp; assets</span>
        <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Rooms &amp; features</span>
      </div>

      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`mt-5 flex min-h-44 max-w-2xl flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
          busy
            ? 'hidden'
            : dragging
              ? 'cursor-pointer border-venflo-blue bg-venflo-navy-tint'
              : 'cursor-pointer border-venflo-border bg-white hover:border-venflo-blue'
        }`}
      >
        <span className="text-sm font-semibold text-venflo-blue">
          {draft.image_url ? 'Choose or drop another blueprint image' : 'Choose or drop a blueprint photo or image'}
        </span>
        <span className="text-xs text-venflo-text-soft">JPEG, PNG or WebP · up to 12 MB · No setup required</span>
        <input
          aria-label="Upload blueprint image"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={isBusy}
          onChange={handleFileInput}
          className="sr-only"
        />
      </label>

      {!isBusy && (
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="rounded-lg border border-venflo-blue/30 bg-venflo-navy-tint px-4 py-2 text-sm font-semibold text-venflo-blue hover:bg-venflo-blue/10"
          >
            Snap with camera
          </button>
          <span className="text-xs text-venflo-text-soft">
            Photograph a printed floor plan or hand-drawn sketch directly from your webcam or mobile browser.
          </span>
        </div>
      )}

      {(preview || draft.image_url) && (
        <div className="relative isolate mt-5 h-[clamp(320px,50vh,520px)] overflow-hidden rounded-xl border border-venflo-border bg-white">
          {preview ? (
            <img src={preview} alt="Uploaded blueprint" className="h-full w-full object-contain" />
          ) : (
            <CaptureImg url={draft.image_url} alt="Uploaded blueprint" className="h-full w-full object-contain" />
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
      )}

      {error && (
        <div role="alert" className="mt-4 text-sm text-venflo-red">
          <p>{error}</p>
          {draft.image_url && (
            <button
              type="button"
              onClick={retry}
              disabled={isBusy}
              className="mt-3 rounded-lg border border-venflo-border bg-white px-4 py-2 text-sm font-semibold text-venflo-blue hover:bg-venflo-navy-tint"
            >
              Retry analysis
            </button>
          )}
        </div>
      )}

      {draft.geometry && !busy && (
        <button
          type="button"
          onClick={onReview}
          className="mt-4 rounded-lg bg-venflo-blue px-4 py-2.5 text-sm font-semibold text-white hover:bg-venflo-blue-light"
        >
          Review traced floor plan
        </button>
      )}

      <WebCameraModal
        open={cameraOpen}
        mode="blueprint"
        title="Snap blueprint or sketch"
        subtitle="Hold the camera flat and parallel above the floor plan so all walls fit inside the frame."
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => {
          setCameraOpen(false);
          processFile(file);
        }}
      />
    </section>
  );
}
