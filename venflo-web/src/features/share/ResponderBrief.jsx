import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Stage, Layer, Group, Rect, Line, Circle, Text as KText } from 'react-konva';
import { shareApi } from '../../api/endpoints';
import { isOfflineError, OFFLINE_MESSAGE } from '../../api/client';
import OfflineBanner from '../../components/OfflineBanner';
import logoUrl from '../../assets/logo.png';
import { formatDateTime } from '../../utils/datetime';
import { clampScale, clampView, fitScale, panBy, planViewportHeight, zoomAround } from './planView';
import './ResponderBrief.css';
import { blueprintFilename, renderBlueprintSheet } from './blueprintExport';
import AssetFootprint from '../canvas/AssetFootprint';
import ArchitectureVenue from '../canvas/ArchitectureVenue';
import { outlinePoints, partitionPolygons } from '../../utils/venueGeometry';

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
 *     violations live in the planner's own screens, not on a shared plan.
 *   - nothing is shown that the system did not actually compute.
 *
 * See ResponderBrief.css for the contrast floor this page holds to.
 */

const DANGER = '#FF5A5A';
const SAFE = '#3DD68C';
const WINDOW = '#5C6E8C';

export default function ResponderBrief() {
  const { token } = useParams();

  const [phase, setPhase] = useState('loading');   // loading | passcode | ready | error
  const [passcode, setPasscode] = useState('');
  const [brief, setBrief] = useState(null);
  const [error, setError] = useState('');
  const [offlineError, setOfflineError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setError('');
    setOfflineError(false);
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
        const offline = isOfflineError(err);
        setOfflineError(offline);
        setError(offline ? OFFLINE_MESSAGE : (err.message || 'This link is not valid.'));
        setPhase('error');
      }
    })();
    return () => { cancelled = true; };
  }, [token, reloadNonce]);

  const unlock = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const data = await shareApi.brief(token, passcode);
      setBrief(data);
      setPhase('ready');
    } catch (err) {
      setError(isOfflineError(err) ? OFFLINE_MESSAGE : (err.message || 'Incorrect passcode.'));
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
          <h1>{offlineError ? 'Connection lost' : 'This link is not live'}</h1>
          <p>{error}</p>
          {offlineError ? (
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="rb-gate-btn"
              style={{ marginTop: 16 }}
            >
              Try again
            </button>
          ) : (
            <p className="rb-hint" style={{ textAlign: 'left', marginTop: 16 }}>
              The venue may have replaced the code with a newer one. Ask the event organiser or venue
              staff for the current poster.
            </p>
          )}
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
            pattern="[0-9]*"
            autoComplete="off"
            autoFocus
            maxLength={10}
            placeholder="4–10 digits"
            value={passcode}
            onChange={(e) => setPasscode(String(e.target.value ?? '').replace(/\D/g, '').slice(0, 10))}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'rb-passcode-error' : undefined}
          />
          {error && <p className="rb-gate-error" id="rb-passcode-error" role="alert">{error}</p>}

          <button type="submit" className="rb-btn" disabled={submitting || !/^\d{4,10}$/.test(passcode)}>
            {submitting ? 'Checking…' : 'Open the layout'}
          </button>
          {!/^\d{4,10}$/.test(passcode) && <p className="rb-hint">The code is 4–10 digits (numbers only).</p>}
        </form>
      </Shell>
    );
  }

  return <BriefBody brief={brief} />;
}

/* ------------------------------------------------------------------ shell */

