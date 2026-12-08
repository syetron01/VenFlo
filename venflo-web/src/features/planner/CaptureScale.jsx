import { useEffect, useMemo, useRef, useState } from 'react';
import { captureApi } from '../../api/endpoints';
import { Card, CaptureImg, Notice, Overlay, PhotoCanvas, Pill, SegmentedWalls, useMediaUrl } from './captureUi';
import { WALLS, wallLabel, wallPhotoUrl } from './captureFlow';

/**
 * Step 02 — one scale confirmation. Detection runs on arrival and the best
 * candidate is the single primary card; the estimate is the automatic
 * fallback, and the manual tap is the path that needs no AI at all. Nothing is
 * saved until the planner confirms: the KB anchor is that every measurement
 * rests on a reference the planner accepted.
 */
export default function CaptureScale({ projectId, capture, active, references,
                                       onPick, onConfirmed, onGenerate, onBackToPhotos }) {
  const calibrated = capture?.calibration;
  const [phase, setPhase] = useState(calibrated ? 'idle' : 'scanning');
  const [offer, setOffer] = useState(null);
  const [picked, setPicked] = useState(-1);
  const [refKey, setRefKey] = useState('door');
  const [refLength, setRefLength] = useState('2.03');
  const [refPoints, setRefPoints] = useState([]);
  const [refNatural, setRefNatural] = useState(null);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [scanFailed, setScanFailed] = useState(false);
  const [reopening, setReopening] = useState(false);
  const scanned = useRef(false);

  const activeShot = capture?.photos?.[active];
  const activeShotSrc = useMediaUrl(wallPhotoUrl(activeShot));
  const showing = !calibrated || reopening;

  const select = (res, i) => {
    const c = res.candidates[i];
    setPicked(i);
    setRefKey(c.key);
    setRefLength(String(c.suggested_length_m));
    setRefPoints([]);
  };

  const scan = async () => {
    setPhase('scanning'); setError(null); setOffer(null); setPicked(-1);
    setRefPoints([]); setScanFailed(false); setBusy('scan');
    setProgress(null);
    try {
      let res = await captureApi.detectReference(projectId, ({ percent, message }) => {
        setProgress({ percent: Math.max(1, Math.round(percent * 0.45)),
          message: percent < 100 ? message : 'Finishing the reference check' });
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
        setPhase('manual');
      }
    } catch {
      // Detection and estimation are both model calls; without a key or
      // network neither can run. The manual tap is the twin that needs neither.
      setScanFailed(true);
      setPhase('manual');
    } finally { setBusy(''); }
  };

  useEffect(() => {
    if (!capture?.calibration && !scanned.current) { scanned.current = true; scan(); }
    // Runs once per mount: the shell remounts this step whenever the planner
    // returns to it with no saved scale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Taps are pixel positions on one specific photo. Switching the photo
  // mid-measure would re-attribute them to an image they were never drawn on.
  useEffect(() => {
    setRefPoints([]);
    setRefNatural(null);
  }, [active]);

  const tapRef = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    setPicked(-1);
    setRefPoints(refPoints.length >= 2 ? [p] : [...refPoints, p]);
  };

  // Scale in metres per pixel of the photo the reference was measured on.
  const measured = useMemo(() => {
    if (picked >= 0 && offer?.candidates?.[picked]) {
      const c = offer.candidates[picked];
      return {
        pixels: c.pixels, imageWidth: c.image_width, estimated: !!c.estimated, corner: c.corner,
        label: `${c.label} — ${c.estimated ? 'estimated in' : 'found in'} ${wallLabel(c.corner).toLowerCase()} photo`,
      };
    }
    if (refPoints.length === 2 && refNatural) {
      const dx = (refPoints[1].x - refPoints[0].x) * refNatural.width;
      const dy = (refPoints[1].y - refPoints[0].y) * refNatural.height;
      return { pixels: Math.round(Math.hypot(dx, dy)), imageWidth: refNatural.width, corner: active };
    }
    return null;
  }, [picked, offer, refPoints, refNatural, active]);

  const confirm = async () => {
    if (!measured) return;
    setBusy('scale'); setError(null);
    try {
      const fallback = references.find((r) => r.key === refKey)?.label || 'Custom reference';
      const res = await captureApi.setCalibration(projectId, {
        length_m: Number(refLength), pixels: measured.pixels,
        image_width: measured.imageWidth, label: measured.label || fallback,
        estimated: !!measured.estimated, corner: measured.corner,
      });
      onConfirmed(res);
    } catch (e) { setError({ message: e.message }); setBusy(''); }
  };

  const best = picked >= 0 ? offer?.candidates?.[picked] : null;
  const others = (offer?.candidates || []).filter((_, i) => i !== picked);
  const manualReadout = measured && picked < 0;

  const percent = progress?.percent ?? 1;
  const scanning = phase === 'scanning' || phase === 'estimating';
  const manualMode = phase === 'manual';
  const showManualCard = showing && !scanning;

  return (
    <div className="grid gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,21%)] lg:items-stretch">
      <Card className="flex min-h-0 flex-col overflow-hidden p-5">
        <p className="sr-only">Confirm the scale</p>

        {error && <div className="mb-4 shrink-0"><Notice tone="red" title={error.message} /></div>}

        {!showing ? (
          <div className="min-h-0 overflow-y-auto">
            <Notice tone={calibrated.estimated ? 'amber' : 'green'}
              title={calibrated.estimated ? 'Scale set from an estimate' : 'Scale set'}>
              <span className="font-mono text-[12px]">
                {calibrated.length_m} m over {calibrated.pixels} px
                {' = '}{calibrated.scale?.metres_per_pixel} m/px
              </span>
              <span className="block">{calibrated.label}</span>
              {calibrated.estimated && (
                <span className="block mt-1">
                  The room will be capped below high confidence while the scale
                  rests on an estimated length.
                </span>
              )}
            </Notice>
            <div className="mt-4 flex items-center gap-3 flex-wrap">
              {!capture.derived && (
                <Pill onClick={() => onGenerate()} disabled={busy === 'generate'}>
                  Generate floor plan
                </Pill>
              )}
              <Pill variant="secondary" onClick={() => { setReopening(true); scan(); }} disabled={busy === 'scan'}>
                Update the scale
              </Pill>
              <button onClick={onBackToPhotos}
                className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue">
                ← Retake a photo
              </button>
            </div>
          </div>
        ) : scanning ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <h2 className="shrink-0 text-xl font-bold text-venflo-blue">
              {phase === 'scanning' ? 'Looking for a scale reference' : 'Checking for an estimated scale'}
            </h2>
            <p className="mt-1 max-w-lg shrink-0 text-sm text-venflo-gray-500">
              Photos give shape but not size. Confirm one measurement whose real
              length you know — every wall is measured against it.
            </p>
            <div className="relative mt-4 flex min-h-[45vh] flex-1 items-center justify-center overflow-hidden rounded-md bg-venflo-blue-dark lg:min-h-0">
              {activeShotSrc && <img src={activeShotSrc} alt="" className="absolute inset-0 h-full w-full object-contain" />}
              <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
                <div className="capture-scan-line" />
              </div>
            </div>
            <div className="mt-4 shrink-0">
              <div role="progressbar"
                aria-label={phase === 'scanning' ? 'Looking for a scale reference' : 'Checking for an estimated scale'}
                aria-valuenow={percent} className="h-2.5 w-full overflow-hidden rounded-full bg-venflo-border">
                <div className="h-full rounded-full bg-venflo-blue motion-safe:transition-[width]"
                  style={{ width: `${percent}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-[13.5px] font-bold text-venflo-blue">Checking photos for scale references</span>
                <span className="text-[13px] font-semibold text-venflo-blue">{percent}%</span>
              </div>
              {progress?.message && <p className="mt-1 text-[12px] text-venflo-gray-500">{progress.message}</p>}
            </div>
          </div>
        ) : manualMode ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <SegmentedWalls walls={WALLS} photos={capture?.photos} active={active} busy={busy === 'scale'} onPick={onPick} />
            <div className="mt-3 flex min-h-0 flex-1 flex-col">
              {activeShot ? (
                <PhotoCanvas fill src={activeShotSrc} points={refPoints} onTap={tapRef} max={2} shape="line"
                  onLoad={(e) => setRefNatural({
                    width: e.currentTarget.naturalWidth,
                    height: e.currentTarget.naturalHeight,
                  })}>
                  <span className="text-[12px] text-venflo-gray-500">
                    {refPoints.length === 0 && 'Click one end of the object.'}
                    {refPoints.length === 1 && 'Now click the other end.'}
                    {refPoints.length === 2 && 'Click again to re-measure.'}
                  </span>
                  {refPoints.length > 0 && (
                    <button onClick={() => setRefPoints([])}
                      className="ml-auto text-[12px] text-venflo-gray-500 hover:text-venflo-blue">
                      Reset
                    </button>
                  )}
                </PhotoCanvas>
              ) : (
                <Notice title="Choose a wall photo">
                  Pick a saved photo above, or go back to add one.
                </Notice>
              )}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
            {best && (
              <div className="overflow-hidden rounded-md bg-white ring-1 ring-venflo-accent/40">
                {capture?.photos?.[best.corner] && (
                  <div className="relative bg-venflo-gray-100">
                    <CaptureImg url={wallPhotoUrl(capture.photos[best.corner])} className="block w-full object-contain" />
                    <Overlay polygon={best.polygon} width={best.image_width} height={best.image_height} />
                  </div>
                )}
                <div className="p-3.5">
                  <div className="flex items-start justify-between gap-1.5">
                    <p className="text-[13.5px] font-semibold text-venflo-gray-900">{best.label}</p>
                    {best.estimated && (
                      <span className="shrink-0 rounded-full bg-venflo-accent-light px-2 py-0.5 font-mono text-[9px]
                        tracking-wider text-[#7A5410]">EST</span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[10.5px] text-venflo-gray-500">
                    {wallLabel(best.corner).toUpperCase()} · {best.suggested_length_m} M OVER{' '}
                    {Math.round(best.pixels)} PX
                  </p>
                  {best.basis && (
                    <p className="mt-1 text-[11.5px] leading-snug text-venflo-gray-500">{best.basis}</p>
                  )}
                  {best.oblique && (
                    <p className="mt-1 text-[11px] text-[#7A5410]">Seen at an angle — it will measure short.</p>
                  )}
                  <div className="mt-3 flex flex-wrap items-end gap-4 pt-3">
                    <label className="block">
                      <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em]
                        text-venflo-gray-500">Real length (m)</span>
                      <input type="number" step="0.01" min="0.1" value={refLength}
                        onChange={(e) => setRefLength(e.target.value)}
                        className="w-28 rounded-full border border-venflo-border bg-venflo-gray-50 px-3 py-2
                          text-[13px] font-mono" />
                    </label>
                    <Pill onClick={confirm}
                      disabled={busy === 'scale' || !refLength || !measured}>
                      {busy === 'scale' ? 'Saving…' : 'Use this scale'}
                    </Pill>
                  </div>
                </div>
              </div>
            )}

            {best?.estimated && (
              <Notice title="This length is an estimate, not a measurement">
                Every dimension derived from it inherits that error, and the capture
                is capped below high confidence because of it. If you can measure
                anything in the room — a doorway, a court line, a tape run along one
                wall — do that instead.
                {best.reasoning && <p className="mt-1 italic">{best.reasoning}</p>}
              </Notice>
            )}

            {others.length > 0 && (
              <details className="rounded-md bg-white ring-1 ring-venflo-border">
                <summary className="cursor-pointer px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-gray-700">
                  Other objects found ({others.length})
                </summary>
                <div className="grid gap-3 p-3 pt-0 sm:grid-cols-3">
                  {offer.candidates.map((c, i) => i !== picked && (
                    <button key={i} onClick={() => select(offer, i)}
                      className="overflow-hidden rounded-md bg-white text-left ring-1 ring-venflo-border motion-safe:transition hover:ring-venflo-blue/40">
                      {capture?.photos?.[c.corner] && (
                        <div className="relative bg-venflo-gray-100">
                          <CaptureImg url={wallPhotoUrl(capture.photos[c.corner])} className="block w-full object-contain" />
                          <Overlay polygon={c.polygon} width={c.image_width} height={c.image_height} />
                        </div>
                      )}
                      <div className="p-2.5">
                        <p className="text-[12px] font-semibold text-venflo-gray-900">{c.label}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-venflo-gray-500">
                          {wallLabel(c.corner).toUpperCase()} · {c.suggested_length_m} M OVER {Math.round(c.pixels)} PX
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </Card>

      <Card className="flex min-h-0 flex-col overflow-hidden p-5">
        {(!showManualCard) ? (
          <>
            <h2 className="text-lg font-bold text-venflo-blue">
              {capture?.captured_corners?.length || 0} / {WALLS.length} saved
            </h2>
            <div className="mt-4 flex flex-col gap-2">
              {WALLS.map(({ key, label }) => (
                <div key={key}
                  className={`rounded-md px-3 py-2 ${key === active
                    ? 'ring-2 ring-venflo-blue bg-venflo-navy-tint'
                    : 'bg-venflo-gray-50'}`}>
                  <span className="block text-[13px] font-bold text-venflo-blue">{label}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {!best && (
              <div className="shrink-0 rounded-md bg-venflo-accent-light px-4 py-3 text-[12.5px] leading-snug text-[#7A5410]">
                <p className="font-semibold">
                  {scanFailed ? "AI detection isn't available right now" : 'Nothing here had a size we could confirm'}
                </p>
                <p>
                  {scanFailed
                    ? 'Measure a reference yourself below — it needs no AI.'
                    : 'Measure something yourself below, or retake a photo with a door or another known object fully in frame.'}
                </p>
              </div>
            )}

            <h2 className="mt-4 shrink-0 text-lg font-bold text-venflo-blue">Or measure it yourself</h2>
            <p className="mt-1 shrink-0 text-[12.5px] text-venflo-gray-500">
              Choose a wall photo, then click the two ends of the object.
            </p>

            <label className="mt-4 block shrink-0">
              <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em]
                text-venflo-gray-500">Object</span>
              <select value={refKey}
                onChange={(e) => {
                  setRefKey(e.target.value);
                  const r = references.find((x) => x.key === e.target.value);
                  if (r?.length_m) setRefLength(String(r.length_m));
                }}
                className="w-full rounded-full border border-venflo-border bg-venflo-gray-50 px-3 py-2
                  text-[13px] text-venflo-gray-900">
                {references.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select>
            </label>

            <label className="mt-3 block shrink-0">
              <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em]
                text-venflo-gray-500">Real length (m)</span>
              <input type="number" step="0.01" min="0.1" value={refLength}
                onChange={(e) => setRefLength(e.target.value)}
                className="w-full rounded-full border border-venflo-border bg-venflo-gray-50 px-3 py-2
                  text-[13px] font-mono" />
            </label>

            {manualReadout && (
              <p className="mt-2 shrink-0 font-mono text-[11.5px] text-venflo-gray-500">
                {measured.pixels} PX ·{' '}
                {refLength && `${(Number(refLength) / measured.pixels).toFixed(5)} M/PX`}
              </p>
            )}

            <div className="mt-auto shrink-0 pt-4">
              <Pill onClick={confirm} disabled={busy === 'scale' || !refLength || !measured}
                variant={manualMode ? 'primary' : 'secondary'} className="w-full justify-center">
                {busy === 'scale' ? 'Saving…' : 'Save scale'}
              </Pill>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
