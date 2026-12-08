import { useEffect, useId, useRef, useState } from 'react';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { Card, Notice, PhotoCanvas, Pill, useMediaUrl } from './captureUi';
import { WALLS, nextMissingWall, wallLabel, wallPhotoUrl } from './captureFlow';
import CaptureAnalysis from './CaptureAnalysis';
import CaptureWallDetections from './CaptureWallDetections';

function RecoveryAction({ label, help, onClick, disabled }) {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <div className="rounded-md border border-venflo-border bg-white p-3 vf-lift">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={onClick} disabled={disabled}
          className="text-left text-[13px] font-bold text-venflo-blue hover:underline disabled:cursor-not-allowed disabled:opacity-40">
          {label}
        </button>
        {/* The existing tooltip is shown in full below; this keeps the info
            affordance reachable for assistive tech. */}
        <button type="button" aria-label={`About ${label}`} aria-expanded={showHelp}
          onClick={() => setShowHelp((open) => !open)} className="sr-only">i</button>
      </div>
      <p className="mt-1 text-[11.5px] leading-snug text-venflo-gray-500">{help}</p>
    </div>
  );
}

/**
 * Step 03 — the measured room, and the two things a planner may do about it:
 * use it, or correct an outline by hand. The outline panel only exists here;
 * it is a correction, never a step, and it opens itself when generation
 * reports walls it could not measure.
 */
