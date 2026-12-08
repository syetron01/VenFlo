import { useEffect, useState } from 'react';
import { captureApi } from '../../api/endpoints';
import {
  Btn,
  Card,
  Notice,
  PhotoCanvas,
  Pill,
  SegmentedWalls,
  useMediaUrl,
} from './captureUi';
import CaptureAnalysis from './CaptureAnalysis';
import { WALLS, wallLabel, wallPhotoUrl } from './captureFlow';

function toCanvasPoints(polygon) {
  if (!Array.isArray(polygon)) return [];
  return polygon.map(([y, x]) => ({
    x: Math.max(0, Math.min(1, Number(x) / 1000)),
    y: Math.max(0, Math.min(1, Number(y) / 1000)),
  }));
}

function toNormPolygon(points) {
  return points.map((p) => [
    Math.round(p.y * 10000) / 10,
    Math.round(p.x * 10000) / 10,
  ]);
}

/**
 * Step 03 — Review & adjust Gemini's 4-corner wall traces.
 *
 * Gemini pre-fills an editable 4-corner polygon on each wall photo so the
 * planner can drag any misaligned corner before OpenCV measures the venue.
 */
export default function CaptureWalls({
  projectId,
  capture,
  active,
  onPick,
  onConfirmed,
  onBackToScale,
  onBackToPhotos,
}) {
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [aiDrafts, setAiDrafts] = useState({});
  const [drafts, setDrafts] = useState(() => {
    const initial = {};
    for (const { key } of WALLS) {
      const saved = capture?.traced_walls?.[key]?.polygon;
      if (saved?.length >= 3) initial[key] = saved;
    }
    return initial;
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    if (typeof captureApi.detectWalls !== 'function') {
      setError({ message: 'Wall auto-detection is unavailable right now. Refresh the page or trace the 4 corners manually.' });
      setLoading(false);
      return undefined;
    }
    captureApi
      .detectWalls(projectId, setProgress)
      .then((res) => {
        if (cancelled) return;
        const nextAi = {};
        const nextDrafts = {};
        for (const { key } of WALLS) {
          const entry = res?.walls?.[key];
          if (entry?.polygon?.length >= 3) {
            nextAi[key] = entry.polygon;
            nextDrafts[key] = capture?.traced_walls?.[key]?.polygon || entry.polygon;
          } else if (capture?.traced_walls?.[key]?.polygon?.length >= 3) {
            nextDrafts[key] = capture.traced_walls[key].polygon;
          }
        }
        setAiDrafts(nextAi);
        setDrafts(nextDrafts);
        if (res?.ai_unavailable && res?.warnings?.length) {
          setError({ message: res.warnings[0], kind: 'warn' });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError({ message: err?.message || 'Could not load wall outlines. You can trace them manually.' });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const activeWall = WALLS.find((w) => w.key === active) || WALLS[0];
  const activeShot = capture?.photos?.[activeWall.key];
  const activeShotSrc = useMediaUrl(wallPhotoUrl(activeShot));
  const currentPoly = drafts[activeWall.key] || [];
  const canvasPoints = toCanvasPoints(currentPoly);
  const allReady = WALLS.every(({ key }) => (drafts[key]?.length || 0) >= 4);

  const handleTap = (e) => {
    if (saving) return;
    const box = e.currentTarget.getBoundingClientRect();
    const pt = {
      x: Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)),
    };
    const nextPts = canvasPoints.length >= 4 ? [pt] : [...canvasPoints, pt];
    setDrafts((prev) => ({ ...prev, [activeWall.key]: toNormPolygon(nextPts) }));
  };

  const handleDragPoint = (idx, nextPt) => {
    const nextPts = canvasPoints.map((p, i) => (i === idx ? nextPt : p));
    setDrafts((prev) => ({ ...prev, [activeWall.key]: toNormPolygon(nextPts) }));
  };

  const handleConfirmAll = async () => {
    if (!allReady || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {};
      for (const { key } of WALLS) {
        payload[key] = {
          polygon: drafts[key],
          confirmed: true,
        };
      }
      const updated = await captureApi.saveWalls(projectId, payload);
      onConfirmed(updated);
    } catch (err) {
      setError({ message: err?.message || 'Could not save wall outlines.' });
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <CaptureAnalysis
        capture={capture}
        active={active}
        progress={progress}
        title="Preparing editable wall traces"
        description="Gemini is outlining each wall so you can review and adjust the corners."
      />
    );
  }

  return (
    <div className="grid gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,26%)] lg:items-stretch">
      {/* ---- Left: Interactive 4-Corner Wall Editor ---- */}
      <div className="flex min-h-0 flex-col gap-3">
        <SegmentedWalls
          walls={WALLS}
          photos={capture?.photos}
          active={activeWall.key}
          busy={saving}
          onPick={onPick}
        />

        {activeShot ? (
          <div className="h-[clamp(15rem,36vw,24rem)] overflow-hidden rounded-md border border-venflo-border lg:flex-1">
            <PhotoCanvas
              fill
              src={activeShotSrc}
              points={canvasPoints}
              onTap={handleTap}
              onDragPoint={handleDragPoint}
              max={4}
              shape="polygon"
              tone={canvasPoints.length === 4 ? 'green' : 'accent'}
            >
              <span className="text-[12px] text-venflo-gray-500">
                {canvasPoints.length === 4
                  ? 'Drag any corner to adjust, or click to redraw.'
                  : `Click ${4 - canvasPoints.length} more corner(s) clockwise from top-left.`}
              </span>
              <span className="ml-auto flex items-center gap-3">
                {aiDrafts[activeWall.key] && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      setDrafts((prev) => ({ ...prev, [activeWall.key]: aiDrafts[activeWall.key] }))
                    }
                    className="text-[12px] font-medium text-venflo-blue hover:underline"
                  >
                    Reset to AI
                  </button>
                )}
                {canvasPoints.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setDrafts((prev) => ({ ...prev, [activeWall.key]: [] }))}
                    className="text-[12px] text-venflo-gray-500 hover:text-venflo-red"
                  >
                    Clear
                  </button>
                )}
              </span>
            </PhotoCanvas>
          </div>
        ) : (
          <Notice title="Photo missing">Go back to upload a photo for {activeWall.label}.</Notice>
        )}
      </div>

      {/* ---- Right: Wall Checklist & Confirm CTA ---- */}
      <Card className="flex min-h-0 flex-col justify-between gap-4 overflow-y-auto p-5">
        <div className="space-y-3">
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-venflo-gray-500">
              Step 03
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-venflo-blue">Review wall traces</h2>
            <p className="mt-1 text-[13px] leading-snug text-venflo-gray-500">
              Drag any corner if Gemini’s outline is off, then confirm to measure the venue.
            </p>
          </div>

          {error && (
            <Notice tone={error.kind === 'warn' ? 'amber' : 'red'} title={error.message} />
          )}

          <ul className="space-y-1.5" aria-label="Wall trace checklist">
            {WALLS.map((w) => {
              const pts = drafts[w.key]?.length || 0;
              const ready = pts >= 4;
              const isCurrent = w.key === activeWall.key;
              return (
                <li key={w.key}>
                  <button
                    type="button"
                    onClick={() => onPick(w.key)}
                    className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-[12.5px] motion-safe:transition ${
                      isCurrent
                        ? 'border-venflo-blue bg-venflo-navy-tint font-semibold text-venflo-blue'
                        : 'border-venflo-border bg-white text-venflo-gray-700 hover:bg-venflo-gray-50'
                    }`}
                  >
                    <span>{w.label}</span>
                    <span
                      className={`font-mono text-[11px] ${
                        ready ? 'text-venflo-green' : 'text-[#7A5410]'
                      }`}
                    >
                      {ready ? '✓ 4 corners' : `${pts}/4`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-2 border-t border-venflo-border pt-3">
          <Pill
            onClick={handleConfirmAll}
            disabled={!allReady || saving}
            className="w-full justify-center"
          >
            {saving ? 'Measuring venue…' : 'Confirm & Measure Venue'}
          </Pill>
          <div className="flex items-center justify-between pt-1">
            <Btn variant="ghost" type="button" onClick={onBackToScale} disabled={saving} className="!px-3 !py-1.5 !text-xs">
              ← Adjust scale
            </Btn>
            <button
              type="button"
              onClick={onBackToPhotos}
              disabled={saving}
              className="text-[12px] text-venflo-gray-500 hover:text-venflo-blue"
            >
              Retake photos
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