function Shell({ children, variant }) {
  return (
    <div className="rb">
      <div className="rb-bar">
        <span className="rb-bar-brandwrap">
          <img src={logoUrl} alt="" width={32} height={32} className="rb-bar-logo" aria-hidden="true" />
          <span className="rb-bar-brand">VenFlo</span>
        </span>
        <span className="rb-bar-tag">Shared layout</span>
        <span className="rb-bar-ref">RA 9514</span>
        <span className="rb-bar-pill">View only</span>
      </div>
      <div className={`rb-page${variant === 'app' ? ' rb-page--app' : ''}`}>
        <OfflineBanner className="mb-3" />
        {children}
      </div>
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

  const neverChecked = !compliance.last_checked_at;
  const compliancePct = compliance.safety_score != null
    ? Math.round(compliance.safety_score)
    : null;

  /* Every attendee-facing block exists only when the record behind it does.
     Nothing is filled in with a dash. */
  const hasOccupancy = occupancy.expected != null;
  const hasEventDate = Boolean(venue.event_date);

  /* Reviewer material is separate on purpose: an attendee should never be shown
     a compliance warning they cannot act on. Omitted when the engine has
     produced nothing. */
  const showReviewer = !neverChecked || compliancePct != null;

  /* The event title is the event's own name; the venue is a separate fact.
     Both come straight from the payload — no fallback copy is invented. */
  const eventTitle = venue.project_name || venue.venue_name || '';
  const hasVenue = Boolean(venue.venue_name) && venue.venue_name !== eventTitle;
  const hasRoomDims = venue.width_m != null && venue.height_m != null;
  const areaSqm = venue.floor_area_sqm != null
    ? venue.floor_area_sqm
    : hasRoomDims ? Math.round(venue.width_m * venue.height_m * 10) / 10 : null;

  return (
    <Shell variant="app">
      <div className="rb-split">
        <aside className="rb-side">
          {/* The event card: what this is, where and when, and the three
              numbers a guest checks before walking in. */}
          <section className="rb-card rb-event">
            <span className="rb-label">You are attending</span>
            <h1 className="rb-event-title">{eventTitle}</h1>

            {(hasVenue || hasEventDate) && (
              <dl className="rb-event-meta">
                {hasVenue && (
                  <div className="rb-meta-row">
                    <span className="rb-meta-icon" aria-hidden="true"><PinIcon /></span>
                    <div className="rb-meta-body">
                      <dt>Venue</dt>
                      <dd>{venue.venue_name}</dd>
                    </div>
                  </div>
                )}
                {hasEventDate && (
                  <div className="rb-meta-row">
                    <span className="rb-meta-icon" aria-hidden="true"><CalendarIcon /></span>
                    <div className="rb-meta-body">
                      <dt>Event date</dt>
                      <dd>{shortDate(venue.event_date)}</dd>
                    </div>
                  </div>
                )}
              </dl>
            )}

            {hasEventDate && <EventStatus date={venue.event_date} />}

            {(hasOccupancy || hasRoomDims || areaSqm != null) && (
              <>
                <div className="rb-event-divider" aria-hidden="true" />
                <dl className="rb-stats">
                  {hasOccupancy && (
                    <div className="rb-stat">
                      <dt>Occupants</dt>
                      <dd>
                        {occupancy.expected}
                        <span className="rb-stat-unit">
                          {occupancy.code_maximum != null
                            ? ` / ${occupancy.code_maximum} max`
                            : ' people'}
                        </span>
                        {occupancy.status && occupancy.code_maximum == null && (
                          <span className="block text-[11px] font-normal text-venflo-text-soft">
                            {occupancy.status}
                          </span>
                        )}
                        {occupancy.over_capacity && (
                          <span className="block text-[11px] font-semibold text-venflo-red">
                            Exceeds Fire Code maximum
                          </span>
                        )}
                      </dd>
                    </div>
                  )}
                  {hasRoomDims && (
                    <div className="rb-stat">
                      <dt>Room</dt>
                      <dd>{venue.width_m} × {venue.height_m}<span className="rb-stat-unit"> m</span></dd>
                    </div>
                  )}
                  {areaSqm != null && (
                    <div className="rb-stat">
                      <dt>Area</dt>
                      <dd>{areaSqm}<span className="rb-stat-unit"> m²</span></dd>
                    </div>
                  )}
                </dl>
              </>
            )}
          </section>

          {/* Plain-language wayfinding. No measurements: the letter on the plan
              is the only thing a guest has to hold onto. */}
          {keyed.length > 0 && (
            <section className="rb-card rb-exits">
              <span className="rb-label">Know your exits &amp; entrances</span>
              <ul className="rb-exit-list">
                {keyed.map((e) => {
                  const isEntrance = String(e.type || '').toLowerCase() === 'entrance';
                  return (
                    <li key={e.id} className="rb-exit-row">
                      <span className={`rb-exit-badge${isEntrance ? ' rb-exit-badge--in' : ''}`}>{e.key}</span>
                      <span className="rb-exit-text">
                        {isEntrance ? 'Entrance' : 'Exit'} on the {e.wall} wall
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="rb-exit-note">
                Each letter is marked on the floor plan. In an emergency, head for the
                nearest one and keep the walkways clear on your way out.
              </p>
            </section>
          )}

          {showReviewer && (
            <section className="rb-card rb-compliance">
              <span className="rb-label">Compliance</span>

              {compliancePct != null && (
                <div className="rb-ring-wrap">
                  <svg className="rb-ring" viewBox="0 0 80 80" role="img"
                       aria-label={`Compliance ${compliancePct} percent`}>
                    <circle className="rb-ring-track" cx="40" cy="40" r={RING_R} />
                    <circle
                      className="rb-ring-fill"
                      cx="40"
                      cy="40"
                      r={RING_R}
                      style={{
                        strokeDasharray: RING_C,
                        strokeDashoffset: RING_C * (1 - Math.max(0, Math.min(100, compliancePct)) / 100),
                      }}
                    />
                  </svg>
                  <span className="rb-ring-pct" aria-hidden="true">{compliancePct}%</span>
                </div>
              )}

              {!neverChecked && (
                <p className="rb-reviewer-line">
                  Checks last run {formatDateTime(compliance.last_checked_at)}.
                </p>
              )}

              {/* Violation descriptions are not reprinted here — that is
                  Constraint Analysis' job. Exit widths are the one reading a
                  reviewer can hold against the plan beside it. */}
              {keyed.length > 0 && (
                <div className="rb-reviewer-block">
                  <span className="rb-label">Exit compliance</span>
                  <ul className="rb-reviewer-list">
                    {keyed.map((e) => (
                      <li key={e.key} className={e.meets_min_width ? '' : 'is-alarm'}>
                        <span className="rb-exit-mark" aria-hidden="true">{e.meets_min_width ? '✓' : '!'}</span>
                        <span>
                          Exit {e.key} · {e.width_m} m — {e.meets_min_width ? 'meets the required width' : 'below code width'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          <footer className="rb-foot">
            <p>View-only · Generated {formatDateTime(brief.generated_at)}</p>
          </footer>
        </aside>

        {/* The plan takes every pixel the details column does not. */}
        <div className="rb-main">
          <section className="rb-card rb-plan-card">
            <PlanCanvas
              venue={venue}
              exits={keyed}
              layout={layout}
            />
          </section>
        </div>
      </div>
    </Shell>
  );
}

/* ------------------------------------------------------------- floor plan */

const PAD = 22;
const FOOT = 22;
const LABELS_KEY = 'venflo:share-labels';

/* Compliance ring geometry — one radius, so the dash maths cannot drift. */
const RING_R = 34;
const RING_C = 2 * Math.PI * RING_R;

function PlanCanvas({ venue, exits, layout }) {
  const wrapRef = useRef(null);
  const stageRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const [box, setBox] = useState({ width: 320, height: 300 });
  const [fit, setFit] = useState(1);
  const [view, setView] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const rotateTimersRef = useRef([]);
  const tapRef = useRef(null);

  /* ---- Labels + search ----------------------------------------------------
     Both read only what the layout already names. The switch flips the
     `showLabel` flag AssetFootprint owns, so the editor's labelling is
     untouched. */
  const named = useMemo(() => (layout.placements || [])
    .map((p) => ({ id: p.id, name: String(p.label || p.name || '').trim() }))
    .filter((o) => o.name), [layout]);

  const [labelsOn, setLabelsOn] = useState(() => {
    try { return sessionStorage.getItem(LABELS_KEY) !== 'off'; } catch { return true; }
  });
  const [query, setQuery] = useState('');
  const [tags, setTags] = useState([]);
  const [helpOpen, setHelpOpen] = useState(false);

  const setLabels = (next) => {
    setLabelsOn(next);
    try { sessionStorage.setItem(LABELS_KEY, next ? 'on' : 'off'); } catch { /* private mode */ }
  };

  const needle = query.trim().toLowerCase();
  const hits = needle
    ? named.filter((o) => o.name.toLowerCase().includes(needle)).slice(0, 6)
    : [];

  /* Each submitted search stays active as its own chip. A plan object is lit
     while it matches any one of those searches, so several terms can narrow
     the plan at once without one replacing the next. */
  const addTag = (raw) => {
    const text = String(raw || '').trim();
    if (!text) return;
    setTags((prev) => (
      prev.some((tag) => tag.toLowerCase() === text.toLowerCase()) ? prev : [...prev, text]
    ));
    setQuery('');
  };

  const removeTag = (tag) => {
    setTags((prev) => prev.filter((entry) => entry !== tag));
  };

  const highlightedIds = useMemo(() => {
    const needles = tags.map((tag) => tag.toLowerCase());
    if (!needles.length) return new Set();
    return new Set(
      named
        .filter((o) => needles.some((part) => o.name.toLowerCase().includes(part)))
        .map((o) => o.id),
    );
  }, [named, tags]);

  const W = venue.width_m || 20;
  const H = venue.height_m || 15;

  const measure = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const width = el.clientWidth || 320;
    // The canvas is a flex child now, so its own box is the truth. The
    // viewport estimate is only an opening value before layout settles.
    const height = el.clientHeight || planViewportHeight(width, window.innerHeight);
    setBox({ width, height: Math.max(120, height) });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  /* The canvas fills whatever the shell gives it, so the observer — not the
     viewport — keeps the Konva stage matched to the element at any width. */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      setBox({ width: el.clientWidth, height: el.clientHeight });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () => {
      const active = document.fullscreenElement != null;
      setIsFullscreen(active);
      setControlsHidden(false);
      setLegendOpen(false);
      if (!active) {
        try { window.screen?.orientation?.unlock?.(); } catch { /* noop */ }
        // The flex height is gone; recompute the column height immediately
        // instead of flashing the fullscreen size on the way out.
        measure();
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [measure]);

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
         pointerdown retargets pointerup to this wrapper, so a tap never
         completes with the browser's own click semantics. */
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

    /* In fullscreen, a clean tap on the plan toggles the chrome. */
    const tap = tapRef.current;
    if (tap && !tap.moved && Date.now() - tap.t < 500
        && pointersRef.current.size === 0 && isFullscreen) {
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

  /* One legend body, rendered inline outside fullscreen and inside the "i"
     overlay panel in fullscreen. */
  const legendBody = (
    <div className="rb-legend">
      <span><i style={{ background: SAFE }} />Exit door</span>
      <span><i style={{ background: DANGER }} />Below code width</span>
      <span><i className="rb-legend-tick" />Code minimum</span>
      <span><i style={{ background: WINDOW }} />Window</span>
    </div>
  );

  return (
    <div className="rb-plan-wrap">
      <div className="rb-plan-tools">
        {named.length > 0 && (
          <div className="rb-find">
            <label className="rb-sr" htmlFor="rb-find">Search this plan</label>
            <span className="rb-find-icon" aria-hidden="true"><SearchIcon /></span>
            <input
              id="rb-find"
              type="search"
              className="rb-find-input"
              placeholder="Search a table, booth or seat…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim()) {
                  e.preventDefault();
                  addTag(query);
                }
              }}
            />
            {needle && (
              <div className="rb-find-panel">
                {hits.length > 0 ? (
                  <ul className="rb-find-results">
                    {hits.map((o) => (
                      <li key={o.id}>
                        <button
                          type="button"
                          className="rb-find-hit"
                          onClick={() => addTag(o.name)}
                        >
                          {o.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rb-find-empty">Nothing on this plan matches that.</p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="rb-plan-tools-right">
          {named.length > 0 && (
            <button type="button" role="switch" aria-checked={labelsOn}
                    className="rb-switch" onClick={() => setLabels(!labelsOn)}>
              <span className="rb-switch-track" aria-hidden="true"><span className="rb-switch-knob" /></span>
              <span className="rb-switch-text">Labels</span>
            </button>
          )}

          <button
            type="button"
            className="rb-downloadbtn"
            disabled={downloading || !view}
            aria-label="Download venue blueprint"
            onClick={async () => {
              const stage = stageRef.current;
              if (!stage || downloading) return;
              setDownloading(true);
              const prevView = view;
              try {
                resetView();
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                const planDataUrl = stage.toDataURL({ pixelRatio: 2 });
                const hasDims = venue.width_m != null && venue.height_m != null;
                const area = venue.floor_area_sqm != null
                  ? venue.floor_area_sqm
                  : hasDims ? Math.round(venue.width_m * venue.height_m * 10) / 10 : null;
                const dimensionsLabel = hasDims
                  ? `${venue.width_m} × ${venue.height_m} m${area != null ? ` · ${area} m²` : ''}`
                  : '';
                const exitsSummary = exits.length > 0
                  ? `Exits: ${exits.map((e) => `${e.key} (${e.width_m} m)`).join(' · ')}`
                  : '';
                const sheetUrl = await renderBlueprintSheet({
                  planDataUrl,
                  eventTitle: venue.project_name || venue.venue_name || 'Venue Blueprint',
                  venueName: venue.venue_name || '',
                  eventDate: venue.event_date ? shortDate(venue.event_date) : '',
                  dimensionsLabel,
                  exitsSummary,
                });
                const link = document.createElement('a');
                link.download = blueprintFilename(venue.venue_name || venue.project_name);
                link.href = sheetUrl;
                link.click();
              } finally {
                if (prevView) setView(prevView);
                setDownloading(false);
              }
            }}
          >
            <DownloadIcon />
            <span>{downloading ? 'Preparing…' : 'Download Blueprint'}</span>
          </button>

          <button
            type="button"
            className="rb-helpbtn"
            aria-label="Plan legend and controls"
            aria-expanded={helpOpen}
            aria-controls="rb-plan-help"
            onClick={() => setHelpOpen((open) => !open)}
          >?</button>
        </div>

        {/* Always mounted, shown on demand: the legend and the drag hint. */}
        <div
          className="rb-plan-help"
          id="rb-plan-help"
          data-open={helpOpen ? 'true' : undefined}
          role="region"
          aria-label="Plan legend and controls"
        >
          {legendBody}
          <p className="rb-plan-help-hint">Drag to pan, pinch or scroll to zoom. The plan is view-only.</p>
        </div>
      </div>

      {tags.length > 0 && (
        <div className="rb-tagbar" role="list" aria-label="Active searches">
          {tags.map((tag) => (
            <span className="rb-tag" role="listitem" key={tag}>
              <span className="rb-tag-label">{tag}</span>
              <button
                type="button"
                className="rb-tag-x"
                aria-label={`Remove search ${tag}`}
                onClick={() => removeTag(tag)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div
        ref={wrapRef}
        className="rb-plan"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {view && (
          <Stage ref={stageRef} width={box.width} height={box.height} listening={false}>
            <Layer listening={false}>
              {layout.boundary?.architecture?<Group x={view.x} y={view.y}><ArchitectureVenue boundary={layout.boundary} width={W} height={H} scale={view.scale} dimensions={false}/></Group>:<Line points={outlinePoints({width:W,height:H,boundary:layout.boundary}).flatMap(([x,y])=>[px(x),py(y)])}
                    closed fill="#FFFFFF" stroke="#26323f" strokeWidth={2} />}

              {/* Furniture — muted, for orientation. Labelled where it fits,
                  because "the stage is blocking the north exit" only helps if
                  you can tell which block is the stage. */}
              {(layout.placements || []).map((p) => {
                const w = (p.w || 1) * view.scale;
                const h = (p.h || 1) * view.scale;
                /* Searching one object dims the rest, so the match reads by
                   contrast rather than by a marker the plan does not have. */
                const dimmed = highlightedIds.size > 0 && !highlightedIds.has(p.id);
                return (
                  <Group key={p.id} x={px(p.x)} y={py(p.y)} opacity={dimmed ? 0.15 : 1}>
                    {/* Turned about its centre, as the planner drew it — a
                        viewer reading the plan needs the same shape. */}
                    <AssetFootprint asset={{ ...p, artwork_image: layout.artwork?.[p.asset_id] }} width={w} height={h}
                      config={p.AsstP_Config ?? p.config ?? null} rotation={p.rotation || 0} label={p.label || p.name || ''} showLabel={labelsOn} />
                  </Group>
                );
              })}

              {/* Structural columns from the venue geometry. */}
              {(layout.columns || []).map((c) => c.shape==='circle'?(
                <Circle key={c.id} x={px(c.x+c.width/2)} y={py(c.y+c.height/2)} radius={c.width*view.scale/2} fill="#FFFFFF" stroke="#26323f" strokeWidth={1.5}/>
              ):(
                <Rect key={c.id} x={px(c.x)} y={py(c.y)}
                      width={(c.width || 0.4) * view.scale} height={(c.height || 0.4) * view.scale}
                      fill="#FFFFFF" stroke="#26323f" strokeWidth={1.5} />
              ))}
              {(layout.partitions||[]).flatMap(p=>partitionPolygons(p).map((poly,i)=><Line key={`${p.id}-${i}`}
                points={poly.flatMap(([x,y])=>[px(x),py(y)])} closed fill="#FFFFFF" stroke="#26323f" strokeWidth={1.5}/>))}

              {/* Windows — secondary openings, drawn thin so they never read as
                  a way out. */}
              {windows.map((w) => {
                const half = ((w.width || 1) * view.scale) / 2;
                const horizontal = w.wall === 'top' || w.wall === 'bottom';
                const cx = px(w.x);
                const cy = py(w.y);
                return (
                  <Line key={w.id}
                        points={w.segment?w.segment.map((v,i)=>i%2?py(v):px(v)):horizontal ? [cx - half, cy, cx + half, cy] : [cx, cy - half, cx, cy + half]}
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
                        points={e.segment?e.segment.map((v,i)=>i%2?py(v):px(v)):horizontal ? [cx - half, cy, cx + half, cy] : [cx, cy - half, cx, cy + half]}
                        stroke={e.meets_min_width ? SAFE : DANGER}
                        strokeWidth={8} lineCap="round"
                        dash={e.meets_min_width ? undefined : [7, 5]} />
                );
              })}

              {/* The key: the same letter as the list below. */}
              {exits.map((e) => {
                const [bx, by] = inward(e.wall, px(e.x), py(e.y), 19, e.normal);
                return (
                  <Circle key={`k${e.id}`} x={bx} y={by} radius={11}
                          fill={e.meets_min_width ? SAFE : DANGER} />
                );
              })}
              {exits.map((e) => {
                const [bx, by] = inward(e.wall, px(e.x), py(e.y), 19, e.normal);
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
                stroke="#6B7280" strokeWidth={1.5}
              />
              <Line
                points={[PAD, box.height - 46, PAD, box.height - 38]}
                stroke="#6B7280" strokeWidth={1.5}
              />
              <Line
                points={[PAD + rulerM * view.scale, box.height - 46, PAD + rulerM * view.scale, box.height - 38]}
                stroke="#6B7280" strokeWidth={1.5}
              />
              <KText x={PAD + rulerM * view.scale + 7} y={box.height - 46}
                     text={`${rulerM} m`}
                     fontSize={10.5} fontFamily="IBM Plex Mono, monospace" fill="#6B7280" />
              <KText x={PAD} y={box.height - 17} width={box.width - PAD * 2} align="right"
                     text={`${W} m across · ${H} m deep · ${Math.round((view.scale / fit) * 100)}%`}
                     fontSize={10.5} fontFamily="IBM Plex Mono, monospace" fill="#6B7280" />
            </Layer>
          </Stage>
        )}
      </div>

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

      {isFullscreen && (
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
      )}

      {rotating && <RotateOverlay />}
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 4v11m0 0-4-4m4 4 4-4M4 18.5v.5A1.5 1.5 0 0 0 5.5 20.5h13A1.5 1.5 0 0 0 20 19v-.5"
        stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ----------------------------------------------------------------- atoms */

/** Whole days from today to a date-only string, in local calendar terms. */
function daysUntil(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const target = new Date(y, m - 1, d);
  return Math.round((target - start) / 86400000);
}

/** An amber badge only once the event has passed, with the count written out.
 *  A future or same-day event shows nothing here. */
function EventStatus({ date }) {
  const days = date ? daysUntil(date) : null;
  if (days == null || days >= 0) return null;

  return (
    <p className="rb-event-badge">
      Passed {-days} day{-days === 1 ? '' : 's'} ago
    </p>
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

/** Venue pin. */
function PinIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21Z"
            stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="12" cy="10.5" r="2.4" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/** Calendar, for the event date. */
function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5"
            stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.5 9.5h17M8 3v3.4M16 3v3.4" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Magnifier, inside the search field. */
function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M15.2 15.2 20 20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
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
  if(opening.segment){const[a,b,c,d]=opening.segment;return{x:(a+c)/2,y:(b+d)/2};}
  switch (opening.wall) {
    case 'top': return { x: opening.position, y: 0 };
    case 'bottom': return { x: opening.position, y: h };
    case 'left': return { x: 0, y: opening.position };
    case 'right': return { x: w, y: opening.position };
    default: return { x: w / 2, y: h / 2 };
  }
}

/** Nudge a marker off the wall and into the room so it stays readable. */
function inward(wall, x, y, d, normal) {
  if(normal)return[x+normal[0]*d,y+normal[1]*d];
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
