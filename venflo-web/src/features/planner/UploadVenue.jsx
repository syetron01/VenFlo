import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { captureApi } from '../../api/endpoints';
import { fetchProjects } from '../../store/projectSlice';
import PremiumGate from '../../components/PremiumGate';
import {
  WALLS, STEPS, nextMissingWall, resultFromCapture,
  stageToStep, stepAvailable, stepDone, wallWithMostOutlines,
} from './captureFlow';
import { Pill } from './captureUi';
import CapturePhotos from './CapturePhotos';
import CaptureScale from './CaptureScale';
import CaptureWalls from './CaptureWalls';
import CaptureResult from './CaptureResult';
import BlueprintCapture from './BlueprintCapture';
import { toast } from '../../utils/toast';

// The wall the selector starts on before the planner picks another. The
// capture always begins at the front wall, matching the shooting order in the
// capture guide.
const DEFAULT_WALL_KEY = WALLS.find((wall) => wall.label === 'Front wall')?.key || WALLS[0].key;

/**
 * AI Venue Capture — the guided flow: four photos → one confirmed scale →
 * measured room → review.
 *
 * The shell owns the capture session and the step; each step component owns
 * its own working state. The survey plan stays alongside as instruction,
 * progress and, once generated, the deliverable.
 *
 * Calibration is mandatory and enforced by the server at generate. A
 * photograph fixes a room's shape but not its size, so without a scale
 * reference any dimension would be invented — and it would flow straight into
 * occupant load and every compliance verdict downstream.
 */
