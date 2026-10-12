import { useEffect, useMemo, useRef, useState } from 'react';
import { captureApi } from '../../api/endpoints';
import { Btn, CaptureImg, Eyebrow, Notice, Overlay, PhotoCanvas, useMediaUrl } from './captureUi';

/**
 * Step 02 — one scale confirmation. Detection runs on arrival and the best
 * candidate is the single primary card; the estimate is the automatic
 * fallback, and the manual tap is the path that needs no AI at all. Nothing is
 * saved until the planner confirms: the KB anchor is that every measurement
 * rests on a reference the planner accepted.
 */
export default function CaptureScale({ projectId, capture, active, references,
                                       onConfirmed, onGenerate, onBackToPhotos }) {
  const calibrated = capture?.calibration;
  const [phase, setPhase] = useState(calibrated ? 'idle' : 'scanning');
  const [offer, setOffer] = useState(null);
  const [picked, setPicked] = useState(-1);
  const [refKey, setRefKey] = useState('door');
  const [refLength, setRefLength] = useState('2.03');
  const [refPoints, setRefPoints] = useState([]);
  const [refNatural, setRefNatural] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [scanFailed, setScanFailed] = useState(false);
  const [reopening, setReopening] = useState(false);
  const scanned = useRef(false);

  const activeShot = capture?.photos?.[active];
  const activeShotSrc = useMediaUrl(activeShot?.url);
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
    try {
      let res = await captureApi.detectReference(projectId);
      if (!res.candidates?.length) res = await captureApi.estimateReference(projectId);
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
        label: `${c.label} — ${c.estimated ? 'estimated in' : 'found in'} ${c.corner}`,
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

  return (
    <div>
      <Eyebrow>Step 02</Eyebrow>
      <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Confirm the scale</h2>
      <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
        Photos give shape but not size. Confirm one measurement whose real
        length you know — every wall is measured against it.
      </p>

      {error && <div className="mb-4"><Notice tone="red" title={error.message} /></div>}

      {!showing ? (
        <div className="space-y-4">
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
          <div className="flex items-center gap-3 flex-wrap">
            {!capture.derived && (
              <Btn variant="accent" onClick={onGenerate} disabled={busy === 'generate'}>
                Generate floor plan
              </Btn>
            )}
            <Btn variant="ghost" onClick={() => { setReopening(true); scan(); }} disabled={busy === 'scan'}>
              Update the scale
            </Btn>
            <button onClick={onBackToPhotos}
              className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue">
              ← Retake a photo
            </button>
          </div>
        </div>
      ) : phase === 'scanning' ? (
        <Notice title="Looking for something with a known size…">
          A door, a door frame or a round banquet table — anything whose size is
          standard. If none is found, a length estimate is the fallback.
        </Notice>
      ) : (
        <div className="space-y-4">
          {best && (
            <div className="rounded-[--radius-md] border-2 border-venflo-accent overflow-hidden bg-white">
              {capture?.photos?.[best.corner] && (
                <div className="relative">
                  <CaptureImg url={capture.photos[best.corner].url}
                    className="block w-full h-40 object-cover" />
                  <Overlay polygon={best.polygon} width={best.image_width} height={best.image_height} />
                </div>
              )}
              <div className="p-3.5">
                <div className="flex items-start justify-between gap-1.5">
                  <p className="text-[13.5px] font-semibold text-venflo-gray-900">{best.label}</p>
                  {best.estimated && (
                    <span className="font-mono text-[9px] tracking-wider text-[#7A5410]
                      bg-venflo-accent-light px-1.5 py-0.5 rounded shrink-0">EST</span>
                  )}
                </div>
                <p className="font-mono text-[10.5px] text-venflo-gray-500 mt-0.5">
                  {best.corner.toUpperCase()} · {best.suggested_length_m} M OVER{' '}
                  {Math.round(best.pixels)} PX
                </p>
                {best.basis && (
                  <p className="text-[11.5px] text-venflo-gray-500 mt-1 leading-snug">{best.basis}</p>
                )}
                {best.oblique && (
                  <p className="text-[11px] text-[#7A5410] mt-1">Seen at an angle — it will measure short.</p>
                )}
                <div className="flex items-end gap-4 flex-wrap mt-3 pt-3 border-t border-venflo-border">
                  <label className="block">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.14em]
                      text-venflo-gray-500 mb-1">Real length (m)</span>
                    <input type="number" step="0.01" min="0.1" value={refLength}
                      onChange={(e) => setRefLength(e.target.value)}
                      className="w-28 px-3 py-2 border border-venflo-border rounded-[--radius-sm]
                        text-[13px] font-mono" />
                  </label>
                  <Btn variant="accent" onClick={confirm}
                    disabled={busy === 'scale' || !refLength || !measured}>
                    {busy === 'scale' ? 'Saving…' : 'Use this scale'}
                  </Btn>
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

          {!best && (
            <Notice title={scanFailed
              ? "AI detection isn't available right now"
              : 'Nothing here had a size we could confirm'}>
              {scanFailed
                ? 'Measure a reference yourself below — it needs no AI.'
                : 'Nothing in these photos could support an estimate either. Measure something yourself below, or reshoot a corner with a door or other known object fully in frame.'}
            </Notice>
          )}

          {others.length > 0 && (
            <details className="rounded-[--radius-md] border border-venflo-border bg-white">
              <summary className="px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-gray-700 cursor-pointer">
                Other objects found ({others.length})
              </summary>
              <div className="grid sm:grid-cols-3 gap-3 p-3 pt-0">
                {offer.candidates.map((c, i) => i !== picked && (
                  <button key={i} onClick={() => select(offer, i)}
                    className="text-left rounded-[--radius-md] border-2 border-venflo-border
                      overflow-hidden bg-white motion-safe:transition hover:border-venflo-gray-300">
                    {capture?.photos?.[c.corner] && (
                      <div className="relative">
                        <CaptureImg url={capture.photos[c.corner].url}
                          className="block w-full h-24 object-cover" />
                        <Overlay polygon={c.polygon} width={c.image_width} height={c.image_height} />
                      </div>
                    )}
                    <div className="p-2.5">
                      <p className="text-[12px] font-semibold text-venflo-gray-900">{c.label}</p>
                      <p className="font-mono text-[10px] text-venflo-gray-500 mt-0.5">
                        {c.corner.toUpperCase()} · {c.suggested_length_m} M OVER {Math.round(c.pixels)} PX
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </details>
          )}

          <details open={phase === 'manual'}
            className="rounded-[--radius-md] border border-venflo-border bg-white">
            <summary className="px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-gray-700 cursor-pointer">
              Or measure it yourself
            </summary>
            <div className="p-3.5 pt-0">
              <p className="text-[12.5px] text-venflo-gray-500 mt-1 mb-3">
                Pick the photo on the plan, then click the two ends of the object.
              </p>
              {activeShot ? (
                <PhotoCanvas src={activeShotSrc} points={refPoints} onTap={tapRef} max={2} shape="line"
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
                <Notice title="No photo for this corner yet">
                  Pick a photographed corner on the plan, or go back to step 01.
                </Notice>
              )}
              <div className="flex items-end gap-4 flex-wrap mt-4">
                <label className="block">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.14em]
                    text-venflo-gray-500 mb-1">Object</span>
                  <select value={refKey}
                    onChange={(e) => {
                      setRefKey(e.target.value);
                      const r = references.find((x) => x.key === e.target.value);
                      if (r?.length_m) setRefLength(String(r.length_m));
                    }}
                    className="px-3 py-2 border border-venflo-border rounded-[--radius-sm]
                      text-[13px] bg-white min-w-[13rem]">
                    {references.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.14em]
                    text-venflo-gray-500 mb-1">Real length (m)</span>
                  <input type="number" step="0.01" min="0.1" value={refLength}
                    onChange={(e) => setRefLength(e.target.value)}
                    className="w-28 px-3 py-2 border border-venflo-border rounded-[--radius-sm]
                      text-[13px] font-mono" />
                </label>
                <Btn onClick={confirm} disabled={busy === 'scale' || !refLength || !measured}>
                  {busy === 'scale' ? 'Saving…' : 'Save scale'}
                </Btn>
                {manualReadout && (
                  <p className="font-mono text-[11.5px] text-venflo-gray-500 pb-2.5">
                    {measured.pixels} PX ·{' '}
                    {refLength && `${(Number(refLength) / measured.pixels).toFixed(5)} M/PX`}
                  </p>
                )}
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
