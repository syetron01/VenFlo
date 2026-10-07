import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Stage, Layer, Group, Rect, Line, Circle, Path, Text as KText } from 'react-konva';
import { shareApi } from '../../api/endpoints';
import { formatDateTime } from '../../utils/datetime';
import { clampScale, clampView, fitScale, panBy, planViewportHeight, zoomAround } from './planView';
import './ResponderBrief.css';

/**
 * Share Layout — public, unauthenticated.
 *
 * Opened from a shared link or QR code by anyone reviewing the plan: a client,
 * a venue operator, a BFP inspector. No account, often a phone on a site walk.
 * Design consequences:
 *
 *   - four things only: the event, the plan, the occupant figure against the
 *     code maximum, and the compliance percentage. Everything else the
 *     planner knows stays in the planner's screens.
 *   - every exit door carries a letter, drawn on the plan, so "B is below
 *     code width" can be found on the drawing.
 *   - the stripe and the readings state the room's condition at a glance;
 *     violation detail lives on the plan, behind the pins.
 *   - nothing is shown that the system did not actually compute.
 *
 * See ResponderBrief.css for the contrast floor this page holds to.
 */

const DANGER = '#FF5A5A';
const SAFE = '#3DD68C';
const WARN = '#FFB020';
const WINDOW = '#5C6E8C';

export default function ResponderBrief() {
  const { token } = useParams();

  const [phase, setPhase] = useState('loading');   // loading | passcode | ready | error
  const [passcode, setPasscode] = useState('');
  const [brief, setBrief] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const meta = await shareApi.meta(token);
        if (cancelled) return;
        if (meta.requires_passcode) {
          setPhase('passcode');
        } else {
          const data = await shareApi.brief(token, null);
          if (cancelled) return;
          setBrief(data);
          setPhase('ready');
        }
      } catch (err) {
        if (cancelled) return;
        setError(err.message || 'This link is not valid.');
        setPhase('error');
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  const unlock = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const data = await shareApi.brief(token, passcode);
      setBrief(data);
      setPhase('ready');
    } catch (err) {
      setError(err.message || 'Incorrect passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  if (phase === 'loading') return <Shell><LoadingBrief /></Shell>;

  if (phase === 'error') {
    return (
      <Shell>
        <div className="rb-gate">
          <MarkBlocked className="rb-gate-mark" />
          <h1>This link is not live</h1>
          <p>{error}</p>
          <p className="rb-hint" style={{ textAlign: 'left', marginTop: 16 }}>
            The venue may have replaced the code with a newer one. Ask the event organiser or venue
            staff for the current poster.
          </p>
        </div>
      </Shell>
    );
  }

  if (phase === 'passcode') {
    return (
      <Shell>
        <form onSubmit={unlock} className="rb-gate">
          <MarkLock className="rb-gate-mark" />
          <h1>Enter the venue passcode</h1>
          <p>This shared layout is protected. The event organiser or venue staff can give you the code.</p>

          <label className="rb-label" htmlFor="rb-passcode">Passcode</label>
          <input
            id="rb-passcode"
            className="rb-code"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={10}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'rb-passcode-error' : undefined}
          />
          {error && <p className="rb-gate-error" id="rb-passcode-error" role="alert">{error}</p>}

          <button type="submit" className="rb-btn" disabled={submitting || passcode.length < 4}>
            {submitting ? 'Checking…' : 'Open the layout'}
          </button>
          {passcode.length < 4 && <p className="rb-hint">The code is at least 4 characters.</p>}
        </form>
      </Shell>
    );
  }

  return <BriefBody brief={brief} />;
}

/* ------------------------------------------------------------------ shell */

function Shell({ children, tone }) {
  return (
    <div className="rb">
      <div className="rb-bar">
        <span className="rb-bar-title">Share Layout</span>
        <span className="rb-bar-cite">VenFlo · RA 9514</span>
      </div>
      {/* The placard's edge: one stripe, in the safety state's colour. It is the
          first thing readable from across a doorway. */}
      {tone && <div className={`rb-signal rb-signal--${tone}`} aria-hidden="true" />}
      <div className="rb-page">{children}</div>
    </div>
  );
}

