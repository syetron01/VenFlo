import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Btn, CaptureImg } from './captureUi';
import { WALLS, wallPhotoUrl } from './captureFlow';
import WebCameraModal from './WebCameraModal';

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

function isAcceptedImage(file) {
  if (!file) return false;
  const type = (file.type || '').toLowerCase();
  if (ACCEPTED_TYPES.has(type)) return true;
  return /\.(jpe?g|png|webp)$/i.test(file.name || '');
}

function validateImageFile(file) {
  if (!file) return 'No file was selected.';
  if (!isAcceptedImage(file)) {
    return `Unsupported file "${file.name || 'image'}". Use a JPEG, PNG, or WebP photo.`;
  }
  if (file.size === 0) {
    return `The selected file "${file.name || 'image'}" is empty.`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `Image "${file.name || 'photo'}" exceeds the 12 MB limit.`;
  }
  return null;
}

export default function CapturePhotos({
  capture,
  active,
  busy,
  onPick,
  onUpload,
  onDelete,
  onRefresh,
  onError,
  onContinue,
  editorHref,
}) {
  const input = useRef(null);
  const hintId = useId();
  const [pending, setPending] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const photos = capture?.photos || {};
  const count = capture?.captured_corners?.length || 0;
  const allCaptured = count === WALLS.length;
  const wall = WALLS.find(({ key }) => key === active) || WALLS[0];
  const shot = photos[wall.key];
  const warnings = shot?.quality?.warnings || [];
  const advisories = shot?.quality?.advisories || [];
  const needsRetakeCurrent = shot?.quality?.usable === false || warnings.length > 0;
  const hasAdvisoryCurrent = !needsRetakeCurrent && advisories.length > 0;
  const qualityOkCurrent = Boolean(shot?.quality) && !needsRetakeCurrent && !hasAdvisoryCurrent;

  useEffect(() => () => {
    if (pending) URL.revokeObjectURL(pending.url);
  }, [pending]);

  useEffect(() => {
    if (!lightboxOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const uploadSingle = useCallback(
    async (corner, file, method) => {
      if (!file || busy) return;
      const previewUrl = URL.createObjectURL(file);
      setPending({ key: corner, url: previewUrl });
      try {
        await onUpload(corner, file, method);
      } finally {
        setPending(null);
      }
    },
    [busy, onUpload]
  );

  const uploadBatch = useCallback(
    async (files, method) => {
      const list = Array.from(files || []);
      if (!list.length || busy) return;
      const valid = [];
      let firstError = null;
      for (const f of list) {
        const err = validateImageFile(f);
        if (err) {
          if (!firstError) firstError = err;
        } else {
          valid.push(f);
        }
      }
      if (!valid.length) {
        if (firstError) onError?.(firstError);
        return;
      }
      onError?.(firstError || null);
      if (valid.length === 1) {
        await uploadSingle(wall.key, valid[0], method);
        return;
      }
      // Distribute dropped multi-file selections starting with active wall, then missing walls.
      const capturedSet = new Set(capture?.captured_corners || []);
      const targets = [
        wall.key,
        ...WALLS.map((w) => w.key).filter((k) => k !== wall.key && !capturedSet.has(k)),
        ...WALLS.map((w) => w.key).filter((k) => k !== wall.key && capturedSet.has(k)),
      ];
      for (let i = 0; i < Math.min(valid.length, targets.length); i += 1) {
        await uploadSingle(targets[i], valid[i], method);
      }
    },
    [busy, capture?.captured_corners, onError, uploadSingle, wall.key]
  );

  // Support pasting an image directly from the clipboard (Ctrl+V / Cmd+V).
  useEffect(() => {
    const onPaste = (event) => {
      if (busy || cameraOpen) return;
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file && isAcceptedImage(file)) {
            event.preventDefault();
            uploadSingle(wall.key, file, 'Upload');
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [busy, cameraOpen, uploadSingle, wall.key]);

  const chooseFile = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || busy) return;
    await uploadBatch(files, 'Upload');
  };

  const handleDrop = async (event) => {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    const files = event.dataTransfer?.files;
    if (files?.length) {
      await uploadBatch(files, 'Upload');
    }
  };

  const handleRefresh = async () => {
    if (!onRefresh || refreshing || busy) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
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
            {allCaptured
              ? 'Check the framing on each photo, then confirm the scale.'
              : 'Stand centered across from the wall and face it straight on. Keep the full wall and both adjoining edges in frame.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {capture?.method === 'Snap' && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
              Snapped via camera
            </span>
          )}
          <span className="rounded-full bg-venflo-navy-tint px-3 py-1 font-mono text-xs font-semibold text-venflo-blue">
            {count} / {WALLS.length} saved
          </span>
        </div>
      </div>

      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={chooseFile}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`overflow-hidden rounded-xl border transition-colors ${
          dragging ? 'border-2 border-dashed border-venflo-blue ring-2 ring-venflo-blue/15' : 'border-venflo-border'
        }`}
      >
        <div className="relative grid h-[clamp(13rem,38vw,24rem)] place-items-center bg-venflo-blue-dark">
          {pending?.key === wall.key ? (
            <img src={pending.url} alt={wall.label} className="absolute inset-0 size-full object-contain" />
          ) : shot ? (
            <>
              <CaptureImg url={wallPhotoUrl(shot)} alt={wall.label} className="absolute inset-0 size-full object-contain" />
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={`Inspect ${wall.label} full screen`}
                className="absolute right-3 top-3 rounded-lg bg-black/55 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-black/75"
              >
                Inspect full screen
              </button>
            </>
          ) : (
            <div className="grid place-items-center gap-3 px-4 text-center text-white/80">
              <div className="relative h-16 w-28 rounded-sm border border-white/40 bg-white/5" aria-hidden="true">
                <div className="absolute inset-y-2 left-[20%] right-[20%] border border-sky-300/80 bg-sky-400/15" />
                <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/30" />
              </div>
              <p className="text-xs">
                {dragging
                  ? `Drop photo(s) to save to ${wall.label.toLowerCase()}`
                  : 'Keep the floor and ceiling lines visible — snap, choose, drop, or paste (Ctrl+V)'}
              </p>
            </div>
          )}

          {busy === wall.key && (
            <div className="absolute inset-0 overflow-hidden bg-venflo-blue-dark/40" aria-hidden="true">
              <div className="capture-scan-line" />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-venflo-blue">{wall.label}</p>
              {qualityOkCurrent && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Good quality
                </span>
              )}
              {hasAdvisoryCurrent && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-[#7A5410]">
                  Advisory
                </span>
              )}
              {needsRetakeCurrent && (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-venflo-red">
                  Retake advised
                </span>
              )}
            </div>
            {warnings.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-xs text-venflo-red">
                {warnings.map((w, idx) => (
                  <li key={`w-${idx}`}>{w}</li>
                ))}
              </ul>
            )}
            {advisories.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-xs text-[#7A5410]">
                {advisories.map((a, idx) => (
                  <li key={`a-${idx}`}>{a}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              disabled={!!busy}
              className="rounded-lg border border-venflo-blue/30 bg-venflo-navy-tint px-3.5 py-2 text-sm font-semibold text-venflo-blue hover:bg-venflo-blue/10 disabled:opacity-40"
            >
              Snap photo
            </button>
            <Btn type="button" onClick={() => input.current?.click()} disabled={!!busy}>
              {busy === wall.key ? 'Checking photo…' : shot ? 'Replace photo' : 'Choose photo'}
            </Btn>
            {shot && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(wall.key)}
                disabled={!!busy}
                aria-label={`Remove ${wall.label} photo`}
                className="rounded-lg border border-venflo-border px-2.5 py-2 text-xs font-semibold text-venflo-gray-500 hover:border-venflo-red/40 hover:text-venflo-red disabled:opacity-40"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Wall photos">
        {WALLS.map(({ key, label }) => {
          const photo = photos[key];
          const needsRetake = photo?.quality?.usable === false;
          const status = needsRetake ? 'Retake advised' : photo ? 'Saved' : 'Add photo';
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(key)}
              disabled={!!busy}
              aria-pressed={key === wall.key}
              aria-label={`${label}, ${status.toLowerCase()}`}
              className={`flex min-w-0 items-center gap-2 rounded-lg border p-2 text-left
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue
                ${key === wall.key
                  ? 'border-venflo-blue bg-venflo-navy-tint'
                  : 'border-venflo-border bg-white hover:bg-venflo-gray-50'}`}
            >
              <div className="hidden size-8 shrink-0 overflow-hidden rounded bg-venflo-gray-100 md:block">
                {photo && <CaptureImg url={wallPhotoUrl(photo)} className="size-full object-cover" />}
              </div>
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-venflo-blue">{label}</span>
                <span className={`block text-[11px] ${needsRetake ? 'text-venflo-red' : 'text-venflo-gray-500'}`}>
                  {status}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {onRefresh && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-venflo-border/80 bg-venflo-gray-50 px-3 py-2 text-xs text-venflo-gray-500">
          <span>Snapping walls on the VenFlo mobile app? Photos sync automatically to this project.</span>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || !!busy}
            className="font-semibold text-venflo-blue hover:underline disabled:opacity-40"
          >
            {refreshing ? 'Refreshing…' : 'Refresh photos'}
          </button>
        </div>
      )}

      <div className="sticky bottom-0 z-10 mt-5 border-t border-venflo-border bg-white py-4">
        <p id={hintId} role="status" className="mb-3 text-[13px] text-venflo-gray-500">
          {busy
            ? 'Saving your photo and checking its quality…'
            : allCaptured
              ? 'Next, confirm a known measurement to set the scale.'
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

      <WebCameraModal
        open={cameraOpen}
        mode="wall"
        title={`Snap ${wall.label}`}
        subtitle="Stand centered across from the wall with floor and ceiling lines visible."
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => {
          setCameraOpen(false);
          uploadSingle(wall.key, file, 'Snap');
        }}
      />

      {lightboxOpen && shot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${wall.label} preview`}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-[#081024] border border-white/15"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-white">
              <span className="text-sm font-semibold">{wall.label}</span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close full-screen preview"
                className="rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-black p-2">
              <CaptureImg url={wallPhotoUrl(shot)} alt={wall.label} className="mx-auto max-h-[76vh] w-auto object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