export default function UploadVenue() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const isFree = currentUser?.User_Tier === 'free';

  const [capture, setCapture] = useState(null);
  const [references, setReferences] = useState([]);
  const [step, setStep] = useState(null);
  const [active, setActive] = useState(DEFAULT_WALL_KEY);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [switchTo, setSwitchTo] = useState(null);

  const refresh = useCallback(async () => {
    try { setCapture(await captureApi.get(id)); }
    catch (e) { setError({ message: e.message }); }
  }, [id]);

  useEffect(() => {
    captureApi.listReferences().then(setReferences).catch(() => setReferences([]));
    refresh();
  }, [refresh]);

  // Land on whatever the capture still needs, then let the planner steer.
  useEffect(() => {
    if (capture && step === null) {
      const savedOutlines = Object.keys(capture.traced_walls || {});
      const targetStep = stageToStep(capture.stage);
      if (targetStep === 'result' && !capture.derived?.width) {
        setActive(nextMissingWall(savedOutlines) || DEFAULT_WALL_KEY);
        setStep('walls');
        return;
      }
      if (capture.stage === 'generate') {
        setActive(nextMissingWall(savedOutlines) || DEFAULT_WALL_KEY);
        setStep('walls');
        return;
      }
      const suggested = capture.captured_corners?.length
        ? (nextMissingWall(capture.captured_corners) || DEFAULT_WALL_KEY)
        : DEFAULT_WALL_KEY;
      setActive(wallWithMostOutlines(capture.diagnostics?.wall_overlays, suggested));
      setStep(targetStep);
    }
  }, [capture, step]);

  // If the planner chose Blueprint from Create Project (?source=blueprint), switch automatically.
  useEffect(() => {
    if (!capture || busy) return;
    const requested = new URLSearchParams(location?.search || '').get('source');
    if (requested === 'blueprint' && (capture.input_kind || 'photos') === 'photos'
        && !capture.captured_corners?.length && !capture.blueprint?.image_url) {
      captureApi.chooseSource(id, 'blueprint', false)
        .then((next) => { setCapture(next); setResult(null); setStep(null); })
        .catch((e) => setError({ kind: 'source', message: e.message }));
    }
  }, [capture, busy, id, location?.search]);

  const captured = capture?.captured_corners || [];
  const calibrated = !!capture?.calibration;
  const tracedCount = Object.keys(capture?.traced_walls || {}).length;
  const derived = useMemo(() => result ?? resultFromCapture(capture), [result, capture]);

  // --- actions -------------------------------------------------------------

  const upload = async (corner, file, method) => {
    if (!file) return;
    setBusy(corner); setError(null);
    try {
      const res = method === 'Snap'
        ? await captureApi.uploadPhoto(id, corner, file, method)
        : await captureApi.uploadPhoto(id, corner, file);
      setCapture(res.capture);
      // A photo change invalidates whatever was measured from the old set.
      setResult(null);
      // Let the planner review all four photos and explicitly continue. Do not
      // jump to the next wall — the planner decides which wall to upload next.
      if (res.calibration_cleared) setStep('scale');
    } catch (e) {
      toast.error(e?.message || 'Could not upload that photo. Please try again.');
    } finally { setBusy(''); }
  };

  const removePhoto = async (corner) => {
    setBusy(corner); setError(null);
    try {
      const res = await captureApi.deletePhoto(id, corner);
      setCapture(res.capture);
      setResult(null);
      setActive(corner);
    } catch (e) {
      toast.error(e?.message || 'Could not remove that photo. Please try again.');
    } finally { setBusy(''); }
  };

  const generate = async (manualDimensions) => {
    setBusy('generate'); setProgress(null); setError(null); setStep('result');
    try {
      const res = await captureApi.generate(id, setProgress, manualDimensions);
      setResult(res); setCapture(res.capture); setStep('result');
      setActive((current) => wallWithMostOutlines(res.capture?.diagnostics?.wall_overlays, current));
      return true;
    } catch (e) {
      const detail = e.data?.detail;
      const d = typeof detail === 'object' && !Array.isArray(detail) ? detail : null;
      const analysis = d?.analysis;
      const unusable = analysis
        ? Object.entries(analysis.per_corner || {})
          .filter(([, r]) => !r.quality?.usable).map(([c]) => c)
        : [];
      setActive((current) => wallWithMostOutlines(d?.wall_overlays, current));
      setError({
        kind: 'generate', message: d?.message || e.message,
        traceRequired: d?.trace_required || [], unusable,
        estimate: d?.estimate ?? (manualDimensions ? error?.estimate : null),
        wallOutlines: d?.wall_overlays ?? (manualDimensions ? error?.wallOutlines : null),
      });
      return false;
    } finally { setBusy(''); }
  };

  const apply = async () => {
    setBusy('apply');
    try {
      await captureApi.apply(id);
      await dispatch(fetchProjects());
      navigate(`/planner/projects/${id}/editor`, { state: { mode: 'photos' } });
    } catch (e) { setError({ kind: 'apply', message: e.message }); setBusy(''); }
  };

  const trace = async (corner, polygon, measurement) => {
    setBusy('wall'); setError(null);
    try {
      const res = measurement === undefined
        ? await captureApi.traceWall(id, corner, polygon)
        : await captureApi.traceWall(id, corner, polygon, measurement);
      setCapture(res);
      // An outline change makes any shown result stale (the server agrees).
      setResult(null);
      return true;
    } catch (e) {
      setError({ kind: 'trace', message: e.message });
      return false;
    }
    finally { setBusy(''); }
  };

  const reshoot = (corners) => {
    setError(null);
    setActive(corners[0]);
    setStep('photos');
  };

  const startOver = async () => {
    setError(null);
    try {
      const res = await captureApi.reset(id);
      setCapture(res);
      setResult(null); setStep('photos'); setActive(DEFAULT_WALL_KEY);
    } catch (e) {
      setError({ message: e.message });
    }
  };

  const chooseSource = async (kind, discard = false) => {
    if (kind === (capture?.input_kind || 'photos')) return;
    if (!discard && (capture?.captured_corners?.length || capture?.blueprint?.image_url)) {
      setSwitchTo(kind); return;
    }
    setBusy('source'); setError(null);
    try {
      const next = await captureApi.chooseSource(id, kind, discard);
      setCapture(next); setResult(null); setStep(null); setSwitchTo(null);
    } catch (e) { setError({ kind:'source', message: e.message }); }
    finally { setBusy(''); }
  };

  // --- render --------------------------------------------------------------

  // After the hooks, never before them - an early return above would change the
  // hook order between tiers.
  if (isFree) {
    return (
      <PremiumGate title="AI Venue Capture is a Premium feature">
        Use venue photos or a blueprint image to create a reviewed, scaled floor plan
        from a calibration reference you measure on site. On the Free plan, set the
        room dimensions by hand instead.
      </PremiumGate>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-6 lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:pb-0">
      <header className="flex flex-wrap items-end justify-between gap-4 shrink-0">
        <div>
          <Link to="/planner/projects"
            className="text-[12px] font-medium text-venflo-gray-500 hover:text-venflo-blue">
            ← Projects
          </Link>
          <h1 className="mt-1 text-[24px] font-bold leading-tight text-venflo-blue">
            AI Venue Capture
          </h1>
        </div>

        {capture && (
          <div className="flex items-center rounded-full bg-venflo-navy-tint p-1" aria-label="Capture source">
            {[['photos','Venue photos'],['blueprint','Blueprint photo / image']].map(([kind,label])=>{
              const isActive = (capture.input_kind || 'photos') === kind;
              return (
                <button key={kind} type="button" disabled={!!busy}
                  aria-pressed={isActive} onClick={()=>chooseSource(kind)}
                  className={`rounded-full px-4 py-2 text-[13px] font-semibold motion-safe:transition vf-lift disabled:cursor-not-allowed disabled:opacity-40 ${
                    isActive
                      ? 'bg-venflo-blue text-white shadow-sm'
                      : 'text-venflo-blue hover:bg-white/60'}`}>
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {switchTo && (
        <div className="shrink-0 rounded-md bg-white p-4 vf-card-shadow">
          <p className="text-sm text-venflo-text">Switching source discards this capture draft. Your applied floor plan stays in the project until you accept a replacement.</p>
          <div className="mt-3 flex gap-2">
            <Pill disabled={!!busy} onClick={()=>chooseSource(switchTo,true)}>Discard draft and switch</Pill>
            <Pill variant="secondary" onClick={()=>setSwitchTo(null)}>Keep current source</Pill>
          </div>
        </div>
      )}
      {error && (capture?.input_kind==='blueprint' || !capture || error.kind==='source') && (
        <p role="alert" className="shrink-0 text-sm text-venflo-red">{error.message}</p>
      )}

      {capture?.input_kind==='blueprint' ? (
        <div className="flex-1 min-h-0">
          <BlueprintCapture projectId={id} initialDraft={capture.blueprint}
            onDraft={next=>setCapture(prev=>({...prev,blueprint:next}))}
            onReview={()=>navigate(`/planner/projects/${id}/review?source=blueprint`,{state:{mode:'blueprint'}})}/>
        </div>
      ) : (
        <>
          <CaptureStepTracker step={step} captured={captured} calibrated={calibrated}
            tracedCount={tracedCount} hasResult={!!derived || error?.kind === 'generate'} busy={busy} onPick={setStep} />

          <div className="flex-1 min-h-0">
            {!capture ? (
              <p className="text-[13px] text-venflo-gray-500">Loading the capture…</p>
            ) : (
              <>
                {step === 'photos' && (
                  <CapturePhotos capture={capture} active={active} busy={busy}
                    onPick={setActive} onUpload={upload}
                    onDelete={removePhoto}
                    onRefresh={refresh}
                    onError={(message) => setError(message ? { message } : null)}
                    onContinue={() => setStep('scale')}
                    editorHref={`/planner/projects/${id}/editor`} />
                )}
                {step === 'scale' && (
                  <CaptureScale projectId={id} capture={capture} active={active}
                    references={references} onPick={setActive}
                    onConfirmed={(next) => { setCapture(next); setResult(null); setStep('walls'); }}
                    onContinueToWalls={() => setStep('walls')}
                    onGenerate={generate}
                    onBackToPhotos={() => setStep('photos')} />
                )}
                {step === 'walls' && (
                  <CaptureWalls projectId={id} capture={capture} active={active}
                    onPick={setActive}
                    onConfirmed={(next) => { setCapture(next); setResult(null); generate(); }}
                    onBackToScale={() => setStep('scale')}
                    onBackToPhotos={() => setStep('photos')} />
                )}
                {step === 'result' && (
                  <CaptureResult capture={capture} result={derived} error={error} busy={busy} progress={progress}
                    active={active} onPick={setActive}
                    onGenerate={generate} onApply={apply}
                    onTrace={trace}
                    onClearTrace={(corner) => trace(corner, null)}
                    onBackToWalls={() => setStep('walls')}
                    onBackToScale={() => setStep('scale')}
                    onReshoot={reshoot} onStartOver={startOver} />
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function CaptureStepTracker({ step, captured, calibrated, tracedCount, hasResult, busy, onPick }) {
  return (
    <nav aria-label="Capture steps"
      className="flex w-full shrink-0 items-center gap-2 sm:gap-3">
      {STEPS.map((s, i) => {
        const can = stepAvailable(s.id, { capturedCount: captured.length, calibrated, hasResult });
        const done = stepDone(s.id, { capturedCount: captured.length, calibrated, tracedCount, hasResult });
        const current = step === s.id;
        const filled = current || done;
        return (
          <Fragment key={s.id}>
            <button type="button" onClick={() => onPick(s.id)} disabled={!can || !!busy}
              aria-current={current ? 'step' : undefined}
              className="flex items-center gap-2 rounded-full px-1 py-1 text-left motion-safe:transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue disabled:cursor-not-allowed">
              <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold ${
                filled ? 'bg-venflo-blue text-white' : 'bg-venflo-navy-tint text-venflo-gray-500'}`}>
                {done ? '✓' : i + 1}
              </span>
              <span className={`whitespace-nowrap text-[13px] font-bold ${filled ? 'text-venflo-blue' : 'text-venflo-gray-500'} ${can ? '' : 'opacity-60'}`}>
                {s.label}
              </span>
            </button>
            {i < STEPS.length - 1 && (
              <span aria-hidden className={`h-1 flex-1 rounded-full ${done ? 'bg-venflo-blue' : 'bg-venflo-gray-200'}`} />
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