function LoadingBrief() {
  return (
    <div className="rb-loading" aria-busy="true" aria-label="Loading the shared layout">
      <div className="rb-skel" style={{ height: 84, marginBottom: 18 }} />
      <div className="rb-skel" style={{ height: 62, marginBottom: 18 }} />
      <div className="rb-skel" style={{ height: 118, marginBottom: 14 }} />
      <div className="rb-skel" style={{ height: 260 }} />
    </div>
  );
}

/* ------------------------------------------------------------------- body */

function BriefBody({ brief }) {
  const { venue, occupancy, exits, compliance, layout } = brief;

  const name = venue.venue_name || venue.project_name;
  useEffect(() => {
    document.title = `${name} — Share Layout`;
  }, [name]);

  /* Exits are lettered clockwise from the top wall, the way you would walk
     the room, so the key on the drawing has an order a person can follow. */
  const keyed = keyExits(exits);
  const undersized = keyed.filter((e) => !e.meets_min_width);
  const criticals = (compliance.violations || []).filter((v) => v.Vltn_Severity === 'critical');

  /* Hazards are not listed anywhere: they exist so the signal stripe and the
     readings can state the room's condition at a glance. The detail lives on
     the plan, behind the violation pins. */
  const hazards = [];
  if (exits.length === 0) hazards.push('No exit doors are recorded for this venue.');
  if (occupancy.over_capacity) {
    hazards.push(`Expected occupancy of ${occupancy.expected} is over the code maximum of ${occupancy.code_maximum} for this floor area.`);
  }
  for (const e of undersized) {
    hazards.push(`Exit ${e.key} (${e.wall} wall) is ${e.width_m} m wide — below the code minimum.`);
  }
  for (const v of criticals) hazards.push(v.Vltn_Description);

  const neverChecked = !compliance.last_checked_at;

  /* Nothing wrong and a check on record → clear; problems on file → alarm;
     never checked → unknown. The tone drives the signal stripe under the bar. */
  const tone = hazards.length ? 'alarm' : neverChecked ? 'unknown' : 'clear';
  const compliancePct = compliance.safety_score != null
    ? Math.round(compliance.safety_score)
    : null;

  /* Event details: the event name earns a place only when it differs from
     the venue; the date lives in its own reading card, dimensions and area
     are what a reviewer checks the plan against. */
  const eventMeta = [
    venue.project_name && venue.project_name !== name ? venue.project_name : null,
    `${venue.width_m} × ${venue.height_m} m`,
    `${venue.floor_area_sqm} m²`,
  ].filter(Boolean).join(' · ');

  return (
    <Shell tone={tone}>
      <div className="rb-venue">
        <h1>{name}</h1>
        <p className="rb-venue-meta">{eventMeta}</p>
      </div>

      <dl className="rb-figures">
        <Figure
          label="Occupants"
          value={occupancy.expected ?? '—'}
          sub={occupancy.code_maximum ? `code max ${occupancy.code_maximum}` : 'no maximum on file'}
          tone={occupancy.over_capacity ? 'alarm' : 'normal'}
          bar={occupancy.code_maximum ? (
            <MeasureBar
              value={occupancy.expected || 0}
              threshold={occupancy.code_maximum}
              alarm={occupancy.over_capacity}
            />
          ) : null}
        />
        <Figure
          label="Compliance"
          value={compliancePct != null ? `${compliancePct}%` : '—'}
          sub={neverChecked ? 'not yet checked' : 'RA 9514 checks'}
          tone={neverChecked ? 'warn' : 'normal'}
          bar={<MeasureBar value={compliancePct ?? 0} max={100} />}
        />
        <Figure
          variant="date"
          label="Event date"
          value={venue.event_date ? shortDate(venue.event_date) : '—'}
          sub={<LiveClock />}
          bar={<EventStatus date={venue.event_date} />}
        />
      </dl>

      <section className="rb-card rb-plan-card">
        <span className="rb-label">Floor plan</span>
        <PlanCanvas
          venue={venue}
          exits={keyed}
          layout={layout}
          violations={criticals}
        />
      </section>

      <footer className="rb-foot">
        <p>View-only · Generated {formatDateTime(brief.generated_at)}</p>
      </footer>
    </Shell>
  );
}

