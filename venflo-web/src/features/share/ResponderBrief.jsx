import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Stage, Layer, Group, Rect, Line, Circle, Path, Text as KText } from 'react-konva';
import { shareApi } from '../../api/endpoints';
import { formatDateLong, formatDateTime } from '../../utils/datetime';
import { heatColor } from '../flow/heat';
import { clampScale, clampView, fitScale, panBy, planViewportHeight, zoomAround } from './planView';
import './ResponderBrief.css';

/**
 * Share Layout — public, unauthenticated.
 *
 * Opened from a shared link or QR code by anyone reviewing the plan: a client,
 * a venue operator, a BFP inspector. No account, often a phone on a site walk.
 * Design consequences:
 *
 *   - anything wrong comes first. The findings list sits at the top of the
 *     page, because whether there is a problem changes what you do next.
 *   - every exit door carries a letter, drawn on the plan and repeated in
 *     the list, so "B is below code width" can be found on the drawing.
 *   - the safety score says when the venue was last checked. A green score
 *     on a venue that was never checked is worse than no page at all.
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

function Shell({ children, wide, tone }) {
  return (
    <div className="rb">
      <div className="rb-bar">
        <span className="rb-bar-title">Share Layout</span>
        <span className="rb-bar-cite">VenFlo · RA 9514</span>
      </div>
      {/* The placard's edge: one stripe, in the safety state's colour. It is the
          first thing readable from across a doorway. */}
      {tone && <div className={`rb-signal rb-signal--${tone}`} aria-hidden="true" />}
      <div className={`rb-page${wide ? ' rb-page--wide' : ''}`}>{children}</div>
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
  const { venue, occupancy, exits, evacuation, compliance, layout } = brief;
  const density = brief.density || null;
  const egressRoute = brief.egress_route || null;
  const legend = brief.legend || null;

  const name = venue.venue_name || venue.project_name;
  useEffect(() => {
    document.title = `${name} — Share Layout`;
  }, [name]);

  /* Exits are lettered clockwise from the top wall, the way you would walk
     the room, so the key on the drawing has an order a person can follow. */
  const keyed = keyExits(exits);
  const undersized = keyed.filter((e) => !e.meets_min_width);
  const criticals = (compliance.violations || []).filter((v) => v.Vltn_Severity === 'critical');
  const exitWidthMin = brief.exit_width_min_m ?? null;
  const doors = layout.doors || [];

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

  return (
    <Shell wide tone={tone}>
      <div className="rb-lede">
        <div className="rb-venue">
          <h1>{name}</h1>
          <p className="rb-venue-meta">
            {venue.width_m} × {venue.height_m} m · {venue.floor_area_sqm} m²
            {venue.event_date && ` · event ${isoDate(venue.event_date)}`}
          </p>
        </div>
      </div>

      {hazards.length > 0 && (
        <section className="rb-hazards-card" aria-labelledby="rb-hazards-title">
          <div className="rb-hazards-head">
            <span className="rb-label" id="rb-hazards-title">Findings</span>
            <span className="rb-hazards-count">{hazards.length}</span>
          </div>
          {/* A room can carry dozens of findings. The list scrolls inside its
              own card so the figures and reports below stay on the page
              instead of being pushed off it. Focusable only when it actually
              scrolls, so short lists add no tab stop. */}
          <ul
            className="rb-hazards"
            tabIndex={hazards.length > 5 ? 0 : undefined}
            aria-labelledby="rb-hazards-title"
          >
            {hazards.map((h, i) => (
              <li key={h}>
                <b>{String(i + 1).padStart(2, '0')}</b>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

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
          label="Doors"
          value={doors.length}
          sub={doors.length === 0 ? 'none recorded'
            : exits.length === 0 ? 'no exit doors recorded'
              : undersized.length ? `${undersized.length} below code width`
                : 'all meet code width'}
          tone={exits.length === 0 || undersized.length ? 'alarm' : 'safe'}
        />
        <Figure
          label="Safety score"
          value={compliance.safety_score != null ? `${Math.round(compliance.safety_score)}%` : '—'}
          sub={neverChecked ? 'not yet checked' : 'RA 9514 check'}
          tone={neverChecked ? 'alarm' : 'normal'}
        />
      </dl>

      <section className="rb-card rb-plan-card">
        <span className="rb-label">Floor plan</span>
        <PlanCanvas
          venue={venue}
          exits={keyed}
          layout={layout}
          bottleneck={evacuation.bottleneck}
          violations={criticals}
          egressRoute={egressRoute}
          density={density}
        />
      </section>

      {legend && (
        <section className="rb-card rb-counts-card">
          <span className="rb-label">On this plan</span>
          <dl className="rb-counts">
            <Count label="Emergency exits" value={legend.exits} />
            <Count label="Tables" value={legend.tables} />
            <Count label="Seats" value={legend.seats} />
            <Count label="Items" value={legend.items} />
          </dl>
          <p className="rb-card-note">
            Read-only counts from the published plan. Seats are the declared total, before on-site
            arrangement.
          </p>
        </section>
      )}

      <section className="rb-card rb-egress-card">
        <span className="rb-label">Exit doors</span>
        {keyed.length === 0 ? (
          <p className="rb-empty">
            No exit doors are recorded for this venue. Flag this to the planner before the event.
          </p>
        ) : (
          keyed.map((e) => (
            <div key={e.id} className={`rb-exit${e.meets_min_width ? '' : ' rb-exit--bad'}`}>
              <span className={`rb-key${e.meets_min_width ? '' : ' rb-key--bad'}`}>{e.key}</span>
              <div className="rb-exit-body">
                <div className="rb-exit-line">
                  <span className="rb-exit-name">{cap(e.wall)} wall · {cap(e.type)}</span>
                  <span className="rb-exit-width">
                    <b>{e.width_m} m</b>
                    <span>{e.meets_min_width ? 'meets code' : 'undersized'}</span>
                  </span>
                </div>
                {/* The width drawn against the code line: the tick is the
                    RA 9514 minimum. An undersized bar visibly stops short of
                    it rather than only saying "undersized". */}
                <MeasureBar value={e.width_m} threshold={exitWidthMin} alarm={!e.meets_min_width} />
                <div className="rb-exit-caption">
                  <span>at {e.x} m, {e.y} m</span>
                  {exitWidthMin != null && <span>code min {exitWidthMin} m</span>}
                </div>
              </div>
            </div>
          ))
        )}
      </section>

      {/* Crowd flow is simulation output, not part of the layout review, so it
          sits collapsed at the end. The summary carries the one number a
          reviewer might look for without opening it. */}
      <details className="rb-card rb-flow-card">
        <summary className="rb-flow-summary">
          <span className="rb-label">Crowd flow</span>
          <span className="rb-flow-tag">
            {evacuation.has_simulation
              ? (evacuation.rset_display ? `RSET ${evacuation.rset_display}` : 'RSET —')
              : 'not simulated'}
          </span>
        </summary>
        <div className="rb-flow-body">
          {evacuation.has_simulation ? (
            <>
              <dl>
                <Row label="Full egress time (RSET)" value={evacuation.rset_display ?? 'not reached'} />
                <Row label="Scenario" value={evacuation.phase ?? '—'} />
                <Row label="Reached an exit" value={pct(evacuation.crowd_reach_percent)} />
                <Row label="Peak crowd at one point" value={evacuation.max_crowd_count ?? '—'} />
                <Row
                  label="Mean distance to nearest exit"
                  value={evacuation.avg_distance_to_exit_m != null ? `${evacuation.avg_distance_to_exit_m} m` : '—'}
                />
                {evacuation.bottleneck?.cell && (
                  <Row
                    label="Congestion forms at"
                    value={`${evacuation.bottleneck.zone ?? 'unknown'} zone · ${evacuation.bottleneck.cell[0]}, ${evacuation.bottleneck.cell[1]} m`}
                  />
                )}
                {evacuation.simulated_at && (
                  <Row label="Simulated" value={ago(evacuation.simulated_at)} />
                )}
              </dl>
              <p className="rb-card-note">
                Modelled with an agent-based Social Force Model. {evacuation.aset_excluded_reason}
              </p>
            </>
          ) : (
            <p className="rb-note">{evacuation.note}</p>
          )}
        </div>
      </details>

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

function PlanCanvas({ venue, exits, layout, bottleneck, violations, egressRoute, density }) {
  const wrapRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const [box, setBox] = useState({ width: 320, height: 300 });
  const [fit, setFit] = useState(1);
  const [view, setView] = useState(null);
  const [layers, setLayers] = useState({ obstacles: true, egress: false, density: false });
  const [selectedPinId, setSelectedPinId] = useState(null);
  const pinPointerRef = useRef(false);
  const popoverRef = useRef(null);

  const W = venue.width_m || 20;
  const H = venue.height_m || 15;

  const measure = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const width = el.offsetWidth || 320;
    // Height follows the column but is capped by the viewport, so a wide
    // desktop column cannot produce a plan taller than the screen.
    setBox({ width, height: planViewportHeight(width, window.innerHeight) });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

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
  };

  const onPointerMove = (e) => {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const next = { x: e.clientX, y: e.clientY };

    if (pointers.size === 1) {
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

              {/* Density first: it is context under the furniture, not a thing
                  on top of it. Frozen with the crowd-flow figures. */}
              {layers.density && density.grid.map((v, i) => {
                const color = v > 0 ? heatColor(v / (density.max || 1)) : null;
                if (!color) return null;
                const cx = (i % density.gx) * density.cell;
                const cy = Math.floor(i / density.gx) * density.cell;
                return (
                  <Rect key={`d${i}`} x={px(cx)} y={py(cy)}
                        width={density.cell * view.scale} height={density.cell * view.scale}
                        fill={color} opacity={0.5} />
                );
              })}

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

              {/* Obstacle outlines make the blocking shapes explicit without
                  changing what the plan contains. */}
              {layers.obstacles && (layout.placements || []).map((p) => {
                const w = (p.w || 1) * view.scale;
                const h = (p.h || 1) * view.scale;
                return (
                  <Group key={`o${p.id}`} x={px(p.x)} y={py(p.y)}>
                    <Group x={w / 2} y={h / 2} offsetX={w / 2} offsetY={h / 2}
                           rotation={p.rotation || 0}>
                      <Rect width={w} height={h} stroke="#9AA6BC" strokeWidth={1.25} dash={[4, 3]} />
                    </Group>
                  </Group>
                );
              })}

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

              {/* The longest walk to an exit, as the rule engine measured it. */}
              {layers.egress && egressRoute?.path?.length > 1 && (
                <>
                  <Line
                    points={egressRoute.path.flatMap(([x, y]) => [px(x), py(y)])}
                    stroke={WARN} strokeWidth={3} dash={[8, 6]} lineCap="round"
                  />
                  <Circle x={px(egressRoute.from[0])} y={py(egressRoute.from[1])}
                          radius={5} fill={WARN} />
                  <Circle x={px(egressRoute.to[0])} y={py(egressRoute.to[1])}
                          radius={5} fill={SAFE} />
                </>
              )}

              {layers.density && bottleneck?.cell && (
                <>
                  <Circle x={px(bottleneck.cell[0])} y={py(bottleneck.cell[1])}
                          radius={15} fill={WARN} opacity={0.3} />
                  <Circle x={px(bottleneck.cell[0])} y={py(bottleneck.cell[1])}
                          radius={5} fill={WARN} />
                </>
              )}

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

      <div className="rb-planctl">
        <div className="rb-chips">
          {egressRoute?.path?.length > 1 && (
            <button
              type="button"
              className="rb-chip"
              aria-pressed={layers.egress}
              onClick={() => setLayers((l) => ({ ...l, egress: !l.egress }))}
            >
              Path to exit
            </button>
          )}
          <button
            type="button"
            className="rb-chip"
            aria-pressed={layers.obstacles}
            onClick={() => setLayers((l) => ({ ...l, obstacles: !l.obstacles }))}
          >
            Obstacle outlines
          </button>
          {density?.grid?.length > 0 && (
            <button
              type="button"
              className="rb-chip"
              aria-pressed={layers.density}
              onClick={() => setLayers((l) => ({ ...l, density: !l.density }))}
            >
              Density
            </button>
          )}
        </div>

        <div className="rb-viewctl">
          <button type="button" aria-label="Zoom out"
                  onClick={() => zoomAt(1 / 1.4, { x: box.width / 2, y: box.height / 2 })}>−</button>
          <button type="button" onClick={resetView}>Fit</button>
          <button type="button" aria-label="Zoom in"
                  onClick={() => zoomAt(1.4, { x: box.width / 2, y: box.height / 2 })}>+</button>
        </div>
      </div>

      <p className="rb-plan-hint">Drag to pan, pinch or scroll to zoom. The plan is view-only.</p>

      <div className="rb-legend">
        <span><i style={{ background: SAFE }} />Exit door</span>
        <span><i style={{ background: DANGER }} />Below code width</span>
        <span><i className="rb-legend-tick" />Code minimum</span>
        <span><i style={{ background: WINDOW }} />Window</span>
        {layers.egress && <span><i style={{ background: WARN }} />Longest path to an exit</span>}
        {layers.density && <span><i style={{ background: '#E8722C' }} />Predicted density</span>}
        {layers.obstacles && <span><i className="rb-legend-outline" />Obstacle outline</span>}
        {layers.density && bottleneck?.cell && (
          <span><i className="dot" style={{ background: WARN }} />Congestion</span>
        )}
        {violations.length > 0 && (
          <span><i className="dot" style={{ background: DANGER }} />Violation</span>
        )}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- atoms */

function Figure({ label, value, sub, tone = 'normal', bar = null }) {
  return (
    <div className={`rb-figure${tone === 'alarm' ? ' rb-figure--alarm' : tone === 'safe' ? ' rb-figure--safe' : ''}`}>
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
 * Decorative only — the text beside every bar states the same fact, so no
 * meaning is carried by the visual alone. */
function MeasureBar({ value = 0, threshold, alarm = false }) {
  const span = Math.max(value || 0, threshold || 0) * 1.15 || 1;
  const pct = (n) => `${Math.min(100, Math.max(0, ((n || 0) / span) * 100))}%`;
  return (
    <div className="rb-measure" aria-hidden="true">
      <span
        className={`rb-measure-fill${alarm ? ' rb-measure-fill--bad' : ''}`}
        style={{ width: pct(value) }}
      />
      {threshold != null && (
        <span className="rb-measure-tick" style={{ left: pct(threshold) }} />
      )}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="rb-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Count({ label, value }) {
  return (
    <div className="rb-count">
      <dt>{label}</dt>
      <dd>{value ?? '—'}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ marks */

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
    formatting them locally slides the event a day west of the meridian. */
function isoDate(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  if (!y || !m || !d) return s;
  return formatDateLong(s);
}

function ago(iso) {
  if (!iso) return 'never';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'at an unknown time';
  const s = Math.max(0, (Date.now() - then) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  const days = Math.round(s / 86400);
  if (days < 31) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.round(days / 30);
  return `${months} month${months === 1 ? '' : 's'} ago`;
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const pct = (v) => (v == null ? '—' : `${v}%`);
