import { useEffect, useState } from 'react';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { Btn, Eyebrow, Notice, PhotoCanvas, useMediaUrl } from './captureUi';
import { CORNERS } from './captureFlow';

/**
 * Step 03 — the measured room, and the two things a planner may do about it:
 * use it, or correct an outline by hand. The outline panel only exists here;
 * it is a correction, never a step, and it opens itself when generation
 * reports walls it could not measure.
 */
export default function CaptureResult({ capture, result, error, busy, active, onPick,
                                        onGenerate, onApply, onTrace, onClearTrace,
                                        onReshoot, onStartOver }) {
  const [refining, setRefining] = useState(false);
  const [measurePage,setMeasurePage]=useState(1);
  const measurements=result?.measurements||[];
  const pagedMeasurements=pageSlice(measurements,measurePage);
  const [wallPoints, setWallPoints] = useState([]);

  const traced = capture?.traced_walls || {};
  const traceCorner = CORNERS.find((c) => c.key === active) || CORNERS[0];
  const traceWallLabel = traceCorner.wall;
  const activeShot = capture?.photos?.[traceCorner.key];
  const activeShotSrc = useMediaUrl(activeShot?.url);

  const traceRequired = error?.kind === 'generate' ? (error.traceRequired || []) : [];
  useEffect(() => {
    if (traceRequired.length > 0) setRefining(true);
  }, [traceRequired.length]);

  // Points are pixel positions on one specific photo. Switching the corner
  // mid-trace would save them against an image they were never drawn on.
  useEffect(() => {
    setWallPoints([]);
  }, [active]);

  const tapWall = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    setWallPoints(wallPoints.length >= 4 ? [p] : [...wallPoints, p]);
  };

  const saveWall = async () => {
    await onTrace(traceCorner.key, wallPoints.map((p) => [p.y * 1000, p.x * 1000]));
    setWallPoints([]);
  };

  if (busy === 'generate') {
    return (
      <div>
        <Eyebrow>Step 03</Eyebrow>
        <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Measuring the room</h2>
        <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
          Segmenting walls from the four photos, then measuring every span
          against your scale. This can take up to a minute or two.
        </p>
        <Notice title="Working…">
          Reading the photos, measuring walls, checking the two readings of each
          dimension against each other.
        </Notice>
      </div>
    );
  }

  return (
    <div>
      <Eyebrow>Step 03</Eyebrow>
      <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Review the measured room</h2>
      <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
        Each wall's pixel span converted at your scale, with the two readings of
        every dimension checked against each other.
      </p>

      {error?.kind === 'generate' && error.unusable?.length > 0 && (
        <div className="mb-4">
          <Notice tone="red" title={error.message}>
            <button onClick={() => onReshoot(error.unusable)} className="mt-1 font-semibold underline">
              Reshoot {error.unusable.join(', ')}
            </button>
          </Notice>
        </div>
      )}
      {error?.kind === 'generate' && !error.unusable?.length && traceRequired.length === 0 && (
        <div className="mb-4">
          <Notice tone="red" title={error.message}>
            <button onClick={onGenerate} className="mt-1 font-semibold underline">Measure again</button>
            {error.estimate?.missing?.length > 0 && (
              <button onClick={() => setRefining(true)} className="mt-1 ml-3 font-semibold underline">
                Refine the outline by hand
              </button>
            )}
          </Notice>
        </div>
      )}
      {error && error.kind !== 'generate' && (
        <div className="mb-4"><Notice tone="red" title={error.message} /></div>
      )}

      {traceRequired.length > 0 && (
        <div className="mb-4">
          <Notice tone="amber" title="The AI could not measure every wall">
            Outline the remaining walls by hand — {traceRequired.join(', ')} — or
            reshoot those corners. Tracing needs no AI.
          </Notice>
        </div>
      )}

      {refining && (
        <div className="mb-4 rounded-[--radius-md] border border-venflo-border bg-white p-4">
          <p className="text-[12.5px] text-venflo-gray-600 mb-3">
            Outline any wall by hand — where the AI traced it wrong, or where it
            could not see it. Same arithmetic either way.
          </p>
          <div className="flex items-center gap-2 flex-wrap mb-3">
            {CORNERS.map((c) => (
              <button key={c.key} onClick={() => { onPick(c.key); setWallPoints([]); }}
                className={`px-2.5 py-1 rounded-full font-mono text-[10.5px] tracking-wide
                  border motion-safe:transition ${
                  active === c.key ? 'bg-venflo-blue text-white border-venflo-blue'
                    : traced[c.key] ? 'border-venflo-green text-venflo-green'
                      : traceRequired.includes(c.key) ? 'border-venflo-accent text-[#7A5410]'
                        : 'border-venflo-border text-venflo-gray-500 hover:bg-venflo-gray-50'}`}>
                {traced[c.key] ? '✓ ' : ''}{c.wall.toUpperCase()}
              </button>
            ))}
          </div>
          {activeShot ? (
            <>
              <p className="text-[12.5px] text-venflo-gray-600 mb-2">
                Click the four corners of the <strong>{traceWallLabel} wall</strong> —
                where it meets the ceiling on each side, then the floor.
              </p>
              <PhotoCanvas src={activeShotSrc}
                points={wallPoints.length ? wallPoints
                  : (traced[traceCorner.key]?.polygon || []).map(([y, x]) => ({ x: x / 1000, y: y / 1000 }))}
                onTap={tapWall} max={4} shape="polygon"
                tone={wallPoints.length ? 'accent' : traced[traceCorner.key] ? 'green' : 'accent'}>
                <span className="text-[12px] text-venflo-gray-500">
                  {wallPoints.length === 0 && traced[traceCorner.key] && 'Saved. Click to redraw.'}
                  {wallPoints.length === 0 && !traced[traceCorner.key] && 'Click the wall\u2019s corners.'}
                  {wallPoints.length > 0 && wallPoints.length < 4 && 'Keep going.'}
                  {wallPoints.length === 4 && 'Ready to save.'}
                </span>
                <span className="ml-auto flex items-center gap-3">
                  {wallPoints.length > 0 && (
                    <button onClick={() => setWallPoints([])}
                      className="text-[12px] text-venflo-gray-500 hover:text-venflo-blue">Reset</button>
                  )}
                  {traced[traceCorner.key] && !wallPoints.length && (
                    <button onClick={() => onClearTrace(traceCorner.key)}
                      className="text-[12px] text-venflo-red hover:underline">Remove</button>
                  )}
                </span>
              </PhotoCanvas>
              <div className="flex items-center gap-3 mt-3">
                <Btn onClick={saveWall} disabled={wallPoints.length !== 4 || busy === 'wall'}>
                  {busy === 'wall' ? 'Saving…' : `Save ${traceWallLabel} wall`}
                </Btn>
                <Btn variant="ghost" onClick={onGenerate}>Measure again</Btn>
              </div>
            </>
          ) : (
            <Notice title="No photo for this corner yet">Pick a photographed corner on the plan.</Notice>
          )}
        </div>
      )}

      {result && (
        <div className="space-y-3">
          <div className="rounded-[--radius-md] border border-venflo-border overflow-hidden">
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
            <details className="rounded-[--radius-md] border border-venflo-border bg-white">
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
                        {m.orientation !== 'facing' && (
                          <span className="ml-1.5 font-mono text-[9.5px] text-[#7A5410] tracking-wider">
                            {m.clipped?.length ? 'CUT OFF' : 'OBLIQUE'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">{m.corner}</td>
                      <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">{m.span_px} px</td>
                      <td className={`px-4 py-1.5 font-mono text-right font-bold ${
                        m.orientation === 'facing'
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

          <div className="flex items-center gap-3 flex-wrap">
            <Btn onClick={onApply} disabled={busy === 'apply'}
              className="!bg-venflo-green hover:!brightness-110">
              {busy === 'apply' ? 'Applying…' : 'Use these dimensions'}
            </Btn>
            <Btn variant="ghost" onClick={() => setRefining((v) => !v)}>
              {refining ? 'Hide outline tools' : 'Refine outline'}
            </Btn>
            <Btn variant="ghost" onClick={onStartOver}>Start over</Btn>
          </div>
        </div>
      )}

      {!result && refining === false && !traceRequired.length && !error && (
        <div className="flex items-center gap-3 mt-4">
          <Btn variant="ghost" onClick={onGenerate}>Measure the room</Btn>
          <Btn variant="ghost" onClick={onStartOver}>Start over</Btn>
        </div>
      )}
    </div>
  );
}