/* ------------------------------------------------------------- floor plan */

const PAD = 22;
const FOOT = 22;

/* The Violation check's teardrop marker, authored in a 24 viewBox with its tip
   at (12,22). Drawn in screen space so it stays 26px through every zoom, the
   same size it is on the planner's screen. */
const PIN_SCALE = 26 / 24;
const PIN_PATH = 'M12 2C8 2 5 5.2 5 9.2 5 14.5 12 22 12 22s7-7.5 7-12.8C19 5.2 16 2 12 2z';
const PIN_X_PATH = 'M9.3 9.3l5.4 5.4M14.7 9.3l-5.4 5.4';

function PlanCanvas({ venue, exits, layout, violations }) {
  const wrapRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const [box, setBox] = useState({ width: 320, height: 300 });
  const [fit, setFit] = useState(1);
  const [view, setView] = useState(null);
  const [selectedPinId, setSelectedPinId] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const pinPointerRef = useRef(false);
  const popoverRef = useRef(null);
  const rotateTimersRef = useRef([]);
  const tapRef = useRef(null);

  const W = venue.width_m || 20;
  const H = venue.height_m || 15;

  const measure = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const width = el.offsetWidth || 320;
    // In fullscreen the canvas nearly fills the screen; otherwise it follows
    // the column, capped by the viewport so a wide desktop column cannot
    // produce a plan taller than the screen.
    const fullscreen = document.fullscreenElement != null;
    setBox({
      width,
      height: fullscreen
        ? Math.max(200, window.innerHeight - 170)
        : planViewportHeight(width, window.innerHeight),
    });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  useEffect(() => {
    const onChange = () => {
      const active = document.fullscreenElement != null;
      setIsFullscreen(active);
      setControlsHidden(false);
      setLegendOpen(false);
      if (!active) {
        try { window.screen?.orientation?.unlock?.(); } catch { /* noop */ }
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => () => {
    rotateTimersRef.current.forEach((id) => clearTimeout(id));
  }, []);

  /* Fullscreen the whole plan wrap — canvas, controls and legend come along —
     and, where the platform allows it, lock the phone to landscape. The cover
     is the mobile app's rotate hand-off: the phone icon turns a quarter over
     700ms, the orientation locks at that mark, and the cover fades at 1080ms. */
  const toggleFullscreen = useCallback(() => {
    const el = wrapRef.current?.parentElement;
    if (!el) return;

    if (document.fullscreenElement) {
      document.exitFullscreen?.();
      return;
    }

    try {
      const request = el.requestFullscreen || el.webkitRequestFullscreen;
      if (request) Promise.resolve(request.call(el)).catch(() => {});
    } catch { /* fullscreen is unavailable on this platform */ }

    const lock = () => {
      const orientation = window.screen?.orientation;
      if (!orientation?.lock) return;
      try {
        const result = orientation.lock('landscape');
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch { /* orientation lock is unavailable */ }
    };

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      lock();
      return;
    }

    setRotating(true);
    rotateTimersRef.current = [
      window.setTimeout(lock, 700),
      window.setTimeout(() => setRotating(false), 1340),
    ];
  }, []);

  const settle = useCallback(
    (next) => clampView(next, { width: W, height: H }, box),
    [W, H, box],
  );

  const resetView = useCallback(() => {
    const f = fitScale(
      { width: W, height: H },
      { width: box.width, height: box.height - FOOT },
      PAD,
    );
    setFit(f);
    setView({
      x: (box.width - W * f) / 2,
      y: (box.height - FOOT - H * f) / 2,
      scale: f,
    });
  }, [W, H, box]);

  useEffect(() => { resetView(); }, [resetView]);

  const zoomAt = useCallback((factor, point) => {
    setView((v) => {
      if (!v) return v;
      const target = clampScale(v.scale * factor, fit);
      return settle(zoomAround(v, target / v.scale, point));
    });
  }, [fit, settle]);

  /* Wheel needs a non-passive native listener: React's synthetic onWheel is
     passive, so preventDefault there would not stop the page from scrolling. */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(Math.pow(1.0015, -e.deltaY), { x: e.clientX - rect.left, y: e.clientY - rect.top });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  /* Close the pin popover on any press outside it. A press on a pin itself
     must survive: Konva's mouse/touch listeners sit on the canvas container
     and fire before these document-level ones, so they raise a flag this
     handler consumes instead of treating the press as an outside click. */
  useEffect(() => {
    if (selectedPinId == null) return undefined;
    const onDown = (e) => {
      const fromPin = pinPointerRef.current;
      pinPointerRef.current = false;
      if (fromPin) return;
      if (popoverRef.current?.contains(e.target)) return;
      setSelectedPinId(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [selectedPinId]);

  const onPointerDown = (e) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, captured: false });
    // A single pointer may still turn out to be a tap; a second cancels that.
    tapRef.current = pointersRef.current.size === 1
      ? { x: e.clientX, y: e.clientY, t: Date.now(), moved: false }
      : null;
  };

  const onPointerMove = (e) => {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const next = { x: e.clientX, y: e.clientY };

    if (pointers.size === 1) {
      if (tapRef.current
          && Math.abs(next.x - tapRef.current.x) + Math.abs(next.y - tapRef.current.y) > 6) {
        tapRef.current.moved = true;
      }
      /* Capture only once the pointer is actually dragging. Capturing on
         pointerdown retargets pointerup to this wrapper, so Konva never sees
         the up half of the pair and a violation pin can never be clicked. */
      const dragging = prev.captured
        || Math.abs(next.x - prev.x) + Math.abs(next.y - prev.y) > 2;
      if (dragging && !prev.captured) e.currentTarget.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { ...next, captured: dragging });
      setView((v) => (v ? settle(panBy(v, next.x - prev.x, next.y - prev.y)) : v));
      return;
    }

    tapRef.current = null;
    if (!prev.captured) e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { ...next, captured: true });
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const last = pinchRef.current;
    pinchRef.current = { dist, mid };
    if (!last) return;

    const rect = wrapRef.current.getBoundingClientRect();
    zoomAt(last.dist > 0 ? dist / last.dist : 1, { x: mid.x - rect.left, y: mid.y - rect.top });
    setView((v) => (v ? settle(panBy(v, mid.x - last.mid.x, mid.y - last.mid.y)) : v));
  };

  const onPointerEnd = (e) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;

    /* In fullscreen, a clean tap on the plan toggles the chrome. The pin flag
       keeps a tap on a violation pin from doing both. */
    const tap = tapRef.current;
    if (tap && !tap.moved && Date.now() - tap.t < 500
        && pointersRef.current.size === 0 && !pinPointerRef.current && isFullscreen) {
      setControlsHidden((hidden) => {
        if (!hidden) setLegendOpen(false);
        return !hidden;
      });
    }
    if (pointersRef.current.size === 0) tapRef.current = null;
  };

  const windows = (layout.windows || []).map((w) => ({ ...w, ...wallCenter(w, W, H) }));
  // Scale-ruler segment: the longest round number that still fits comfortably
  // at the current zoom.
  const rulerM = !view ? 1 : view.scale >= 26 ? 5 : view.scale >= 11 ? 2 : 1;
  const px = (m) => (view ? m * view.scale + view.x : 0);
  const py = (m) => (view ? m * view.scale + view.y : 0);

  const selectedViolation = selectedPinId == null
    ? null
    : violations.find((v) => v.Vltn_ID === selectedPinId) || null;
  const pinPoint = selectedViolation && selectedViolation.Vltn_X != null && selectedViolation.Vltn_Y != null
    ? { x: px(selectedViolation.Vltn_X), y: py(selectedViolation.Vltn_Y) }
    : null;

  /* One legend body, rendered inline outside fullscreen and inside the "i"
     overlay panel in fullscreen. */
  const legendBody = (
    <div className="rb-legend">
      <span><i style={{ background: SAFE }} />Exit door</span>
      <span><i style={{ background: DANGER }} />Below code width</span>
      <span><i className="rb-legend-tick" />Code minimum</span>
      <span><i style={{ background: WINDOW }} />Window</span>
      {violations.length > 0 && (
        <span><i className="dot" style={{ background: DANGER }} />Violation</span>
      )}
    </div>
  );

  return (
    <div className="rb-plan-wrap">
      <div
        ref={wrapRef}
        className="rb-plan"
        style={{ height: box.height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {view && (
          <Stage width={box.width} height={box.height}>
            <Layer listening={false}>
              <Rect x={px(0)} y={py(0)} width={W * view.scale} height={H * view.scale}
                    fill="#1A2029" stroke="#465471" strokeWidth={2} />

              {/* Furniture — muted, for orientation. Labelled where it fits,
                  because "the stage is blocking the north exit" only helps if
                  you can tell which block is the stage. */}
              {(layout.placements || []).map((p) => {
                const w = (p.w || 1) * view.scale;
                const h = (p.h || 1) * view.scale;
                return (
                  <Group key={p.id} x={px(p.x)} y={py(p.y)}>
                    {/* Turned about its centre, as the planner drew it — a
                        viewer reading the plan needs the same shape. */}
                    <Group x={w / 2} y={h / 2} offsetX={w / 2} offsetY={h / 2}
                           rotation={p.rotation || 0}>
                      <Rect width={w} height={h}
                            fill="#28303E" stroke="#39445A" strokeWidth={1} cornerRadius={2} />
                    </Group>
                  </Group>
                );
              })}
              {(layout.placements || []).map((p) => {
                const w = (p.w || 1) * view.scale;
                const h = (p.h || 1) * view.scale;
                if (w < 56 || h < 18 || !p.label) return null;
                return (
                  <Group key={`l${p.id}`} x={px(p.x)} y={py(p.y)}>
                    <Group x={w / 2} y={h / 2} offsetX={w / 2} offsetY={h / 2}
                           rotation={p.rotation || 0}>
                      <KText x={0} y={h / 2 - 6}
                             width={w} align="center" text={String(p.label).toUpperCase()}
                             fontSize={9.5} fontFamily="IBM Plex Mono, monospace"
                             fill="#94A0B5" listening={false} />
                    </Group>
                  </Group>
                );
              })}

              {/* Structural columns from the venue geometry. */}
              {(layout.columns || []).map((c) => (
                <Rect key={c.id} x={px(c.x)} y={py(c.y)}
                      width={(c.width || 0.4) * view.scale} height={(c.height || 0.4) * view.scale}
                      fill="#1F2633" stroke="#465471" strokeWidth={1.5} />
              ))}

              {/* Windows — secondary openings, drawn thin so they never read as
                  a way out. */}
              {windows.map((w) => {
                const half = ((w.width || 1) * view.scale) / 2;
                const horizontal = w.wall === 'top' || w.wall === 'bottom';
                const cx = px(w.x);
                const cy = py(w.y);
                return (
                  <Line key={w.id}
                        points={horizontal ? [cx - half, cy, cx + half, cy] : [cx, cy - half, cx, cy + half]}
                        stroke={WINDOW} strokeWidth={3} />
                );
              })}

              {/* Exit doors. Undersized ones are dashed as well as red, so the
                  difference survives a colour-blind reader and a bad screen. */}
              {exits.map((e) => {
                const half = ((e.width_m || 1) * view.scale) / 2;
                const horizontal = e.wall === 'top' || e.wall === 'bottom';
                const cx = px(e.x);
                const cy = py(e.y);
                return (
                  <Line key={e.id}
                        points={horizontal ? [cx - half, cy, cx + half, cy] : [cx, cy - half, cx, cy + half]}
                        stroke={e.meets_min_width ? SAFE : DANGER}
                        strokeWidth={8} lineCap="round"
                        dash={e.meets_min_width ? undefined : [7, 5]} />
                );
              })}

              {/* The key: the same letter as the list below. */}
              {exits.map((e) => {
                const [bx, by] = inward(e.wall, px(e.x), py(e.y), 19);
                return (
                  <Circle key={`k${e.id}`} x={bx} y={by} radius={11}
                          fill={e.meets_min_width ? SAFE : DANGER} />
                );
              })}
              {exits.map((e) => {
                const [bx, by] = inward(e.wall, px(e.x), py(e.y), 19);
                return (
                  <KText key={`kt${e.id}`} x={bx - 11} y={by - 5.5} width={22} align="center"
                         text={e.key} fontSize={12} fontStyle="bold"
                         fontFamily="IBM Plex Mono, monospace"
                         fill={e.meets_min_width ? '#04200F' : '#2A0505'} />
                );
              })}

              {/* Scale ruler and note are viewport-fixed, so they measure the
                  room at the current zoom instead of hiding under the plan. */}
              <Line
                points={[PAD, box.height - 42, PAD + rulerM * view.scale, box.height - 42]}
                stroke="#8A93A3" strokeWidth={1.5}
              />
              <Line
                points={[PAD, box.height - 46, PAD, box.height - 38]}
                stroke="#8A93A3" strokeWidth={1.5}
              />
              <Line
                points={[PAD + rulerM * view.scale, box.height - 46, PAD + rulerM * view.scale, box.height - 38]}
                stroke="#8A93A3" strokeWidth={1.5}
              />
              <KText x={PAD + rulerM * view.scale + 7} y={box.height - 46}
                     text={`${rulerM} m`}
                     fontSize={10.5} fontFamily="IBM Plex Mono, monospace" fill="#8A93A3" />
              <KText x={PAD} y={box.height - 17} width={box.width - PAD * 2} align="right"
                     text={`${W} m across · ${H} m deep · ${Math.round((view.scale / fit) * 100)}%`}
                     fontSize={10.5} fontFamily="IBM Plex Mono, monospace" fill="#8A93A3" />
            </Layer>

            {/* Violation pins live on their own listening layer above the
                inert drawing: the Violation check's teardrop marker, tip on
                the coordinate, tap opens the detail popover below. */}
            <Layer>
              {violations.map((v) =>
                v.Vltn_X == null || v.Vltn_Y == null ? null : (
                  <Group
                    key={v.Vltn_ID}
                    x={px(v.Vltn_X) - 12 * PIN_SCALE}
                    y={py(v.Vltn_Y) - 22 * PIN_SCALE}
                    scaleX={PIN_SCALE * (selectedPinId === v.Vltn_ID ? 1.14 : 1)}
                    scaleY={PIN_SCALE * (selectedPinId === v.Vltn_ID ? 1.14 : 1)}
                    onClick={() => {
                      pinPointerRef.current = false;
                      setSelectedPinId((prev) => (prev === v.Vltn_ID ? null : v.Vltn_ID));
                    }}
                    onMouseDown={() => { pinPointerRef.current = true; }}
                    onTouchStart={() => { pinPointerRef.current = true; }}
                    onMouseEnter={(e) => { e.target.getStage().container().style.cursor = 'pointer'; }}
                    onMouseLeave={(e) => { e.target.getStage().container().style.cursor = ''; }}
                  >
                    <Path
                      data={PIN_PATH}
                      fill={v.Vltn_Severity === 'warning' ? WARN : DANGER}
                    />
                    <Path
                      data={PIN_X_PATH}
                      stroke="#FFFFFF"
                      strokeWidth={1.6}
                      lineCap="round"
                    />
                  </Group>
                )
              )}
            </Layer>
          </Stage>
        )}
      </div>

      {/* Violation detail popover — anchored above the open pin, dismissed by
          its × or by pressing anywhere outside it. */}
      {selectedViolation && pinPoint && (
        <div
          ref={popoverRef}
          className={`rb-pin-pop rb-pin-pop--${selectedViolation.Vltn_Severity === 'warning' ? 'warn' : 'critical'}`}
          style={{
            left: Math.min(Math.max(pinPoint.x, 128), Math.max(box.width - 128, 128)),
            top: pinPoint.y - 30,
          }}
          role="dialog"
          aria-label="Violation details"
        >
          <div className="rb-pin-pop-head">
            <span className="rb-pin-pop-sev">
              {selectedViolation.Vltn_Severity === 'warning' ? 'Warning' : 'Critical'} violation
            </span>
            <button
              type="button"
              className="rb-pin-pop-x"
              aria-label="Close violation details"
              onClick={() => setSelectedPinId(null)}
            >
              ×
            </button>
          </div>
          <p className="rb-pin-pop-msg">{selectedViolation.Vltn_Description}</p>
        </div>
      )}

      <div className="rb-planctl" data-hidden={isFullscreen && controlsHidden ? 'true' : undefined}>
        <div className="rb-viewctl">
          <button
            type="button"
            aria-label={isFullscreen ? 'Exit full screen' : 'View full screen'}
            aria-pressed={isFullscreen}
            onClick={toggleFullscreen}
          >
            <FullscreenIcon exit={isFullscreen} />
          </button>
          <button type="button" aria-label="Zoom out"
                  onClick={() => zoomAt(1 / 1.4, { x: box.width / 2, y: box.height / 2 })}>−</button>
          <button type="button" onClick={resetView}>Fit</button>
          <button type="button" aria-label="Zoom in"
                  onClick={() => zoomAt(1.4, { x: box.width / 2, y: box.height / 2 })}>+</button>
        </div>
      </div>

      <p className="rb-plan-hint">Drag to pan, pinch or scroll to zoom. The plan is view-only.</p>

      {isFullscreen ? (
        <>
          {/* In fullscreen the legend compresses to an "i" over the plan, and
              a tap on the plan hides the whole chrome layer. */}
          <button
            type="button"
            className={`rb-info${controlsHidden ? ' rb-info--hidden' : ''}`}
            aria-label="Plan legend"
            aria-pressed={legendOpen}
            onClick={() => setLegendOpen((open) => !open)}
          >
            <InfoIcon />
          </button>
          {legendOpen && !controlsHidden && (
            <div className="rb-legend-panel" role="region" aria-label="Plan legend">
              {legendBody}
            </div>
          )}
        </>
      ) : (
        legendBody
      )}

      {rotating && <RotateOverlay />}
    </div>
  );
}

/* ----------------------------------------------------------------- atoms */

function Figure({ label, value, sub, tone = 'normal', bar = null, variant = null }) {
  const toneClass = tone === 'alarm' ? ' rb-figure--alarm'
    : tone === 'safe' ? ' rb-figure--safe'
      : tone === 'warn' ? ' rb-figure--warn'
        : '';
  const variantClass = variant ? ` rb-figure--${variant}` : '';
  return (
    <div className={`rb-figure${toneClass}${variantClass}`}>
      <dt>{label}</dt>
      <dd className="rb-figure-value">{value}</dd>
      {sub && <dd className="rb-figure-sub">{sub}</dd>}
      {bar}
    </div>
  );
}

/** A measured value drawn against its code threshold.
 *
 * The bar is the whole thesis of the product in miniature: RA 9514 does not
 * care about the number, it cares where the number sits relative to the line.
 * `max` pins the scale (compliance runs 0–100); otherwise the span grows to
 * fit value and threshold. Decorative only — the text beside every bar states
 * the same fact, so no meaning is carried by the visual alone. */
function MeasureBar({ value = 0, threshold = null, max = null, alarm = false }) {
  const span = max ?? (Math.max(value || 0, threshold || 0) * 1.15 || 1);
  const offsetOf = (n) => `${Math.min(100, Math.max(0, ((n || 0) / span) * 100))}%`;
  return (
    <div className="rb-measure" aria-hidden="true">
      <span
        className={`rb-measure-fill${alarm ? ' rb-measure-fill--bad' : ''}`}
        style={{ width: offsetOf(value) }}
      />
      {threshold != null && (
        <span className="rb-measure-tick" style={{ left: offsetOf(threshold) }} />
      )}
    </div>
  );
}

/** The ambient clock under the event date: local time, ticking each second in
 *  12-hour form. Decorative — hidden from assistive tech, which does not need
 *  a fresh announcement every second. The colons blink when motion is allowed,
 *  the way a clock's do. */
function LiveClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const hours = now.getHours() % 12 || 12;
  const pad = (n) => String(n).padStart(2, '0');
  const suffix = now.getHours() >= 12 ? 'PM' : 'AM';

  return (
    <span className="rb-clock" aria-hidden="true">
      {pad(hours)}
      <span className="rb-clock-colon">:</span>
      {pad(now.getMinutes())}
      <span className="rb-clock-colon">:</span>
      {pad(now.getSeconds())} {suffix}
    </span>
  );
}

/** Whole days from today to a date-only string, in local calendar terms. */
function daysUntil(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const target = new Date(y, m - 1, d);
  return Math.round((target - start) / 86400000);
}

/** The event card's lit bar: green while the event is ahead or today, amber
 *  once it has passed — the same weight as the two measure bars beside it,
 *  with the count written out underneath. */
function EventStatus({ date }) {
  const days = date ? daysUntil(date) : null;
  if (days == null) return null;

  const past = days < 0;
  const label = days === 0
    ? 'Today'
    : days > 0
      ? `In ${days} day${days === 1 ? '' : 's'}`
      : `Passed ${-days} day${days === -1 ? '' : 's'} ago`;

  return (
    <div className="rb-status">
      <span className={`rb-status-bar${past ? ' rb-status-bar--past' : ''}`} aria-hidden="true" />
      <span className={`rb-status-label${past ? ' rb-status-label--past' : ''}`}>{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ marks */

/** Corner brackets out to enter fullscreen, in when leaving it. */
function FullscreenIcon({ exit }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {exit ? (
        <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

/** The fullscreen legend toggle: a plain information mark. */
function InfoIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 10.6v5.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="12" cy="7.6" r="1.05" fill="currentColor" />
    </svg>
  );
}

/** The mobile app's rotate hand-off, ported to web: navy cover, phone icon
 *  turning a quarter, then the cover fades. Timings live in the CSS. */
function RotateOverlay() {
  return (
    <div className="rb-rotate" aria-hidden="true">
      <svg className="rb-rotate-icon" width="56" height="56" viewBox="0 0 24 24" fill="none">
        <rect x="7" y="2.4" width="10" height="19.2" rx="2.4" stroke="#FFFFFF" strokeWidth="1.6" />
        <path d="M10.5 18.8h3" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <p className="rb-rotate-title">Rotating to landscape…</p>
      <p className="rb-rotate-sub">The workspace is wider this way</p>
    </div>
  );
}

function MarkLock({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4.2" y="10.4" width="15.6" height="10.4" rx="2" stroke="#B8C0CC" strokeWidth="1.7" />
      <path d="M8 10.4V7.6a4 4 0 0 1 8 0v2.8" stroke="#B8C0CC" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function MarkBlocked({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" stroke={DANGER} strokeWidth="1.8" />
      <path d="M5.8 5.8 18.2 18.2" stroke={DANGER} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/* ---------------------------------------------------------------- helpers */

const WALL_ORDER = { top: 0, right: 1, bottom: 2, left: 3 };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Letter every opening clockwise from the top-left corner. */
function keyExits(exits) {
  const sorted = [...exits].sort((a, b) => {
    const wa = WALL_ORDER[a.wall] ?? 9;
    const wb = WALL_ORDER[b.wall] ?? 9;
    if (wa !== wb) return wa - wb;
    // Clockwise means the bottom and left walls read backwards.
    if (a.wall === 'bottom') return b.x - a.x;
    if (a.wall === 'left') return b.y - a.y;
    if (a.wall === 'right') return a.y - b.y;
    return a.x - b.x;
  });
  return sorted.map((e, i) => ({ ...e, key: LETTERS[i] || String(i + 1) }));
}

/** Centre point of an opening described as wall + position along that wall. */
function wallCenter(opening, w, h) {
  switch (opening.wall) {
    case 'top': return { x: opening.position, y: 0 };
    case 'bottom': return { x: opening.position, y: h };
    case 'left': return { x: 0, y: opening.position };
    case 'right': return { x: w, y: opening.position };
    default: return { x: w / 2, y: h / 2 };
  }
}

/** Nudge a marker off the wall and into the room so it stays readable. */
function inward(wall, x, y, d) {
  switch (wall) {
    case 'top': return [x, y + d];
    case 'bottom': return [x, y - d];
    case 'left': return [x + d, y];
    case 'right': return [x - d, y];
    default: return [x, y];
  }
}

/** Date-only strings are rendered from their parts: parsing them as UTC and
    formatting them locally slides the event a day west of the meridian.
    MM/DD/YY keeps the written date as compact as its neighbours' numbers. */
function shortDate(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  if (!y || !m || !d) return '—';
  return `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${String(y % 100).padStart(2, '0')}`;
}
