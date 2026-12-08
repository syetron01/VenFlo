import { useEffect, useMemo, useRef, useState } from 'react';
import { captureApi } from '../../api/endpoints';
import {
  Btn,
  Eyebrow,
  Notice,
  PhotoCanvas,
  SegmentedWalls,
  useMediaUrl,
} from './captureUi';
import CaptureAnalysis from './CaptureAnalysis';
import { WALLS, wallLabel, wallPhotoUrl } from './captureFlow';

function candidateToLinePoints(candidate) {
  const poly = candidate?.polygon;
  const w = candidate?.image_width || 0;
  const h = candidate?.image_height || 0;
  if (!poly?.length || !w || !h) return [];
  if (poly.length === 2) {
    return poly.map(([px, py]) => ({
      x: Math.max(0, Math.min(1, px / w)),
      y: Math.max(0, Math.min(1, py / h)),
    }));
  }
  const xs = poly.map(([px]) => px);
  const ys = poly.map(([, py]) => py);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  if (candidate.axis === 'horizontal') {
    const midY = (minY + maxY) / 2;
    return [
      { x: Math.max(0, Math.min(1, minX / w)), y: Math.max(0, Math.min(1, midY / h)) },
      { x: Math.max(0, Math.min(1, maxX / w)), y: Math.max(0, Math.min(1, midY / h)) },
    ];
  }
  const midX = (minX + maxX) / 2;
  return [
    { x: Math.max(0, Math.min(1, midX / w)), y: Math.max(0, Math.min(1, minY / h)) },
    { x: Math.max(0, Math.min(1, midX / w)), y: Math.max(0, Math.min(1, maxY / h)) },
  ];
}

/**
 * Step 02 — Confirm Scale.
 *
 * Gemini's detected scale (or estimate) is converted into an editable 2-point
 * trace directly on PhotoCanvas so the planner can drag either endpoint to
 * refine it, and uncheck "Use detected size" to edit the length if needed.
 */
