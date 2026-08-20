import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { captureApi } from '../../api/endpoints';
import { apiObjectUrl } from '../../api/client';
import { fetchProjects } from '../../store/projectSlice';
import PremiumGate from '../../components/PremiumGate';

/**
 * AI Venue Capture — four corner photos → a scaled 2D floor plan.
 *
 * The screen is built around a survey plan rather than a list of
 * instructions. Every task here is spatial — stand in this corner, face that
 * wall, outline it — and prose cannot carry that. The plan on the left is the
 * instruction, the progress meter and, once generated, the deliverable.
 *
 * Both AI steps have a manual twin sitting directly beneath them rather than
 * behind a mode toggle: detection and segmentation are accelerators over work
 * the planner can always do by hand. That matters practically (the model may
 * have no key, no quota, or no network) and it matters for the record — the
 * measurement is identical either way, because the pipeline consumes polygons
 * and has no idea who drew them.
 *
 * Calibration is mandatory and enforced by the server at generate. A
 * photograph fixes a room's shape but not its size — a 4 m wall and a 40 m
 * wall are the same picture from far enough away — so without a scale
 * reference any dimension would be invented, and it would flow straight into
 * occupant load and every compliance verdict downstream.
 */

// Shooting order. Each corner is assigned the wall it must face square-on: a
// diagonal corner shot leaves every wall oblique and therefore unmeasurable.
const CORNERS = [
  { key: 'Front-Left', n: 1, wall: 'back' },
  { key: 'Front-Right', n: 2, wall: 'left' },
  { key: 'Back-Right', n: 3, wall: 'front' },
  { key: 'Back-Left', n: 4, wall: 'right' },
];

/**
 * Capture photos are ownership-checked server-side, and the browser will not
 * attach the Authorization header to <img src>. So the bytes come through
 * fetch and reach the element as a blob: URL, revoked when the source
 * changes or the screen unmounts.
 */
function useMediaUrl(url) {
  const [objectUrl, setObjectUrl] = useState(null);
  useEffect(() => {
    if (!url) { setObjectUrl(null); return undefined; }
    let revoked = false;
    let current = null;
    apiObjectUrl(url)
      .then((next) => {
        if (revoked) { URL.revokeObjectURL(next); return; }
        current = next;
        setObjectUrl(next);
      })
      .catch(() => setObjectUrl(null));
    return () => {
      revoked = true;
      if (current) URL.revokeObjectURL(current);
    };
  }, [url]);
  return objectUrl;
}

function CaptureImg({ url, ...rest }) {
  const src = useMediaUrl(url);
  if (!src) return <div className="h-full w-full bg-venflo-gray-100" />;
  return <img src={src} alt="" {...rest} />;
}

const STEPS = [
  { id: 'photos', label: 'Photograph' },
  { id: 'scale', label: 'Set the scale' },
  { id: 'walls', label: 'Outline walls' },
  { id: 'generate', label: 'Generate' },
];

// Server stage -> the step that resolves it.
const STAGE_STEP = {
  photos: 'photos', calibration: 'scale', generate: 'walls',
  review: 'generate', applied: 'generate',
};

// ---------------------------------------------------------------------------
// The survey plan — the one loud element on the screen.
//
// Room drawn top-down: front wall at the bottom, back at the top, so the
// corner names map to the positions they describe. Corner stations fill as
// they are photographed; the active station casts a sight-line across the room
// to the wall that shot has to capture; wall edges thicken as they are
// outlined and carry their measurement once one exists.
// ---------------------------------------------------------------------------

// The drawing area the room is fitted into. Square until the room has been
// measured, then redrawn to its real proportions — at that point the plan has
// stopped being a diagram of the task and become a drawing of the venue.
const FRAME = { cx: 130, cy: 104, w: 156, h: 140 };

function planBox(result) {
  const { cx, cy, w, h } = FRAME;
  let bw = w, bh = h;
  if (result?.width > 0 && result?.height > 0) {
    const scale = Math.min(w / result.width, h / result.height);
    bw = result.width * scale;
    bh = result.height * scale;
  }
  return { x0: cx - bw / 2, y0: cy - bh / 2, x1: cx + bw / 2, y1: cy + bh / 2 };
}

function cornerPoint(key, { x0, y0, x1, y1 }) {
  return {
    'Back-Left': [x0, y0], 'Back-Right': [x1, y0],
    'Front-Right': [x1, y1], 'Front-Left': [x0, y1],
  }[key];
}

function wallLine(wall, { x0, y0, x1, y1 }) {
  return {
    back: [x0, y0, x1, y0], front: [x0, y1, x1, y1],
    left: [x0, y0, x0, y1], right: [x1, y0, x1, y1],
  }[wall];
}

