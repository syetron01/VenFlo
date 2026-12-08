import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CaptureImg, Pill, useContainBox } from './captureUi';
import { WALLS, wallPhotoUrl } from './captureFlow';
import VenuePlan from './VenuePlan';
import { toast } from '../../utils/toast';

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
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const photos = capture?.photos || {};
  const captured = capture?.captured_corners || [];
  const count = captured.length || 0;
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
        if (firstError) toast.error(firstError);
        return;
      }
      if (firstError) toast.error(firstError);
      onError?.(null);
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
      if (busy) return;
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
  }, [busy, uploadSingle, wall.key]);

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

  const natural = useRef({ width: 0, height: 0 });
  const [stageRef, box, measure] = useContainBox(natural);
  const hasImage = pending?.key === wall.key || Boolean(shot);

  const cornerBrackets = [
    'left-3 top-3 border-l-2 border-t-2 rounded-tl-md',
    'right-3 top-3 border-r-2 border-t-2 rounded-tr-md',
    'left-3 bottom-3 border-l-2 border-b-2 rounded-bl-md',
    'right-3 bottom-3 border-r-2 border-b-2 rounded-br-md',
  ];

  return (
    <div className="grid gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,23%)] lg:items-stretch">
      {/* ---- Main card ---- */}
      <Card className="flex min-h-0 flex-col overflow-hidden p-5">
        {/* a. header */}
        <div className="flex shrink-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <p className="min-w-0 truncate text-[13px] text-venflo-gray-500">
              Face the wall straight on, with both side edges in frame.
            </p>
            {qualityOkCurrent && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-venflo-green-tint px-2.5 py-1 text-[11px] font-semibold text-venflo-green">
                <span aria-hidden className="size-1.5 rounded-full bg-venflo-green" />
                Good quality
              </span>
            )}
            {!qualityOkCurrent && needsRetakeCurrent && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-venflo-red-tint px-2.5 py-1 text-[11px] font-semibold text-venflo-red">
                <span aria-hidden className="size-1.5 rounded-full bg-venflo-red" />
                Retake advised
              </span>
            )}
            {!qualityOkCurrent && !needsRetakeCurrent && hasAdvisoryCurrent && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-venflo-accent-light px-2.5 py-1 text-[11px] font-semibold text-[#7A5410]">
                <span aria-hidden className="size-1.5 rounded-full bg-venflo-accent" />
                Advisory
              </span>
            )}
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || !!busy}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-venflo-border bg-white px-3.5 py-2 text-[12.5px] font-semibold text-venflo-blue motion-safe:transition vf-lift hover:bg-venflo-navy-tint disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {refreshing ? 'Refreshing…' : 'Refresh photos'}
            </button>
          )}
        </div>

        {/* Keeps the existing capture status and guidance announced and queryable. */}
        <p className="sr-only">
          Stand centered across from the wall and face it straight on. Keep the full wall and both adjoining edges in frame.
        </p>
        {allCaptured
          ? <p className="sr-only">All four wall photos saved</p>
          : <p className="sr-only">Photograph each wall</p>}

        {warnings.length > 0 && (
          <ul className="mt-2 shrink-0 space-y-0.5 text-xs text-venflo-red">
            {warnings.map((w, idx) => <li key={`w-${idx}`}>{w}</li>)}
          </ul>
        )}
        {advisories.length > 0 && (
          <ul className="mt-2 shrink-0 space-y-0.5 text-xs text-[#7A5410]">
            {advisories.map((a, idx) => <li key={`a-${idx}`}>{a}</li>)}
          </ul>
        )}

        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={chooseFile}
        />

        {/* b. wall selector, above the image */}
        <div className="mt-4 grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
          {WALLS.map(({ key, label }) => {
            const photo = photos[key];
            const needsRetake = photo?.quality?.usable === false;
            const saved = Boolean(photo) && !needsRetake;
            const status = needsRetake ? 'Retake advised' : photo ? 'Saved' : 'Add photo';
            const selected = key === wall.key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onPick(key)}
                disabled={!!busy}
                aria-pressed={selected}
                aria-label={`${label}, ${status.toLowerCase()}`}
                className={`inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-[12px] font-bold
                  motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue
                  disabled:cursor-not-allowed sm:text-[12.5px] ${
                  selected
                    ? 'bg-venflo-blue text-white shadow-sm'
                    : 'bg-venflo-navy-tint text-venflo-blue hover:bg-venflo-blue-tint'}`}
              >
                <span
                  aria-hidden
                  className={`flex size-4 shrink-0 items-center justify-center rounded-full ${
                    needsRetake
                      ? 'bg-venflo-red text-white'
                      : saved
                        ? 'bg-venflo-green text-white'
                        : 'border border-venflo-gray-400'
                  }`}
                >
                  {needsRetake ? (
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none">
                      <path d="M12 6v7M12 17.5v.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                    </svg>
                  ) : saved ? (
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
                      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : null}
                </span>
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* c. photo viewer */}
        <div
          ref={stageRef}
          onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`relative mt-4 flex min-h-[45vh] flex-1 items-center justify-center overflow-hidden rounded-md lg:min-h-0 ${
            hasImage ? 'bg-venflo-blue-dark' : 'bg-venflo-navy-tint'
          } ${dragging ? 'ring-2 ring-venflo-blue/40' : ''}`}
        >
          {hasImage ? (
            <>
              {/* Layer 1 — decorative blurred backdrop */}
              {pending?.key === wall.key ? (
                <img src={pending.url} alt="" aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl opacity-70" />
              ) : (
                <CaptureImg url={wallPhotoUrl(shot)} alt="" aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl opacity-70" />
              )}
              <div aria-hidden="true" className="absolute inset-0 bg-venflo-blue-dark/45" />

              {/* Layer 2 — the actual photo, contained */}
              <div className="relative" style={box.w ? { width: box.w, height: box.h } : undefined}>
                {pending?.key === wall.key ? (
                  <img src={pending.url} alt={wall.label} draggable={false}
                    className="block h-full w-full object-contain"
                    onLoad={(event) => {
                      natural.current = {
                        width: event.currentTarget.naturalWidth,
                        height: event.currentTarget.naturalHeight,
                      };
                      measure();
                    }} />
                ) : (
                  <CaptureImg url={wallPhotoUrl(shot)} alt={wall.label}
                    className="block h-full w-full object-contain"
                    onLoad={(event) => {
                      natural.current = {
                        width: event.currentTarget.naturalWidth,
                        height: event.currentTarget.naturalHeight,
                      };
                      measure();
                    }} />
                )}
              </div>

              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={`Inspect ${wall.label} full screen`}
                className="absolute right-3 top-3 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-venflo-blue-dark/70 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-venflo-blue-dark/85"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"
                    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Inspect full screen
              </button>

              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center rounded-full bg-white px-1 py-1 shadow-lg">
                <button type="button" onClick={() => input.current?.click()} disabled={!!busy}
                  className="whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold text-venflo-blue hover:bg-venflo-navy-tint disabled:opacity-40">
                  {busy === wall.key ? 'Checking photo…' : 'Replace photo'}
                </button>
                {onDelete && (
                  <>
                    <span aria-hidden className="h-4 w-px bg-venflo-border" />
                    <button type="button" onClick={() => onDelete(wall.key)} disabled={!!busy}
                      aria-label={`Remove ${wall.label} photo`}
                      className="whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold text-venflo-red hover:bg-venflo-red-tint disabled:opacity-40">
                      Remove
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              {cornerBrackets.map((cls) => (
                <span key={cls} aria-hidden className={`vf-viewfinder-corner ${cls}`} />
              ))}
              <div className="relative flex flex-col items-center justify-center gap-3 px-4 text-center">
                <p className="text-lg font-bold text-venflo-blue">
                  {dragging ? `Drop photo(s) to save to ${wall.label.toLowerCase()}` : 'Keep the floor and ceiling lines visible'}
                </p>
                <p className="text-[13px] text-venflo-gray-500">snap, choose, drop, or paste (Ctrl+V)</p>
                <Pill type="button" onClick={() => input.current?.click()} disabled={!!busy}>
                  {busy === wall.key ? 'Checking photo…' : 'Choose photo'}
                </Pill>
              </div>
            </>
          )}

          {busy === wall.key && (
            <div className="absolute inset-0 overflow-hidden rounded-md bg-venflo-blue-dark/40" aria-hidden="true">
              <div className="capture-scan-line" />
            </div>
          )}
        </div>

        {/* d. footer */}
        <p className="mt-3 shrink-0 text-xs text-venflo-gray-500">
          Snapping walls on the VenFlo mobile app? Photos sync automatically to this project.
        </p>
      </Card>

      {/* ---- Side card ---- */}
      <Card className="flex min-h-0 flex-col overflow-hidden p-5">
        <h2 className="shrink-0 text-lg font-bold text-venflo-blue">
          {count} / {WALLS.length} saved
        </h2>

        <div className="mt-3 flex shrink-0 gap-1" aria-hidden="true">
          {WALLS.map(({ key }) => (
            <span key={key}
              className={`h-1.5 flex-1 rounded-full ${captured.includes(key) ? 'bg-venflo-blue' : 'bg-venflo-gray-200'}`} />
          ))}
        </div>

        <p className="mt-4 shrink-0 text-sm text-venflo-gray-500">
          Face the {wall.label.toLowerCase()}. The dot shows where to stand.
        </p>

        <div className="mt-4 flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md bg-venflo-navy-tint p-3">
          <VenuePlan captured={captured} active={active} result={null} />
        </div>

        <div className="mt-auto flex flex-col gap-2 pt-4">
          <button
            type="button"
            onClick={onContinue}
            disabled={!allCaptured || !!busy}
            aria-describedby={hintId}
            className={`w-full rounded-full px-4 py-2.5 text-[13.5px] font-semibold motion-safe:transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue disabled:cursor-not-allowed ${
              allCaptured && !busy
                ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light'
                : 'bg-venflo-navy-tint text-venflo-gray-500'}`}
          >
            Continue to the scale →
          </button>
          <Link to={editorHref}
            className="text-center text-[12.5px] font-semibold text-venflo-blue underline underline-offset-2 hover:text-venflo-blue-light">
            Skip and type the dimensions instead
          </Link>
          <p id={hintId} role="status" className="sr-only">
            {busy
              ? 'Saving your photo and checking its quality…'
              : allCaptured
                ? 'Next, confirm a known measurement to set the scale.'
                : `Add all 4 wall photos to continue (${count}/4 saved).`}
          </p>
        </div>
      </Card>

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