export default function CaptureScale({
  projectId,
  capture,
  active,
  references,
  onPick,
  onConfirmed,
  onContinueToWalls,
  onGenerate,
  onBackToPhotos,
}) {
  const calibrated = capture?.calibration;
  const [phase, setPhase] = useState(calibrated ? 'idle' : 'scanning');
  const [mode, setMode] = useState('ai');
  const [offer, setOffer] = useState(null);
  const [picked, setPicked] = useState(-1);
  const [refKey, setRefKey] = useState('door');
  const [refLength, setRefLength] = useState('2.03');
  const [lockDetectedSize, setLockDetectedSize] = useState(true);
  const [refPoints, setRefPoints] = useState([]);
  const [refNatural, setRefNatural] = useState(null);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [scanFailed, setScanFailed] = useState(false);
  const [reopening, setReopening] = useState(false);
  const scanned = useRef(false);

  const candidates = offer?.candidates || [];
  const best = mode === 'ai' && picked >= 0 ? candidates[picked] : null;
  const displayCorner = best ? best.corner : active;
  const activeShot = capture?.photos?.[displayCorner];
  const activeShotSrc = useMediaUrl(wallPhotoUrl(activeShot));
  const showing = !calibrated || reopening;

  const select = (res, i) => {
    const c = res.candidates[i];
    setPicked(i);
    setRefKey(c.key);
    setRefLength(String(c.suggested_length_m));
    setLockDetectedSize(true);
    setRefPoints(candidateToLinePoints(c));
    setMode('ai');
    if (c.corner && onPick) onPick(c.corner);
  };

  const scan = async () => {
    setPhase('scanning');
    setError(null);
    setOffer(null);
    setPicked(-1);
    setRefPoints([]);
    setScanFailed(false);
    setBusy('scan');
    setProgress(null);
    try {
      let res = await captureApi.detectReference(projectId, ({ percent, message }) => {
        setProgress({
          percent: Math.max(1, Math.round(percent * 0.45)),
          message: percent < 100 ? message : 'Finishing the reference check',
        });
      });
      if (!res.candidates?.length) {
        setPhase('estimating');
        setProgress({ percent: 45, message: 'Checking for an estimated scale' });
        res = await captureApi.estimateReference(projectId, ({ percent, message }) => {
          setProgress({ percent: 45 + Math.round(percent * 0.55), message });
        });
      }
      setProgress({ percent: 100, message: 'Scale check complete' });
      if (res.candidates?.length) {
        setOffer(res);
        select(res, 0);
        setPhase('offer');
      } else {
        setMode('manual');
        setLockDetectedSize(false);
        setPhase('manual');
      }
    } catch {
      setScanFailed(true);
      setMode('manual');
      setLockDetectedSize(false);
      setPhase('manual');
    } finally {
      setBusy('');
    }
  };

  useEffect(() => {
    if (!capture?.calibration && !scanned.current) {
      scanned.current = true;
      scan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Taps belong to one specific photo; switching in manual mode clears them.
  useEffect(() => {
    if (mode === 'manual') {
      setRefPoints([]);
      setRefNatural(null);
    }
  }, [active, mode]);

  const tapRef = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    setRefPoints(refPoints.length >= 2 ? [p] : [...refPoints, p]);
  };

  const dragRefPoint = (idx, nextPt) => {
    setRefPoints((prev) => prev.map((p, i) => (i === idx ? nextPt : p)));
  };

  // Scale in metres per pixel of the photo the 2-point trace sits on.
  const measured = useMemo(() => {
    if (refPoints.length !== 2) return null;
    const imgW = best?.image_width || refNatural?.width || activeShot?.quality?.width;
    const imgH = best?.image_height || refNatural?.height || activeShot?.quality?.height;
    if (!imgW || !imgH) return null;
    const dx = (refPoints[1].x - refPoints[0].x) * imgW;
    const dy = (refPoints[1].y - refPoints[0].y) * imgH;
    const pixels = Math.round(Math.hypot(dx, dy));
    if (pixels <= 0) return null;
    if (best) {
      return {
        pixels,
        imageWidth: imgW,
        imageHeight: imgH,
        estimated: !!best.estimated,
        corner: best.corner,
        label: `${best.label} — ${best.estimated ? 'estimated in' : 'found in'} ${wallLabel(best.corner).toLowerCase()} photo`,
      };
    }
    return {
      pixels,
      imageWidth: imgW,
      imageHeight: imgH,
      estimated: false,
      corner: active,
    };
  }, [refPoints, best, refNatural, activeShot, active]);

  const confirm = async () => {
    if (!measured) return;
    setBusy('scale');
    setError(null);
    try {
      const fallback = references.find((r) => r.key === refKey)?.label || 'Custom reference';
      const res = await captureApi.setCalibration(projectId, {
        length_m: Number(refLength),
        pixels: measured.pixels,
        image_width: measured.imageWidth,
        image_height: measured.imageHeight,
        label: measured.label || fallback,
        estimated: !!measured.estimated,
        corner: measured.corner,
      });
      onConfirmed(res);
    } catch (e) {
      setError({ message: e.message });
      setBusy('');
    }
  };

  const availableWalls = WALLS.filter(({ key }) => capture?.photos?.[key]);
  const liveMmPerPx =
    measured?.pixels && Number(refLength) > 0
      ? ((Number(refLength) / measured.pixels) * 1000).toFixed(2)
      : null;

  return (
    <div>
      {/* Header + In-place Mode Switch */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Step 02</Eyebrow>
          <h2 className="mt-0.5 font-display text-[19px] font-bold tracking-tight text-venflo-blue">
            Confirm the scale
          </h2>
          <p className="mt-1 max-w-[54ch] text-[13px] text-venflo-gray-500">
            {best
              ? 'Drag the endpoints to refine the detected scale, or uncheck to edit its length.'
              : 'Tap two ends of a known object on any wall photo and enter its length.'}
          </p>
        </div>

        {showing && phase !== 'scanning' && phase !== 'estimating' && (
          <div
            role="group"
            aria-label="Scale method"
            className="flex items-center gap-1 rounded-full bg-venflo-navy-tint p-1"
          >
            <button
              type="button"
              disabled={!candidates.length || !!busy}
              aria-pressed={mode === 'ai'}
              onClick={() => {
                setMode('ai');
                if (picked < 0 && candidates.length) select(offer, 0);
                else if (best) {
                  setRefPoints(candidateToLinePoints(best));
                  setLockDetectedSize(true);
                }
              }}
              className={`rounded-full px-3 py-1.5 text-[12px] font-semibold motion-safe:transition
                disabled:cursor-not-allowed disabled:opacity-40 ${
                  mode === 'ai'
                    ? 'bg-white text-venflo-blue shadow-sm'
                    : 'text-venflo-gray-500 hover:text-venflo-blue'
                }`}
            >
              AI detected ({candidates.length})
            </button>
            <button
              type="button"
              disabled={!!busy}
              aria-pressed={mode === 'manual'}
              onClick={() => {
                setMode('manual');
                setPicked(-1);
                setLockDetectedSize(false);
                setRefPoints([]);
              }}
              className={`rounded-full px-3 py-1.5 text-[12px] font-semibold motion-safe:transition
                disabled:cursor-not-allowed disabled:opacity-40 ${
                  mode === 'manual'
                    ? 'bg-white text-venflo-blue shadow-sm'
                    : 'text-venflo-gray-500 hover:text-venflo-blue'
                }`}
            >
              Or measure it yourself
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4">
          <Notice tone="red" title={error.message} />
        </div>
      )}

      {!showing ? (
        <div className="space-y-4">
          <Notice
            tone={calibrated.estimated ? 'amber' : 'green'}
            title={calibrated.estimated ? 'Scale set from an estimate' : 'Scale set'}
          >
            <span className="font-mono text-[12px] tabular-nums">
              {calibrated.length_m} m over {calibrated.pixels} px
              {calibrated.scale?.metres_per_pixel != null &&
                ` = ${calibrated.scale.metres_per_pixel} m/px`}
            </span>
            <span className="block">{calibrated.label}</span>
            {calibrated.estimated && (
              <span className="mt-1 block">
                The room will be capped below high confidence while the scale rests on an estimated length.
              </span>
            )}
          </Notice>
          <div className="flex flex-wrap items-center gap-3">
            {!capture.derived && (
              <Btn
                variant="accent"
                onClick={() => (onContinueToWalls ? onContinueToWalls() : onGenerate())}
                disabled={!onContinueToWalls && busy === 'generate'}
              >
                {onContinueToWalls ? 'Continue to wall traces →' : 'Generate floor plan'}
              </Btn>
            )}
            <Btn
              variant="ghost"
              onClick={() => {
                setReopening(true);
                scan();
              }}
              disabled={busy === 'scan'}
            >
              Update the scale
            </Btn>
            <button
              type="button"
              onClick={onBackToPhotos}
              className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue"
            >
              ← Retake a photo
            </button>
          </div>
        </div>
      ) : phase === 'scanning' || phase === 'estimating' ? (
        <CaptureAnalysis
          capture={capture}
          active={active}
          progress={progress}
          title={
            phase === 'scanning'
              ? 'Looking for a scale reference'
              : 'Checking for an estimated scale'
          }
          description={
            phase === 'scanning'
              ? 'Gemini is checking your photos for doors, door frames, and round tables.'
              : 'Gemini is checking the visible features and room type for a usable estimate.'
          }
        />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_272px]">
          {/* ---- Left: Interactive Calibration Bench Stage (always editable 2-point trace) ---- */}
          <div className="min-w-0 space-y-2.5">
            {mode === 'manual' && availableWalls.length > 0 && (
              <SegmentedWalls
                walls={availableWalls}
                photos={capture?.photos}
                active={active}
                busy={busy === 'scale'}
                onPick={onPick}
              />
            )}

            {activeShot ? (
              <div className="h-[clamp(14rem,32vw,21rem)] overflow-hidden rounded-md border border-venflo-border">
                <PhotoCanvas
                  fill
                  src={activeShotSrc}
                  points={refPoints}
                  onTap={tapRef}
                  onDragPoint={dragRefPoint}
                  max={2}
                  shape="line"
                  onLoad={(e) =>
                    setRefNatural({
                      width: e.currentTarget.naturalWidth,
                      height: e.currentTarget.naturalHeight,
                    })
                  }
                >
                  <span className="text-[12px] text-venflo-gray-500">
                    {best && refPoints.length === 2
                      ? 'Drag endpoints to adjust, or click to redraw.'
                      : refPoints.length === 0
                        ? 'Click one end of the object.'
                        : refPoints.length === 1
                          ? 'Now click the other end.'
                          : 'Click again to re-measure.'}
                  </span>
                  {best && (
                    <button
                      type="button"
                      onClick={() => setRefPoints(candidateToLinePoints(best))}
                      className="ml-auto text-[12px] font-medium text-venflo-gray-500 hover:text-venflo-blue"
                    >
                      Reset trace
                    </button>
                  )}
                  {!best && refPoints.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRefPoints([])}
                      className="ml-auto text-[12px] font-medium text-venflo-gray-500 hover:text-venflo-blue"
                    >
                      Reset
                    </button>
                  )}
                </PhotoCanvas>
              </div>
            ) : (
              <Notice title="Choose a wall photo">
                Pick a saved photo above, or go back to add one.
              </Notice>
            )}

            {best && candidates.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Other detected objects">
                <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.14em] text-venflo-gray-500">
                  Detected:
                </span>
                {candidates.map((c, i) => {
                  const activeCand = i === picked;
                  return (
                    <button
                      key={`${c.corner}-${c.key}-${i}`}
                      type="button"
                      aria-pressed={activeCand}
                      onClick={() => select(offer, i)}
                      className={`rounded-full border px-2.5 py-1 text-[11.5px] font-semibold motion-safe:transition ${
                        activeCand
                          ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                          : 'border-venflo-border bg-white text-venflo-gray-700 hover:bg-venflo-gray-50'
                      }`}
                    >
                      {c.label} · {wallLabel(c.corner)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ---- Right: Docked Calibration Inspector ---- */}
          <aside className="flex flex-col gap-3.5 rounded-md border border-venflo-border bg-venflo-gray-50 p-4">
            {best ? (
              <>
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[14px] font-bold leading-snug text-venflo-blue">
                      {best.label}
                    </p>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider ${
                        best.estimated
                          ? 'bg-venflo-accent-light text-[#7A5410]'
                          : 'bg-venflo-green-tint text-venflo-green'
                      }`}
                    >
                      {best.estimated ? 'EST' : 'STD'}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-venflo-gray-500">
                    {wallLabel(best.corner)} · {measured ? `${measured.pixels} px` : `${Math.round(best.pixels)} px`}
                  </p>
                </div>

                <div>
                  <label className="block">
                    <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-venflo-gray-500">
                      Real length
                    </span>
                    <div
                      className={`flex items-center overflow-hidden rounded-[--radius-sm] border border-venflo-border ${
                        lockDetectedSize ? 'bg-venflo-gray-100' : 'bg-white focus-within:border-venflo-blue'
                      }`}
                    >
                      <input
                        type="number"
                        step="0.01"
                        min="0.1"
                        readOnly={lockDetectedSize}
                        value={refLength}
                        onChange={(e) => setRefLength(e.target.value)}
                        className="min-w-0 flex-1 bg-transparent px-3 py-2 font-mono text-[13.5px] font-semibold tabular-nums text-venflo-gray-900 focus:outline-none"
                      />
                      <span className="border-l border-venflo-border bg-venflo-gray-50 px-2.5 py-2 font-mono text-[11px] text-venflo-gray-500">
                        m
                      </span>
                    </div>
                  </label>

                  <label className="mt-2 flex cursor-pointer items-center gap-2 text-[12px] text-venflo-gray-700">
                    <input
                      type="checkbox"
                      checked={lockDetectedSize}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setLockDetectedSize(next);
                        if (next && best) setRefLength(String(best.suggested_length_m));
                      }}
                      className="size-3.5 accent-venflo-blue"
                    />
                    Use detected size (uncheck to edit)
                  </label>
                </div>

                {liveMmPerPx && (
                  <div className="flex items-center justify-between border-y border-venflo-border py-2 font-mono text-[11px] tabular-nums text-venflo-gray-500">
                    <span>Scale</span>
                    <span className="font-semibold text-venflo-blue">{liveMmPerPx} mm/px</span>
                  </div>
                )}

                {best.oblique && (
                  <p className="text-[11.5px] leading-snug text-[#7A5410]">
                    Seen at an angle — it may measure short.
                  </p>
                )}

                {best.estimated && (
                  <div className="rounded-[--radius-sm] border border-venflo-accent/40 bg-venflo-accent-light px-3 py-2 text-[11.5px] leading-snug text-[#7A5410]">
                    <p className="font-semibold">Estimated reference</p>
                    <p className="mt-0.5">
                      Caps room confidence below high. Uncheck above to enter a known length.
                    </p>
                  </div>
                )}

                <Btn
                  variant="accent"
                  className="w-full"
                  onClick={confirm}
                  disabled={busy === 'scale' || !refLength || !measured}
                >
                  {busy === 'scale' ? 'Saving…' : 'Use this scale'}
                </Btn>
              </>
            ) : (
              <>
                {!candidates.length && (
                  <Notice
                    title={
                      scanFailed
                        ? "AI detection isn't available right now"
                        : 'Nothing here had a size we could confirm'
                    }
                  >
                    {scanFailed
                      ? 'Tap two ends of a known object on any photo.'
                      : 'Tap two ends of a door, table, or wall on any photo.'}
                  </Notice>
                )}

                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-venflo-gray-500">
                    Object
                  </span>
                  <select
                    value={refKey}
                    onChange={(e) => {
                      setRefKey(e.target.value);
                      const r = references.find((x) => x.key === e.target.value);
                      if (r?.length_m) setRefLength(String(r.length_m));
                    }}
                    className="w-full rounded-[--radius-sm] border border-venflo-border bg-white px-3 py-2 text-[13px] text-venflo-gray-900"
                  >
                    {references.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-venflo-gray-500">
                    Real length
                  </span>
                  <div className="flex items-center overflow-hidden rounded-[--radius-sm] border border-venflo-border bg-white focus-within:border-venflo-blue">
                    <input
                      type="number"
                      step="0.01"
                      min="0.1"
                      value={refLength}
                      onChange={(e) => setRefLength(e.target.value)}
                      className="min-w-0 flex-1 px-3 py-2 font-mono text-[13.5px] font-semibold tabular-nums text-venflo-gray-900 focus:outline-none"
                    />
                    <span className="border-l border-venflo-border bg-venflo-gray-50 px-2.5 py-2 font-mono text-[11px] text-venflo-gray-500">
                      m
                    </span>
                  </div>
                </label>

                {measured && (
                  <div className="flex items-center justify-between border-y border-venflo-border py-2 font-mono text-[11px] tabular-nums text-venflo-gray-500">
                    <span>{measured.pixels} px</span>
                    {liveMmPerPx && (
                      <span className="font-semibold text-venflo-blue">{liveMmPerPx} mm/px</span>
                    )}
                  </div>
                )}

                <Btn
                  className="w-full"
                  onClick={confirm}
                  disabled={busy === 'scale' || !refLength || !measured}
                >
                  {busy === 'scale' ? 'Saving…' : 'Save scale'}
                </Btn>
              </>
            )}

            <button
              type="button"
              onClick={onBackToPhotos}
              className="self-start text-[12px] text-venflo-gray-500 hover:text-venflo-blue"
            >
              ← Back to photos
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