function VenuePlan({ captured, traced, active, onPick, result }) {
  const box = planBox(result);
  const { x0, y0, x1, y1 } = box;
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  const activeWall = active && CORNERS.find((c) => c.key === active)?.wall;

  // A view cone to the wall's two ends, not a sight-line to its midpoint. The
  // instruction is "get this wall's whole run in frame", and a single aimed
  // line reads as "point the camera diagonally at that spot" — which is the
  // very mistake that leaves a wall oblique and unmeasurable.
  const cone = active && !result && (() => {
    const [cx, cy] = cornerPoint(active, box);
    const [ax, ay, bx, by] = wallLine(activeWall, box);
    return `${cx},${cy} ${ax},${ay} ${bx},${by}`;
  })();

  return (
    <svg viewBox="0 0 260 208" className="w-full" role="img"
      aria-label="Plan of the room showing which corner to shoot and which wall to face">
      {/* Blueprint grid, kept faint — texture, not information. */}
      <defs>
        <pattern id="vp-grid" width="13" height="13" patternUnits="userSpaceOnUse">
          <path d="M13 0H0V13" fill="none" stroke="var(--color-venflo-border)" strokeWidth="0.5" />
        </pattern>
      </defs>
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="url(#vp-grid)" opacity="0.7" />

      {/* What the active station has to see: the whole target wall. */}
      {cone && (
        <polygon points={cone} fill="var(--color-venflo-accent)" fillOpacity="0.13"
          stroke="var(--color-venflo-accent)" strokeWidth="0.8"
          strokeDasharray="3 3" strokeOpacity="0.7" />
      )}

      {/* Walls. Hairline until outlined, then solid. */}
      {['back', 'front', 'left', 'right'].map((wall) => {
        const [ax, ay, bx, by] = wallLine(wall, box);
        const isTraced = Object.values(traced || {}).some((t) => t.label === wall);
        const isTarget = wall === activeWall;
        return (
          <line key={wall} x1={ax} y1={ay} x2={bx} y2={by}
            stroke={isTraced ? 'var(--color-venflo-green)'
              : isTarget ? 'var(--color-venflo-accent)' : 'var(--color-venflo-blue)'}
            strokeWidth={isTraced || isTarget ? 3.5 : 1.5}
            strokeLinecap="square" />
        );
      })}

      {/* Wall names, set in mono — they label a surveyed thing. */}
      {[['back', midX, y0 - 9, 'middle'], ['front', midX, y1 + 15, 'middle'],
        ['left', x0 - 8, midY, 'end'], ['right', x1 + 8, midY, 'start']]
        .map(([wall, tx, ty, anchor]) => (
          <text key={wall} x={tx} y={ty} textAnchor={anchor}
            className="font-mono" fontSize="8"
            letterSpacing="0.1em"
            fill={wall === activeWall ? 'var(--color-venflo-accent)' : 'var(--color-venflo-gray-500)'}
            fontWeight={wall === activeWall ? 700 : 400}
            dominantBaseline={anchor === 'middle' ? 'auto' : 'middle'}>
            {wall.toUpperCase()}
          </text>
        ))}

      {/* Measured dimensions replace nothing — they arrive where the room is. */}
      {result && (
        <g className="font-mono" fontSize="11" fontWeight="700"
          fill="var(--color-venflo-blue)" textAnchor="middle">
          <text x={midX} y={midY - 2}>{result.width} m</text>
          <text x={midX} y={midY + 12}>× {result.height} m</text>
        </g>
      )}

      {/* Corner stations, in shooting order. */}
      {CORNERS.map((c) => {
        const [cx, cy] = cornerPoint(c.key, box);
        const shot = captured.includes(c.key);
        const isActive = c.key === active;
        return (
          <g key={c.key} onClick={() => onPick(c.key)}
            className="cursor-pointer" role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(c.key); } }}
            aria-label={`${c.key}, face the ${c.wall} wall${shot ? ', photographed' : ''}`}>
            {isActive && (
              <circle cx={cx} cy={cy} r="12" fill="none"
                stroke="var(--color-venflo-accent)" strokeWidth="1.5" opacity="0.5" />
            )}
            <circle cx={cx} cy={cy} r="8.5"
              fill={shot ? 'var(--color-venflo-blue)' : 'white'}
              stroke={isActive ? 'var(--color-venflo-accent)' : 'var(--color-venflo-blue)'}
              strokeWidth="2" />
            <text x={cx} y={cy + 3.2} textAnchor="middle" className="font-mono"
              fontSize="9" fontWeight="700"
              fill={shot ? 'white' : 'var(--color-venflo-blue)'}>{c.n}</text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * A reference the AI found, drawn over its photo.
 *
 * A detected object arrives as a traced outline; an estimated one arrives as
 * the two ends of the length being judged. Two points is a measurement line,
 * not a shape, so it is drawn as one with its endpoints marked — an endpoint
 * placed a little off is a scale error across the whole venue, so it is the
 * thing the planner most needs to see.
 */
function Overlay({ polygon, width, height }) {
  if (!polygon?.length || !width || !height) return null;
  const unit = Math.max(width, height);
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {polygon.length === 2 ? (
        <>
          <line x1={polygon[0][0]} y1={polygon[0][1]}
            x2={polygon[1][0]} y2={polygon[1][1]}
            stroke="#E0A82E" strokeWidth={unit * 0.008} />
          {polygon.map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r={unit * 0.014} fill="#E0A82E" />
          ))}
        </>
      ) : (
        <polygon points={polygon.map((p) => p.join(',')).join(' ')}
          fill="rgba(224,168,46,0.25)" stroke="#E0A82E" strokeWidth={unit * 0.005} />
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// One tap surface, used by both manual paths. The gesture is the same whether
// the planner is measuring a door or outlining a wall, so it is one component
// with one set of affordances rather than two that drift apart.
// ---------------------------------------------------------------------------

function PhotoCanvas({ src, points, onTap, max, shape, tone = 'accent', onLoad, children }) {
  const stroke = tone === 'green' ? 'var(--color-venflo-green)' : 'var(--color-venflo-accent)';
  const fill = tone === 'green' ? 'rgba(30,142,90,0.18)' : 'rgba(224,168,46,0.18)';

  return (
    <div className="relative rounded-[--radius-md] overflow-hidden border border-venflo-border bg-venflo-gray-100">
      <div className="relative cursor-crosshair" onClick={onTap}>
        <img src={src} alt="" className="block w-full max-h-[26rem] object-contain select-none"
          draggable={false} onLoad={onLoad} />
        <svg className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 1 1" preserveAspectRatio="none">
          {shape === 'polygon' && points.length >= 2 && (
            <polygon points={points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={fill} stroke={stroke} strokeWidth="0.004"
              vectorEffect="non-scaling-stroke" />
          )}
          {shape === 'line' && points.length === 2 && (
            <line x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y}
              stroke={stroke} strokeWidth="0.006" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {points.map((p, i) => (
          <span key={i} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
            className="absolute w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full ring-2 ring-white pointer-events-none"
            data-tone={tone}>
            <span className="block w-full h-full rounded-full"
              style={{ background: stroke }} />
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3 px-3 py-2 bg-white border-t border-venflo-border">
        <span className="font-mono text-[11px] tracking-wider text-venflo-gray-500">
          {points.length}/{max}
        </span>
        {children}
      </div>
    </div>
  );
}

// --- small shared pieces ---------------------------------------------------

function Eyebrow({ children }) {
  return (
    <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-venflo-gray-500">
      {children}
    </p>
  );
}

function Btn({ variant = 'primary', className = '', ...props }) {
  const styles = {
    primary: 'bg-venflo-blue text-white hover:bg-venflo-blue-light',
    accent: 'bg-venflo-accent text-venflo-blue hover:brightness-95',
    ghost: 'border border-venflo-border text-venflo-gray-700 hover:bg-venflo-gray-50 bg-white',
  }[variant];
  return (
    <button
      className={`px-4 py-2 rounded-[--radius-sm] text-[13px] font-semibold
        motion-safe:transition disabled:opacity-40 disabled:cursor-not-allowed
        focus-visible:outline-2 focus-visible:outline-offset-2
        focus-visible:outline-venflo-accent ${styles} ${className}`}
      {...props} />
  );
}

function Notice({ tone = 'amber', title, children }) {
  const tones = {
    amber: 'bg-venflo-accent-light border-venflo-accent/40 text-[#7A5410]',
    red: 'bg-venflo-red-tint border-venflo-red/30 text-venflo-red',
    green: 'bg-venflo-green-tint border-venflo-green/30 text-venflo-green',
  }[tone];
  return (
    <div className={`rounded-[--radius-sm] border px-3.5 py-3 ${tones}`}>
      {title && <p className="text-[13px] font-semibold">{title}</p>}
      {children && <div className="text-[12.5px] leading-relaxed mt-0.5">{children}</div>}
    </div>
  );
}

// ===========================================================================

export default function UploadVenue() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const isFree = currentUser?.User_Tier === 'free';

  const [capture, setCapture] = useState(null);
  const [references, setReferences] = useState([]);
  const [step, setStep] = useState(null);
  const [active, setActive] = useState('Front-Left');

  const [refKey, setRefKey] = useState('door');
  const [refLength, setRefLength] = useState('2.03');
  const [refPoints, setRefPoints] = useState([]);
  const [refNatural, setRefNatural] = useState(null);
  const [detected, setDetected] = useState(null);
  const [picked, setPicked] = useState(-1);

  const [wallPoints, setWallPoints] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const fileInputs = useRef({});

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
    if (capture && step === null) setStep(STAGE_STEP[capture.stage] || 'photos');
  }, [capture, step]);

  const captured = capture?.captured_corners || [];
  const traced = capture?.traced_walls || {};
  const calibrated = !!capture?.calibration;
  const allCaptured = captured.length === CORNERS.length;
  const tracedCount = Object.keys(traced).length;
  const activeShot = capture?.photos?.[active];
  const activeShotSrc = useMediaUrl(activeShot?.url);
  const activeWall = CORNERS.find((c) => c.key === active)?.wall;

  const done = useMemo(() => ({
    photos: allCaptured,
    scale: calibrated,
    walls: tracedCount === CORNERS.length,
    generate: !!result || !!capture?.derived,
  }), [allCaptured, calibrated, tracedCount, result, capture]);

  // --- actions -------------------------------------------------------------

  const upload = async (corner, file) => {
    if (!file) return;
    setBusy(corner); setError(null);
    try {
      const res = await captureApi.uploadPhoto(id, corner, file);
      setCapture(res.capture);
      setActive(corner);
      // Anything measured on the replaced photo no longer points at anything.
      setDetected(null); setPicked(-1); setRefPoints([]); setWallPoints([]);
    } catch (e) {
      setError({ message: e.message });
    } finally { setBusy(''); }
  };

  const tapRef = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    setRefPoints(refPoints.length >= 2 ? [p] : [...refPoints, p]);
    setPicked(-1);
  };

  const tapWall = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    setWallPoints(wallPoints.length >= 4 ? [p] : [...wallPoints, p]);
  };

  // Scale in metres per pixel of the photo the reference was measured on.
  const measured = useMemo(() => {
    if (picked >= 0 && detected?.candidates?.[picked]) {
      const c = detected.candidates[picked];
      return {
        pixels: c.pixels, imageWidth: c.image_width, estimated: !!c.estimated,
        label: `${c.label} — ${c.estimated ? 'estimated in' : 'found in'} ${c.corner}`,
      };
    }
    if (refPoints.length === 2 && refNatural) {
      const dx = (refPoints[1].x - refPoints[0].x) * refNatural.width;
      const dy = (refPoints[1].y - refPoints[0].y) * refNatural.height;
      return { pixels: Math.round(Math.hypot(dx, dy)), imageWidth: refNatural.width };
    }
    return null;
  }, [picked, detected, refPoints, refNatural]);

  // Choosing a candidate prefills the length field with the suggested one, so
  // the planner is confirming or correcting a number rather than typing it
  // from nothing. Clears any manual tap, since the two are alternatives.
  const select = (res, i) => {
    const c = res.candidates[i];
    setPicked(i);
    setRefKey(c.key);
    setRefLength(String(c.suggested_length_m));
    setRefPoints([]);
  };

  // Detection and estimation return the same candidate shape, so one runner
  // and one selection list serve both. Only the provenance differs.
  const askAI = async (mode) => {
    setBusy(mode); setError(null); setDetected(null); setPicked(-1); setRefPoints([]);
    try {
      const res = mode === 'estimate'
        ? await captureApi.estimateReference(id)
        : await captureApi.detectReference(id);
      setDetected(res);
      if (res.candidates?.length) select(res, 0);
    } catch (e) {
      const d = e.data?.detail;
      setError({ message: typeof d === 'object' && d ? d.message : e.message,
                 hint: 'Measure something yourself below — that needs no AI.' });
    } finally { setBusy(''); }
  };

  const detect = () => askAI('detect');
  const estimateScale = () => askAI('estimate');

  const saveCalibration = async () => {
    setBusy('scale'); setError(null);
    try {
      const fallback = references.find((r) => r.key === refKey)?.label || 'Custom reference';
      setCapture(await captureApi.setCalibration(id, {
        length_m: Number(refLength), pixels: measured.pixels,
        image_width: measured.imageWidth, label: measured.label || fallback,
        estimated: !!measured.estimated,
      }));
      setStep('walls');
    } catch (e) { setError({ message: e.message }); }
    finally { setBusy(''); }
  };

  const saveWall = async () => {
    setBusy('wall'); setError(null);
    try {
      await captureApi.traceWall(id, active, wallPoints.map((p) => [p.y * 1000, p.x * 1000]));
      setWallPoints([]);
      await refresh();
      const next = CORNERS.find((c) => c.key !== active && !traced[c.key]);
      if (next) setActive(next.key);
    } catch (e) { setError({ message: e.message }); }
    finally { setBusy(''); }
  };

  const clearWall = async () => {
    setBusy('wall');
    try { await captureApi.traceWall(id, active, null); setWallPoints([]); await refresh(); }
    finally { setBusy(''); }
  };

  const generate = async () => {
    setBusy('generate'); setError(null); setResult(null);
    try {
      const res = await captureApi.generate(id);
      setResult(res); setCapture(res.capture); setStep('generate');
    } catch (e) {
      const d = e.data?.detail;
      setError(typeof d === 'object' && d
        ? { message: d.message, analysis: d.analysis,
            hint: d.trace_required?.length ? 'Outline the walls yourself — that needs no AI.' : null }
        : { message: e.message });
      if (d?.trace_required?.length) setStep('walls');
    } finally { setBusy(''); }
  };

  const applyToProject = async () => {
    setBusy('apply');
    try {
      await captureApi.apply(id);
      await dispatch(fetchProjects());
      navigate(`/planner/projects/${id}/review`, { state: { mode: 'photos' } });
    } catch (e) { setError({ message: e.message }); setBusy(''); }
  };

  const startOver = async () => {
    await captureApi.reset(id);
    setResult(null); setDetected(null); setPicked(-1);
    setRefPoints([]); setWallPoints([]); setStep('photos');
    refresh();
  };

  // --- render --------------------------------------------------------------

  // After the hooks, never before them - an early return above would change the
  // hook order between tiers.
  if (isFree) {
    return (
      <PremiumGate title="AI Venue Capture is a Premium feature">
        Photograph the venue's four corners and VenFlo derives a scaled floor plan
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
          Photograph a room from its four corners and turn it into a floor plan
          measured to scale. Built for simple, single-room rectangular venues.
        </p>
      </header>

      <div className="grid lg:grid-cols-[300px_1fr] gap-6 items-start">

        {/* ---- The plan: instruction, progress, and finally the result ---- */}
        <aside className="lg:sticky lg:top-6 bg-white rounded-[--radius-lg] border border-venflo-border p-4">
          <Eyebrow>Survey plan</Eyebrow>
          <div className="mt-2">
            <VenuePlan captured={captured} traced={traced} active={active}
              onPick={setActive} result={result} />
          </div>

          <div className="mt-1 pt-3 border-t border-venflo-border">
            <p className="text-[13px] text-venflo-gray-900 leading-snug">
              Stand at <strong className="font-mono">{active}</strong> and face the{' '}
              <strong>{activeWall} wall</strong> square-on.
            </p>
            <p className="text-[12px] text-venflo-gray-500 mt-1.5 leading-relaxed">
              A wall shot at an angle looks shorter than it is, and a room measured
              short asks the fire code for fewer exits than it needs.
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-px mt-3 bg-venflo-border rounded-[--radius-sm] overflow-hidden">
            {[['Photos', `${captured.length}/4`], ['Walls', `${tracedCount}/4`]].map(([k, v]) => (
              <div key={k} className="bg-white px-3 py-2">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-venflo-gray-500">{k}</dt>
                <dd className="font-mono text-[15px] font-bold text-venflo-blue">{v}</dd>
              </div>
            ))}
          </dl>
        </aside>

        {/* ---- Working pane ---- */}
        <main>
          {/* Quiet step line. Numbered because the order is real: you cannot
              measure a reference before there is a photo to measure it on. */}
          <nav className="flex flex-wrap items-center gap-x-1 gap-y-2 mb-4" aria-label="Capture steps">
            {STEPS.map((s, i) => (
              <span key={s.id} className="flex items-center">
                <button onClick={() => setStep(s.id)}
                  aria-current={step === s.id ? 'step' : undefined}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[--radius-sm]
                    motion-safe:transition focus-visible:outline-2 focus-visible:outline-offset-2
                    focus-visible:outline-venflo-accent ${
                    step === s.id ? 'bg-venflo-blue text-white'
                      : 'text-venflo-gray-500 hover:bg-venflo-gray-100'}`}>
                  <span className={`font-mono text-[10px] font-bold ${
                    done[s.id] ? 'text-venflo-green' : ''}`}>
                    {done[s.id] ? '✓' : String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="text-[12.5px] font-semibold">{s.label}</span>
                </button>
                {i < STEPS.length - 1 && (
                  <span aria-hidden className="w-4 h-px bg-venflo-border mx-0.5" />
                )}
              </span>
            ))}
          </nav>

          {error && (
            <div className="mb-4">
              <Notice tone="red" title={error.message}>
                {error.hint && <p className="font-semibold">{error.hint}</p>}
                {error.analysis && (
                  <ul className="mt-1 space-y-0.5">
                    {Object.entries(error.analysis.per_corner || {}).map(([corner, r]) => (
                      (r.quality?.warnings || []).length > 0 && (
                        <li key={corner}>
                          <span className="font-mono text-[11px]">{corner}</span>{' '}
                          {r.quality.warnings.join(' ')}
                        </li>
                      )
                    ))}
                  </ul>
                )}
              </Notice>
            </div>
          )}

          <section className="bg-white rounded-[--radius-lg] border border-venflo-border p-5">

            {/* ---------------- 01 Photograph ---------------- */}
            {step === 'photos' && (
              <div>
                <Eyebrow>Step 01</Eyebrow>
                <h2 className="text-[17px] font-bold text-venflo-blue mt-1">
                  Photograph the four corners
                </h2>
                <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
                  Shoot clockwise. At each corner turn to face the wall the plan
                  points at, with its full run and the floor line in frame.
                  Between them the four shots cover every wall.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {CORNERS.map((c) => {
                    const shot = capture?.photos?.[c.key];
                    const warn = shot?.quality?.warnings || [];
                    const advise = shot?.quality?.advisories || [];
                    return (
                      <div key={c.key}>
                        <button onClick={() => { setActive(c.key); fileInputs.current[c.key]?.click(); }}
                          onFocus={() => setActive(c.key)} onMouseEnter={() => setActive(c.key)}
                          disabled={busy === c.key}
                          className={`w-full aspect-square rounded-[--radius-md] overflow-hidden relative
                            border-2 motion-safe:transition focus-visible:outline-2
                            focus-visible:outline-offset-2 focus-visible:outline-venflo-accent ${
                            warn.length ? 'border-venflo-red'
                              : shot ? 'border-venflo-green'
                                : active === c.key ? 'border-venflo-accent border-dashed'
                                  : 'border-venflo-border border-dashed hover:border-venflo-blue'}`}>
                          {shot ? (
                            <CaptureImg url={shot.url}
                              className="w-full h-full object-cover" />
                          ) : (
                            <span className="absolute inset-0 grid place-content-center
                              font-mono text-[22px] text-venflo-gray-300">{c.n}</span>
                          )}
                          {busy === c.key && (
                            <span className="absolute inset-0 bg-white/80 grid place-content-center
                              font-mono text-[10px] tracking-wider">CHECKING</span>
                          )}
                        </button>
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                          ref={(el) => { fileInputs.current[c.key] = el; }}
                          onChange={(e) => { upload(c.key, e.target.files?.[0]); e.target.value = ''; }} />
                        <p className="font-mono text-[10.5px] tracking-wide text-venflo-gray-700 mt-1.5">
                          {c.key.toUpperCase()}
                        </p>
                        <p className="text-[11px] text-venflo-gray-500">face the {c.wall} wall</p>
                        {warn.length > 0 && (
                          <p className="text-[11px] text-venflo-red mt-0.5 leading-snug">{warn[0]}</p>
                        )}
                        {!warn.length && advise.length > 0 && (
                          <p className="text-[11px] text-[#7A5410] mt-0.5 leading-snug">{advise[0]}</p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-3 mt-5">
                  <Btn onClick={() => setStep('scale')} disabled={!captured.length}>
                    Next — set the scale
                  </Btn>
                  <Link to={`/planner/projects/${id}/editor`}
                    className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue ml-auto">
                    Skip and type the dimensions instead
                  </Link>
                </div>
              </div>
            )}

            {/* ---------------- 02 Scale ---------------- */}
            {step === 'scale' && (
              <div>
                <Eyebrow>Step 02</Eyebrow>
                <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Set the scale</h2>
                <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
                  Photos give shape but not size. Measure something in the room
                  whose real length you know, and every wall can be measured
                  against it.
                </p>

                {calibrated && !measured && (
                  <div className="mb-4">
                    <Notice tone={capture.calibration.estimated ? 'amber' : 'green'}
                      title={capture.calibration.estimated
                        ? 'Scale set from an estimate' : 'Scale set'}>
                      <span className="font-mono text-[12px]">
                        {capture.calibration.length_m} m over {capture.calibration.pixels} px
                        {' = '}{capture.calibration.scale?.metres_per_pixel} m/px
                      </span>
                      <span className="block">{capture.calibration.label}</span>
                      {capture.calibration.estimated && (
                        <span className="block mt-1">
                          The room will be capped below high confidence while the
                          scale rests on an estimated length.
                        </span>
                      )}
                    </Notice>
                  </div>
                )}

                {/* Both AI routes sit above the manual path rather than behind
                    a toggle — either can come back empty, the tap never does. */}
                <div className="flex items-start gap-3 flex-wrap mb-4">
                  <div>
                    <Btn variant="accent" onClick={detect}
                      disabled={!captured.length || busy === 'detect'}>
                      {busy === 'detect' ? 'Scanning photos…' : 'Find a known object'}
                    </Btn>
                    <p className="text-[11.5px] text-venflo-gray-500 mt-1 max-w-[15rem]">
                      A door or banquet table, whose size is standard.
                    </p>
                  </div>
                  <div>
                    <Btn variant="ghost" onClick={estimateScale}
                      disabled={!captured.length || busy === 'estimate'}>
                      {busy === 'estimate' ? 'Estimating…' : 'Estimate the scale'}
                    </Btn>
                    <p className="text-[11.5px] text-venflo-gray-500 mt-1 max-w-[16rem]">
                      For rooms with nothing standard in shot. The AI judges one
                      length and tells you what it judged it against.
                    </p>
                  </div>
                </div>

                {detected?.candidates?.length > 0 && (
                  <div className="grid sm:grid-cols-3 gap-3 mb-4">
                    {detected.candidates.map((c, i) => (
                      <button key={i} onClick={() => select(detected, i)}
                        className={`text-left rounded-[--radius-md] border-2 overflow-hidden bg-white
                          motion-safe:transition ${picked === i
                            ? 'border-venflo-accent' : 'border-venflo-border hover:border-venflo-gray-300'}`}>
                        {capture?.photos?.[c.corner] && (
                          <div className="relative">
                            <CaptureImg url={capture.photos[c.corner].url}
                              className="block w-full h-28 object-cover" />
                            {/* The outline is the thing to check: an endpoint a
                                little off is a scale error across the venue. */}
                            <Overlay polygon={c.polygon} width={c.image_width}
                              height={c.image_height} />
                          </div>
                        )}
                        <div className="p-2.5">
                          <div className="flex items-start justify-between gap-1.5">
                            <p className="text-[12.5px] font-semibold text-venflo-gray-900">
                              {c.label}
                            </p>
                            {c.estimated && (
                              <span className="font-mono text-[9px] tracking-wider
                                text-[#7A5410] bg-venflo-accent-light px-1.5 py-0.5
                                rounded shrink-0">EST</span>
                            )}
                          </div>
                          <p className="font-mono text-[10.5px] text-venflo-gray-500 mt-0.5">
                            {c.corner.toUpperCase()} · {c.suggested_length_m} M OVER{' '}
                            {Math.round(c.pixels)} PX
                          </p>
                          {c.basis && (
                            <p className="text-[11px] text-venflo-gray-500 mt-1 leading-snug">
                              {c.basis}
                            </p>
                          )}
                          {c.oblique && (
                            <p className="text-[11px] text-[#7A5410] mt-1">
                              Seen at an angle — it will measure short.
                            </p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {picked >= 0 && detected?.candidates?.[picked]?.estimated && (
                  <div className="mb-4">
                    <Notice title="This length is an estimate, not a measurement">
                      Every dimension derived from it inherits that error, and the
                      capture is capped below high confidence because of it. If you
                      can measure anything in the room — a doorway, a court line, a
                      tape run along one wall — do that instead.
                      {detected.candidates[picked].reasoning && (
                        <p className="mt-1 italic">{detected.candidates[picked].reasoning}</p>
                      )}
                    </Notice>
                  </div>
                )}

                {detected && !detected.candidates?.length && (
                  <div className="mb-4">
                    <Notice title={detected.estimated
                      ? 'Nothing in these photos could support an estimate'
                      : 'Nothing with a standard size was clearly visible'}>
                      Measure something yourself below, or reshoot a corner with a
                      door or other known object fully in frame.
                    </Notice>
                  </div>
                )}

                <div className="border-t border-venflo-border pt-4">
                  <Eyebrow>Or measure it yourself</Eyebrow>
                  <p className="text-[12.5px] text-venflo-gray-500 mt-1 mb-3">
                    Pick the photo on the plan, then click the two ends of the object.
                  </p>

                  {activeShot ? (
                    <PhotoCanvas src={activeShotSrc} points={refPoints}
                      onTap={tapRef} max={2} shape="line"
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
                </div>

                <div className="flex items-end gap-4 flex-wrap mt-4 pt-4 border-t border-venflo-border">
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
                  <Btn onClick={saveCalibration}
                    disabled={busy === 'scale' || !refLength || !measured}>
                    {busy === 'scale' ? 'Saving…' : calibrated ? 'Update scale' : 'Save scale'}
                  </Btn>
                  {measured && (
                    <p className="font-mono text-[11.5px] text-venflo-gray-500 pb-2.5">
                      {measured.pixels} PX ·{' '}
                      {refLength && `${(Number(refLength) / measured.pixels).toFixed(5)} M/PX`}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ---------------- 03 Outline ---------------- */}
            {step === 'walls' && (
              <div>
                <Eyebrow>Step 03</Eyebrow>
                <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Outline the walls</h2>
                <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
                  Outline all four and Generate never calls the AI at all. Leave
                  them and it outlines whatever you skip. A wall you draw is
                  measured by exactly the same arithmetic as one the AI draws.
                </p>

                <div className="flex items-center gap-2 flex-wrap mb-3">
                  {CORNERS.map((c) => (
                    <button key={c.key} onClick={() => { setActive(c.key); setWallPoints([]); }}
                      disabled={!capture?.photos?.[c.key]}
                      className={`px-2.5 py-1 rounded-full font-mono text-[10.5px] tracking-wide
                        border motion-safe:transition disabled:opacity-30 ${
                        active === c.key ? 'bg-venflo-blue text-white border-venflo-blue'
                          : traced[c.key] ? 'border-venflo-green text-venflo-green'
                            : 'border-venflo-border text-venflo-gray-500 hover:bg-venflo-gray-50'}`}>
                      {traced[c.key] ? '✓ ' : ''}{c.wall.toUpperCase()}
                    </button>
                  ))}
                </div>

                {activeShot ? (
                  <>
                    <p className="text-[12.5px] text-venflo-gray-600 mb-2">
                      Click the four corners of the <strong>{activeWall} wall</strong> —
                      where it meets the ceiling on each side, then the floor.
                    </p>
                    <PhotoCanvas
                      src={activeShotSrc}
                      points={wallPoints.length ? wallPoints
                        : (traced[active]?.polygon || []).map(([y, x]) => ({ x: x / 1000, y: y / 1000 }))}
                      onTap={tapWall} max={4} shape="polygon"
                      tone={wallPoints.length ? 'accent' : traced[active] ? 'green' : 'accent'}>
                      <span className="text-[12px] text-venflo-gray-500">
                        {wallPoints.length === 0 && traced[active] && 'Saved. Click to redraw.'}
                        {wallPoints.length === 0 && !traced[active] && 'Click the wall’s corners.'}
                        {wallPoints.length > 0 && wallPoints.length < 4 && 'Keep going.'}
                        {wallPoints.length === 4 && 'Ready to save.'}
                      </span>
                      <span className="ml-auto flex items-center gap-3">
                        {wallPoints.length > 0 && (
                          <button onClick={() => setWallPoints([])}
                            className="text-[12px] text-venflo-gray-500 hover:text-venflo-blue">Reset</button>
                        )}
                        {traced[active] && !wallPoints.length && (
                          <button onClick={clearWall}
                            className="text-[12px] text-venflo-red hover:underline">Remove</button>
                        )}
                      </span>
                    </PhotoCanvas>
                    <div className="flex items-center gap-3 mt-3">
                      <Btn onClick={saveWall} disabled={wallPoints.length !== 4 || busy === 'wall'}>
                        {busy === 'wall' ? 'Saving…' : `Save ${activeWall} wall`}
                      </Btn>
                      <Btn variant="ghost" onClick={() => setStep('generate')}>
                        Go to Generate
                      </Btn>
                    </div>
                  </>
                ) : (
                  <Notice title="No photo for this corner yet">
                    Go back to step 01 and shoot it.
                  </Notice>
                )}
              </div>
            )}

            {/* ---------------- 04 Generate ---------------- */}
            {step === 'generate' && (
              <div>
                <Eyebrow>Step 04</Eyebrow>
                <h2 className="text-[17px] font-bold text-venflo-blue mt-1">
                  Generate the floor plan
                </h2>
                <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
                  Each wall’s pixel span is converted at your scale, then the two
                  readings of each dimension are checked against each other.
                </p>

                <div className="flex items-center gap-3 flex-wrap">
                  <Btn variant="accent" onClick={generate}
                    disabled={!allCaptured || !calibrated || busy === 'generate'}>
                    {busy === 'generate' ? 'Measuring…' : result ? 'Measure again' : 'Generate floor plan'}
                  </Btn>
                  <Btn variant="ghost" onClick={startOver}>Start over</Btn>
                </div>
                {(!allCaptured || !calibrated) && (
                  <p className="text-[12px] text-venflo-gray-500 mt-2">
                    Needs {!allCaptured && 'all four photos'}
                    {!allCaptured && !calibrated && ' and '}
                    {!calibrated && 'a saved scale'}.
                  </p>
                )}

                {result && (
                  <div className="mt-5 space-y-3">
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
                      <p className="px-4 py-2.5 text-[12.5px] text-venflo-gray-500 bg-white">
                        {result.reasoning}
                      </p>
                    </div>

                    {!result.rectangular && (
                      <Notice title="This room is not a simple rectangle">
                        Venue capture is scoped to rectangular single-room venues.
                        Use a venue template or type the dimensions in the editor.
                      </Notice>
                    )}

                    {result.warnings?.length > 0 && (
                      <Notice title={`${result.warnings.length} thing${
                        result.warnings.length > 1 ? 's' : ''} to check`}>
                        <ul className="space-y-1 mt-1">
                          {result.warnings.map((w, i) => <li key={i}>· {w}</li>)}
                        </ul>
                      </Notice>
                    )}

                    {result.measurements?.length > 0 && (
                      <details className="rounded-[--radius-md] border border-venflo-border bg-white">
                        <summary className="px-4 py-2.5 text-[12.5px] font-semibold
                          text-venflo-gray-700 cursor-pointer">
                          Where these numbers came from
                        </summary>
                        <table className="w-full text-[12px] px-4 pb-3">
                          <thead>
                            <tr className="text-left border-y border-venflo-border">
                              {['Wall', 'From', 'Span', 'Reads'].map((h, i) => (
                                <th key={h} className={`px-4 py-1.5 font-mono text-[10px]
                                  uppercase tracking-[0.12em] text-venflo-gray-500
                                  ${i === 3 ? 'text-right' : ''}`}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {result.measurements.map((m, i) => (
                              <tr key={i} className="border-b border-venflo-gray-100 last:border-0">
                                <td className="px-4 py-1.5 capitalize">
                                  {m.label}
                                  {m.orientation !== 'facing' && (
                                    <span className="ml-1.5 font-mono text-[9.5px]
                                      text-[#7A5410] tracking-wider">
                                      {/* Different faults need different fixes:
                                          step back vs. square up. */}
                                      {m.clipped?.length ? 'CUT OFF' : 'OBLIQUE'}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">
                                  {m.corner}
                                </td>
                                <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">
                                  {m.span_px} px
                                </td>
                                <td className={`px-4 py-1.5 font-mono text-right font-bold ${
                                  m.orientation === 'facing'
                                    ? 'text-venflo-gray-900' : 'text-venflo-gray-300 line-through'}`}>
                                  {m.metres} m
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="px-4 pb-3 text-[11.5px] text-venflo-gray-500">
                          Struck-through readings never set a dimension. A wall shot
                          at an angle reads short, and one cut off by the edge of the
                          frame was never fully in shot — either way the number is a
                          floor, not a measurement.
                        </p>
                      </details>
                    )}

                    <div className="flex justify-end">
                      <Btn onClick={applyToProject} disabled={busy === 'apply'}
                        className="!bg-venflo-green hover:!brightness-110">
                        {busy === 'apply' ? 'Applying…' : 'Use these dimensions'}
                      </Btn>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
