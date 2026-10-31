import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { captureApi } from '../../api/endpoints';
import { fetchProjects } from '../../store/projectSlice';
import PremiumGate from '../../components/PremiumGate';
import {
  CORNERS, STEPS, nextMissingCorner, resultFromCapture,
  stageToStep, stepAvailable, stepDone,
} from './captureFlow';
import { Eyebrow, Notice } from './captureUi';
import VenuePlan from './VenuePlan';
import CapturePhotos from './CapturePhotos';
import CaptureScale from './CaptureScale';
import CaptureResult from './CaptureResult';
import BlueprintCapture from './BlueprintCapture';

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
  const [active, setActive] = useState('Front-Left');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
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
    if (capture && step === null) setStep(stageToStep(capture.stage));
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
  const activeCorner = CORNERS.find((c) => c.key === active) || CORNERS[0];
  const derived = useMemo(() => result ?? resultFromCapture(capture), [result, capture]);

  // --- actions -------------------------------------------------------------

  const upload = async (corner, file) => {
    if (!file) return;
    setBusy(corner); setError(null);
    try {
      const res = await captureApi.uploadPhoto(id, corner, file);
      const before = capture;
      setCapture(res.capture);
      // A photo change invalidates whatever was measured from the old set.
      setResult(null);
      const filled = (before?.captured_corners?.length || 0) < CORNERS.length
        && res.capture.captured_corners.length === CORNERS.length;
      if (res.calibration_cleared || filled) setStep('scale');
      else setActive(nextMissingCorner(res.capture.captured_corners) || corner);
    } catch (e) {
      setError({ message: e.message });
    } finally { setBusy(''); }
  };

  const generate = async () => {
    setBusy('generate'); setError(null);
    try {
      const res = await captureApi.generate(id);
      setResult(res); setCapture(res.capture); setStep('result');
    } catch (e) {
      const d = e.data?.detail;
      const analysis = typeof d === 'object' ? d?.analysis : null;
      const unusable = analysis
        ? Object.entries(analysis.per_corner || {})
          .filter(([, r]) => !r.quality?.usable).map(([c]) => c)
        : [];
      setError(typeof d === 'object' && d
        ? { kind: 'generate', message: d.message, traceRequired: d.trace_required || [], unusable,
            estimate: d.estimate }
        : { kind: 'generate', message: e.message });
      setStep('result');
    } finally { setBusy(''); }
  };

  const apply = async () => {
    setBusy('apply');
    try {
      await captureApi.apply(id);
      await dispatch(fetchProjects());
      navigate(`/planner/projects/${id}/review`, { state: { mode: 'photos' } });
    } catch (e) { setError({ kind: 'apply', message: e.message }); setBusy(''); }
  };

  const trace = async (corner, polygon) => {
    setBusy('wall'); setError(null);
    try {
      const res = await captureApi.traceWall(id, corner, polygon);
      setCapture(res);
      // An outline change makes any shown result stale (the server agrees).
      setResult(null);
    } catch (e) { setError({ kind: 'trace', message: e.message }); }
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
      setResult(null); setStep('photos'); setActive('Front-Left');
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
    <div className="max-w-6xl mx-auto pb-12">
      <header className="mb-6">
        <Link to="/planner/projects"
          className="font-mono text-[11px] tracking-wider text-venflo-gray-500 hover:text-venflo-blue">
          ← PROJECTS
        </Link>
        <h1 className="text-[26px] font-bold text-venflo-blue mt-2 leading-tight">
          AI Venue Capture
        </h1>
        <p className="text-[13.5px] text-venflo-gray-500 mt-1 max-w-xl">
          Create a floor plan from venue photos or a blueprint image, then review
          the generated draft before continuing to the Layout Editor.
        </p>
      </header>

      {capture && <div className="mb-5" aria-label="Capture source">
        <div className="flex flex-wrap gap-2">
          {[['photos','Venue photos'],['blueprint','Blueprint photo / image']].map(([kind,label])=><button key={kind}
            disabled={!!busy} aria-pressed={(capture.input_kind || 'photos')===kind} onClick={()=>chooseSource(kind)}
            className={`rounded-lg border px-4 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue ${
              (capture.input_kind || 'photos')===kind?'border-venflo-blue bg-venflo-navy-tint text-venflo-blue':'border-venflo-border bg-white text-venflo-text'}`}>{label}</button>)}
        </div>
        {switchTo && <div className="mt-3 rounded-lg border border-venflo-border bg-white p-4">
          <p className="text-sm text-venflo-text">Switching source discards this capture draft. Your applied floor plan stays in the project until you accept a replacement.</p>
          <div className="mt-3 flex gap-2"><button className="rounded-lg bg-venflo-blue px-3 py-2 text-sm text-white" disabled={!!busy} onClick={()=>chooseSource(switchTo,true)}>Discard draft and switch</button>
            <button className="rounded-lg border border-venflo-border px-3 py-2 text-sm" onClick={()=>setSwitchTo(null)}>Keep current source</button></div>
        </div>}
      </div>}
      {error && (capture?.input_kind==='blueprint' || !capture || error.kind==='source') && <p role="alert" className="mb-4 text-sm text-venflo-red">{error.message}</p>}

      {capture?.input_kind==='blueprint' ? <BlueprintCapture projectId={id} initialDraft={capture.blueprint}
        onDraft={next=>setCapture(prev=>({...prev,blueprint:next}))}
        onReview={()=>navigate(`/planner/projects/${id}/review?source=blueprint`,{state:{mode:'blueprint'}})}/> : <>

      <div className="grid lg:grid-cols-[300px_1fr] gap-6 items-start">

        {/* ---- The plan: instruction, progress, and finally the result ---- */}
        <aside className="lg:sticky lg:top-6 bg-white rounded-[--radius-lg] border border-venflo-border p-4">
          <Eyebrow>Survey plan</Eyebrow>
          <div className="mt-2">
            <VenuePlan captured={captured} traced={capture?.traced_walls || {}}
              active={active} onPick={setActive}
              result={derived?.width ? derived : null} />
          </div>

          <div className="mt-1 pt-3 border-t border-venflo-border">
            {step === 'photos' ? (
              <>
                <p className="text-[13px] text-venflo-gray-900 leading-snug">
                  Stand at <strong className="font-mono">{activeCorner.key}</strong> and face the{' '}
                  <strong>{activeCorner.wall} wall</strong> square-on.
                </p>
                <p className="text-[12px] text-venflo-gray-500 mt-1.5 leading-relaxed">
                  A wall shot at an angle looks shorter than it is, and a room measured
                  short asks the fire code for fewer exits than it needs.
                </p>
              </>
            ) : (
              <p className="text-[13px] text-venflo-gray-900 leading-snug">
                {step === 'scale'
                  ? 'One known measurement fixes the size of every wall.'
                  : 'The measured room. Apply it, or refine an outline by hand.'}
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-px mt-3 bg-venflo-border rounded-[--radius-sm] overflow-hidden">
            {[['Photos', `${captured.length}/4`], ['Scale', calibrated ? '✓' : '—']].map(([k, v]) => (
              <div key={k} className="bg-white px-3 py-2">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-venflo-gray-500">{k}</dt>
                <dd className="font-mono text-[15px] font-bold text-venflo-blue">{v}</dd>
              </div>
            ))}
          </dl>
        </aside>

        {/* ---- Working pane ---- */}
        <main>
          <nav className="flex flex-wrap items-center gap-x-1 gap-y-2 mb-4" aria-label="Capture steps">
            {STEPS.map((s, i) => {
              const can = stepAvailable(s.id, { capturedCount: captured.length, calibrated });
              const doneFlag = stepDone(s.id, {
                capturedCount: captured.length, calibrated, hasResult: !!derived,
              });
              return (
                <span key={s.id} className="flex items-center">
                  <button onClick={() => setStep(s.id)} disabled={!can}
                    aria-current={step === s.id ? 'step' : undefined}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[--radius-sm]
                      motion-safe:transition focus-visible:outline-2 focus-visible:outline-offset-2
                      focus-visible:outline-venflo-accent disabled:opacity-40 disabled:cursor-not-allowed ${
                      step === s.id ? 'bg-venflo-blue text-white'
                        : 'text-venflo-gray-500 hover:bg-venflo-gray-100'}`}>
                    <span className={`font-mono text-[10px] font-bold ${
                      doneFlag ? 'text-venflo-green' : ''}`}>
                      {doneFlag ? '✓' : String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[12.5px] font-semibold">{s.label}</span>
                  </button>
                  {i < STEPS.length - 1 && (
                    <span aria-hidden className="w-4 h-px bg-venflo-border mx-0.5" />
                  )}
                </span>
              );
            })}
          </nav>

          {error && error.kind!=='source' && step === 'photos' && (
            <div className="mb-4"><Notice tone="red" title={error.message} /></div>
          )}

          <section className="bg-white rounded-[--radius-lg] border border-venflo-border p-5">
            {!capture ? (
              <p className="text-[13px] text-venflo-gray-500">Loading the capture…</p>
            ) : (
              <>
                {step === 'photos' && (
                  <CapturePhotos capture={capture} active={active} busy={busy}
                    onPick={setActive} onUpload={upload}
                    onContinue={() => setStep('scale')}
                    editorHref={`/planner/projects/${id}/editor`} />
                )}
                {step === 'scale' && (
                  <CaptureScale projectId={id} capture={capture} active={active}
                    references={references}
                    onConfirmed={(next) => { setCapture(next); setResult(null); setStep('result'); generate(); }}
                    onGenerate={generate}
                    onBackToPhotos={() => setStep('photos')} />
                )}
                {step === 'result' && (
                  <CaptureResult capture={capture} result={derived} error={error} busy={busy}
                    active={active} onPick={setActive}
                    onGenerate={generate} onApply={apply}
                    onTrace={trace}
                    onClearTrace={(corner) => trace(corner, null)}
                    onReshoot={reshoot} onStartOver={startOver} />
                )}
              </>
            )}
          </section>
        </main>
      </div>
      </>}
    </div>
  );
}