export default function CaptureResult({ capture, result, error, busy, progress, active, onPick,
                                        onGenerate, onApply, onTrace, onClearTrace,
                                        onReshoot, onStartOver }) {
  const traced = capture?.traced_walls || {};
  const savedWalls = WALLS.filter(({ key }) => traced[key]).map(({ key }) => key);
  const [refining, setRefining] = useState(!result && savedWalls.length > 0);
  const [jumpToOutline, setJumpToOutline] = useState(false);
  const outlineHeading = useRef(null);
  const nextHintId = useId();
  const [measurePage,setMeasurePage]=useState(1);
  const measurements=result?.measurements||[];
  const pagedMeasurements=pageSlice(measurements,measurePage);
  const [wallPoints, setWallPoints] = useState([]);
  const [wallMeasurement, setWallMeasurement] = useState(null);
  const [placingReference, setPlacingReference] = useState(false);
  const [manualDimensions, setManualDimensions] = useState({});
  const manualInput = useRef(null);

  const traceCorner = WALLS.find((wall) => wall.key === active) || WALLS[0];
  const traceWallLabel = traceCorner.wall;
  const savedTrace = traced[traceCorner.key];
  const evidence = wallMeasurement ?? savedTrace?.measurement ?? {};
  const reference = evidence.reference;
  const activeShot = capture?.photos?.[traceCorner.key];
  const activeShotSrc = useMediaUrl(wallPhotoUrl(activeShot));
  const outlines = error?.kind === 'generate' ? error.wallOutlines : capture?.diagnostics?.wall_overlays;
  const editingOutline = wallPoints.length > 0;
  const hasOutline = editingOutline ? wallPoints.length === 4 : Boolean(savedTrace);
  const validReference = !reference || (reference.points.length === 2
    && Number(reference.length_m) >= 0.1 && Number(reference.length_m) <= 200);
  const canAdvance = hasOutline && validReference;
  const wallsAfterNext = savedWalls.includes(traceCorner.key) ? savedWalls : [...savedWalls, traceCorner.key];
  const nextWall = nextMissingWall(wallsAfterNext);

  const traceRequired = error?.kind === 'generate' ? (error.traceRequired || []) : [];
  const missingDimensions = error?.kind === 'generate' ? (error.estimate?.missing || []) : [];
  const retakeWalls = WALLS.filter(({ wall }) =>
    missingDimensions.includes(wall === 'front' || wall === 'back' ? 'width' : 'depth'));
  useEffect(() => {
    if (traceRequired.length > 0) setRefining(true);
  }, [traceRequired.length]);

  useEffect(() => {
    if (missingDimensions.length > 0) manualInput.current?.focus();
  }, [missingDimensions.length]);

  useEffect(() => {
    const heading = outlineHeading.current;
    if (!jumpToOutline || !heading) return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
    setJumpToOutline(false);
  }, [jumpToOutline, refining]);

  const openOutline = (wallKey) => {
    if (wallKey) onPick(wallKey);
    setRefining(true);
    setJumpToOutline(true);
  };

  // Points belong to one photo. Switching the wall
  // mid-trace would save them against an image they were never drawn on.
  useEffect(() => {
    setWallPoints([]);
    setWallMeasurement(null);
    setPlacingReference(false);
  }, [active]);

  const tapWall = (e) => {
    if (busy) return;
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    if (placingReference && reference) {
      setWallMeasurement({ full_wall: true, reference: {
        ...reference,
        points: reference.points.length === 2
          ? [[p.y * 1000, p.x * 1000]] : [...reference.points, [p.y * 1000, p.x * 1000]],
      } });
      return;
    }
    setWallPoints(wallPoints.length >= 4 ? [p] : [...wallPoints, p]);
  };

  const measureOutlines = async (dimensions) => {
    if (await onGenerate(dimensions)) {
      setRefining(false);
      setManualDimensions({});
    }
  };

  const submitDimensions = (event) => {
    event.preventDefault();
    const dimensions = Object.fromEntries(
      missingDimensions.map((dimension) => [dimension, Number(manualDimensions[dimension])]));
    return measureOutlines(dimensions);
  };

  const advance = async () => {
    if (!nextWall && !editingOutline && !wallMeasurement && manualInput.current) {
      manualInput.current.focus();
      return;
    }
    if (editingOutline || wallMeasurement) {
      const polygon = editingOutline ? wallPoints.map((p) => [p.y * 1000, p.x * 1000]) : savedTrace.polygon;
      const measurement = reference
        ? { full_wall: true, reference: { ...reference, length_m: Number(reference.length_m) } }
        : evidence.full_wall ? { full_wall: true } : undefined;
      const saved = await onTrace(traceCorner.key, polygon, measurement);
      if (!saved) return;
      setWallPoints([]);
      setWallMeasurement(null);
      setPlacingReference(false);
    }
    if (nextWall) onPick(nextWall);
    else await measureOutlines();
  };

  if (busy === 'generate') {
    const allTraced = WALLS.every(({ key }) => traced[key]);
    return (
      <CaptureAnalysis capture={capture} active={active} progress={progress}
        title={allTraced ? 'Measuring the room' : 'Analyzing wall photos'}
        description={allTraced
          ? 'VenFlo is measuring your traced outlines against the confirmed scale.'
          : 'Gemini checks the photos for walls and doorways. VenFlo then maps them to the room.'} />
    );
  }

  const generateError = error?.kind === 'generate';
  const showActions = generateError && !error.unusable?.length && traceRequired.length === 0;

  return (
    <div className="grid gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,26%)] lg:items-stretch">
      {/* ---- Main card: wall detections, outline tools, and the measured room ---- */}
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
        {outlines && (
          <CaptureWallDetections capture={capture} outlines={outlines} active={active} onPick={onPick} />
        )}

        {refining && (
        <div className="rounded-md bg-white p-4 vf-card-shadow">
          <h3 ref={outlineHeading} tabIndex={-1}
            className="mb-1 scroll-mt-6 text-base font-bold text-venflo-blue focus:outline-none">
            {placingReference ? 'Mark a reference on the' : 'Trace the'} {traceWallLabel} wall
          </h3>
          <p className="text-[12.5px] text-venflo-gray-600 mb-3">
            Outline any wall by hand. Select Next to save the outline and move to the next wall.
          </p>
          <p className="mb-3 text-xs font-semibold text-venflo-blue">
            {savedWalls.length} of {WALLS.length} wall outlines saved
          </p>
          <div className="flex items-center gap-2 flex-wrap mb-3">
            {WALLS.map((c) => (
              <button key={c.key} onClick={() => { onPick(c.key); setWallPoints([]); }}
                aria-pressed={traceCorner.key === c.key} disabled={!!busy}
                className={`px-2.5 py-1 rounded-full font-mono text-[10.5px] tracking-wide
                  border motion-safe:transition ${
                  active === c.key ? 'bg-venflo-blue text-white border-venflo-blue'
                    : traced[c.key] ? 'border-venflo-green text-venflo-green'
                      : traceRequired.includes(c.key) ? 'border-venflo-accent text-[#7A5410]'
                        : 'border-venflo-border text-venflo-gray-500 hover:bg-venflo-gray-50'}`}>
                {traced[c.key] ? '✓ ' : ''}{c.label}
              </button>
            ))}
          </div>
          {activeShot ? (
            <>
              <p className="text-[12.5px] text-venflo-gray-600 mb-2">
                {placingReference ? 'Click the two ends of the known measurement on this wall.' : (
                  <>Click the four corners of the <strong>{traceWallLabel} wall</strong>.
                    Start at the top left and go clockwise.</>
                )}
              </p>
              <PhotoCanvas src={activeShotSrc}
                points={placingReference
                  ? (reference?.points || []).map(([y, x]) => ({ x: x / 1000, y: y / 1000 }))
                  : wallPoints.length ? wallPoints
                    : (savedTrace?.polygon || []).map(([y, x]) => ({ x: x / 1000, y: y / 1000 }))}
                onTap={tapWall} max={placingReference ? 2 : 4} shape={placingReference ? 'line' : 'polygon'}
                tone={wallPoints.length ? 'accent' : traced[traceCorner.key] ? 'green' : 'accent'}>
                {!placingReference && (
                  <>
                    <span className="text-[12px] text-venflo-gray-500">
                      {wallPoints.length === 0 && savedTrace && 'Saved. Click to redraw.'}
                      {wallPoints.length === 0 && !savedTrace && 'Click the wall\u2019s corners.'}
                      {wallPoints.length > 0 && wallPoints.length < 4 && 'Keep going.'}
                      {wallPoints.length === 4 && 'Ready to save with Next.'}
                    </span>
                    <span className="ml-auto flex items-center gap-3">
                      {wallPoints.length > 0 && (
                        <button onClick={() => setWallPoints([])} disabled={!!busy}
                          className="text-[12px] text-venflo-gray-500 hover:text-venflo-blue">Reset</button>
                      )}
                      {savedTrace && !wallPoints.length && (
                        <button onClick={() => { setWallMeasurement(null); onClearTrace(traceCorner.key); }} disabled={!!busy}
                          className="text-[12px] text-venflo-red hover:underline">Remove</button>
                      )}
                    </span>
                  </>
                )}
              </PhotoCanvas>
              {hasOutline && (
                <div className="mt-3 space-y-2 text-sm text-venflo-gray-700">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={!!evidence.full_wall} disabled={!!busy}
                      onChange={(event) => {
                        setWallMeasurement({ full_wall: event.target.checked });
                        setPlacingReference(false);
                      }} />
                    Both ends of this wall are visible and marked
                  </label>
                  {evidence.full_wall && !reference && (
                    <Pill variant="secondary" type="button" disabled={!!busy} onClick={() => {
                      setWallMeasurement({ full_wall: true, reference: { axis: 'width', length_m: '', points: [] } });
                      setPlacingReference(true);
                    }}>Add a known measurement on this wall</Pill>
                  )}
                  {reference && (
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="grid gap-1">Reference direction
                        <select value={reference.axis} disabled={!!busy}
                          onChange={(event) => setWallMeasurement({ full_wall: true, reference: {
                            ...reference, axis: event.target.value,
                          } })} className="rounded border border-venflo-border p-2">
                          <option value="width">Width</option>
                          <option value="height">Height</option>
                        </select>
                      </label>
                      <label className="grid gap-1">Reference length (m)
                        <input type="number" inputMode="decimal" min="0.1" max="200" step="any"
                          value={reference.length_m} disabled={!!busy}
                          onChange={(event) => setWallMeasurement({ full_wall: true, reference: {
                            ...reference, length_m: event.target.value,
                          } })} className="w-28 rounded border border-venflo-border p-2" />
                      </label>
                      <Pill variant="secondary" type="button" disabled={!!busy}
                        onClick={() => setPlacingReference(!placingReference)}>
                        {placingReference ? 'Show wall outline' : 'Mark reference points'}
                      </Pill>
                      <button type="button" disabled={!!busy} className="py-2 text-xs underline"
                        onClick={() => { setWallMeasurement({ full_wall: true }); setPlacingReference(false); }}>
                        Remove reference
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <Notice title="No photo for this wall yet">Choose a wall with a saved photo.</Notice>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Pill onClick={advance} disabled={!canAdvance || !!busy} aria-describedby={nextHintId}>
              {busy === 'wall' ? 'Saving…' : 'Next'}
            </Pill>
            {savedWalls.length > 0 && savedWalls.length < WALLS.length && (
              <Pill variant="secondary" onClick={() => measureOutlines()} disabled={editingOutline || !!wallMeasurement || !!busy}>
                Measure with saved outlines
              </Pill>
            )}
          </div>
          <p id={nextHintId} className="mt-2 text-xs text-venflo-gray-600">
            {!hasOutline ? 'Mark all four corners of this wall to continue.'
              : !validReference ? 'Enter the reference length and mark both ends to continue.'
              : nextWall ? `Next wall: ${wallLabel(nextWall)}.`
                : missingDimensions.length > 0 && !editingOutline && !wallMeasurement
                  ? 'Enter the missing measurements above to review the floor plan.'
                  : 'Next measures the room using all four outlines so you can review the floor plan.'}
          </p>
        </div>
      )}

      {result && error?.kind !== 'generate' && (
        <div className="space-y-3">
          <div className="overflow-hidden rounded-md bg-white ring-1 ring-venflo-border">
            <div className="bg-venflo-navy-tint px-4 py-3 flex items-baseline gap-3 flex-wrap">
              <span className="font-mono text-[22px] font-bold text-venflo-blue">
                {result.width} × {result.height} m
              </span>
              <span className={`status-chip ${
                result.confidence === 'high' ? 'complete'
                  : result.confidence === 'medium' ? 'progress' : 'mandatory'}`}>
                {result.confidence} confidence
              </span>
            </div>
            {result.reasoning && (
              <p className="px-4 py-2.5 text-[12.5px] text-venflo-gray-500 bg-white">{result.reasoning}</p>
            )}
          </div>

          {result.doors && (
            <p className="text-sm text-venflo-gray-700">
              {result.doors.length
                ? `${result.doors.length} detected ${result.doors.length === 1 ? 'door opening' : 'door openings'} on the room plan. Check placement and exit roles in the editor.`
                : 'The photos did not provide enough evidence to place a door. Add visible doors in the editor.'}
            </p>
          )}
          {result.door_review_walls?.length > 0 && (
            <Notice title="Check door positions in the editor">
              Some thresholds could not be positioned on the {result.door_review_walls.join(', ')} wall photos.
            </Notice>
          )}

          {!result.rectangular && (
            <Notice title="This room is not a simple rectangle">
              Venue capture is scoped to rectangular single-room venues. Use a
              venue template or type the dimensions in the editor.
            </Notice>
          )}

          {result.warnings?.length > 0 && (
            <Notice title={`${result.warnings.length} thing${result.warnings.length > 1 ? 's' : ''} to check`}>
              <ul className="space-y-1 mt-1">
                {result.warnings.map((w, i) => <li key={i}>· {w}</li>)}
              </ul>
            </Notice>
          )}

          {result.measurements?.length > 0 && (
            <details className="rounded-md bg-white ring-1 ring-venflo-border">
              <summary className="px-4 py-2.5 text-[12.5px] font-semibold text-venflo-gray-700 cursor-pointer">
                Where these numbers came from
              </summary>
              <table className="w-full text-[12px] px-4 pb-3">
                <thead>
                  <tr className="text-left border-y border-venflo-border">
                    {['Wall', 'From', 'Span', 'Reads'].map((h, i) => (
                      <th key={h} className={`px-4 py-1.5 font-mono text-[10px] uppercase
                        tracking-[0.12em] text-venflo-gray-500 ${i === 3 ? 'text-right' : ''}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pagedMeasurements.map((m, i) => (
                    <tr key={i} className="border-b border-venflo-gray-100 last:border-0">
                      <td className="px-4 py-1.5 capitalize">
                        {m.label}
                        {m.perspective_corrected && (
                          <span className="ml-1.5 text-[10px] text-venflo-gray-500">Perspective corrected</span>
                        )}
                        {m.orientation !== 'facing' && !m.perspective_corrected && (
                          <span className="ml-1.5 font-mono text-[9.5px] text-[#7A5410] tracking-wider">
                            {m.clipped?.length ? 'CUT OFF' : 'OBLIQUE'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">{wallLabel(m.corner)}</td>
                      <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">{m.span_px} px</td>
                      <td className={`px-4 py-1.5 font-mono text-right font-bold ${
                        m.orientation === 'facing' || m.perspective_corrected
                          ? 'text-venflo-gray-900' : 'text-venflo-gray-300 line-through'}`}>
                        {m.metres} m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <TablePagination page={measurePage} total={measurements.length} onPageChange={setMeasurePage} />
              <p className="px-4 pb-3 text-[11.5px] text-venflo-gray-500">
                Struck-through readings never set a dimension. A wall shot at an
                angle reads short, and one cut off by the edge of the frame was
                never fully in shot — either way the number is a floor, not a
                measurement.
              </p>
            </details>
          )}

        </div>
      )}

      {error && error.kind !== 'generate' && (
        <Notice tone="red" title={error.message} />
      )}
      </div>

      {/* ---- Side card: resolve a failed measurement, or act on the result ---- */}
      <Card className="flex min-h-0 flex-col overflow-y-auto p-5">
        {generateError ? (
          <>
            <h2 className="text-xl font-bold text-venflo-blue">Check your wall photos</h2>
            <p className="mt-1 text-sm text-venflo-gray-500">
              Review any outlines below and resolve the issue before measuring again.
            </p>

            <div className="mt-4 rounded-md bg-venflo-red-tint px-4 py-3 text-[12.5px] leading-snug text-venflo-red">
              {error.message}
            </div>

            {error.unusable?.length > 0 && (
              <div className="mt-4">
                <RecoveryAction label={`Retake ${error.unusable.map(wallLabel).join(', ')}`}
                  help="Return to the photo step and replace the photos that could not be used."
                  onClick={() => onReshoot(error.unusable)} disabled={!!busy} />
              </div>
            )}

            {traceRequired.length > 0 && (
              <div className="mt-4 rounded-md bg-venflo-accent-light px-4 py-3 text-[12.5px] leading-snug text-[#7A5410]">
                <p className="font-semibold text-venflo-blue">The AI could not measure every wall</p>
                <p>Trace or retake the photos for {traceRequired.map(wallLabel).join(', ')}.</p>
              </div>
            )}

            {showActions && (
              <>
                <div className="mt-4 flex flex-col gap-2">
                  {retakeWalls.length > 0 && (
                    <RecoveryAction label="Retake wall photos"
                      help="Replace photos of the walls needed for the missing dimensions."
                      onClick={() => onReshoot(retakeWalls.map(({ key }) => key))} disabled={!!busy} />
                  )}
                  {missingDimensions.length > 0 && (
                    <RecoveryAction label="Refine the outline by hand"
                      help="Open the wall editor and mark the four corners of the selected wall."
                      onClick={() => openOutline(retakeWalls[0]?.key)} disabled={!!busy} />
                  )}
                  {retakeWalls.length > 0 && (
                    <RecoveryAction label="Measure with a wall reference"
                      help="Use a known width or height on a wall with both ends visible."
                      onClick={() => openOutline(retakeWalls[0].key)} disabled={!!busy} />
                  )}
                  {(!refining || savedWalls.length < WALLS.length) && (
                    <RecoveryAction label="Measure again"
                      help="Try measuring the room again using the saved photos and outlines."
                      onClick={() => onGenerate()} disabled={editingOutline || !!busy} />
                  )}
                </div>

                {retakeWalls.length > 0 && (
                  <form onSubmit={submitDimensions} className="mt-4">
                    <p className="text-sm font-semibold text-venflo-blue">Enter the missing room dimensions</p>
                    <p className="mt-1 text-[12.5px] text-venflo-gray-500">Use the full wall-to-wall measurements.</p>
                    {missingDimensions.map((dimension, index) => (
                      <label key={dimension} className="mt-3 block text-[12.5px] font-semibold text-venflo-blue">
                        {dimension === 'depth' ? 'Room depth (m)' : 'Room width (m)'}
                        <input ref={index === 0 ? manualInput : undefined}
                          type="number" inputMode="decimal" min="1" max="200" step="any" required
                          value={manualDimensions[dimension] ?? ''}
                          onChange={(event) => setManualDimensions({ ...manualDimensions, [dimension]: event.target.value })}
                          className="mt-1 block w-full rounded-full border-2 border-venflo-blue px-4 py-2.5 text-[13px] text-venflo-gray-900 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue" />
                      </label>
                    ))}
                    <Pill type="submit" className="mt-4 w-full justify-center" disabled={editingOutline || !!wallMeasurement || !!busy}>
                      Review floor plan
                    </Pill>
                  </form>
                )}
              </>
            )}
          </>
        ) : result ? (
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-bold text-venflo-blue">Review the measured room</h2>
            <p className="mb-2 text-sm text-venflo-gray-500">
              Check the detected walls and the estimated dimensions before using the floor plan.
            </p>
            <Pill onClick={onApply} disabled={busy === 'apply'} className="w-full justify-center">
              {busy === 'apply' ? 'Applying…' : 'Use this floor plan'}
            </Pill>
            <Pill variant="secondary" onClick={() => refining ? setRefining(false) : openOutline()} className="w-full justify-center">
              {refining ? 'Hide outline tools' : 'Refine outline'}
            </Pill>
            <Pill variant="secondary" onClick={() => onGenerate()} disabled={!!busy} className="w-full justify-center">
              Analyze photos again
            </Pill>
            <Pill variant="secondary" onClick={onStartOver} className="w-full justify-center">Start over</Pill>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Pill variant="secondary" onClick={() => onGenerate()} className="w-full justify-center">Measure the room</Pill>
            <Pill variant="secondary" onClick={onStartOver} className="w-full justify-center">Start over</Pill>
          </div>
        )}
      </Card>
    </div>
  );
}
