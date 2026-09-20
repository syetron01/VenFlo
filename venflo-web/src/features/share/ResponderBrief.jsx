import { useEffect, useState, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Stage, Layer, Group, Rect, Line, Circle, Text as KText } from 'react-konva';
import { shareApi } from '../../api/endpoints';
import { formatDateLong, formatDateTime } from '../../utils/datetime';
import './ResponderBrief.css';

/**
 * Emergency Response Brief — public, unauthenticated.
 *
 * Reached by scanning a QR code at the venue entrance. The audience is a fire
 * marshal, security officer or responding BFP unit standing in a doorway on a
 * phone, possibly in poor light and in a hurry. Design consequences:
 *
 *   - the verdict comes first. Whether anything is wrong is a faster question
 *     than what is wrong, and it is the one that changes what you do next.
 *   - every egress door carries a letter, drawn on the plan and repeated in
 *     the list, so "B is below code width" can be found on the drawing.
 *   - the page says how old its figures are, in words, near the top. A green
 *     verdict on a venue that was never checked is worse than no page at all.
 *   - nothing is shown that the system did not actually compute.
 *
 * See ResponderBrief.css for the contrast floor this page holds to.
 */

const DANGER = '#FF5B5B';
const SAFE = '#35D28A';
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
          <p>This brief is protected. The event organiser or venue staff can give you the code.</p>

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
            {submitting ? 'Checking…' : 'Open the brief'}
          </button>
          {passcode.length < 4 && <p className="rb-hint">The code is at least 4 characters.</p>}
        </form>
      </Shell>
    );
  }

  return <BriefBody brief={brief} />;
}

/* ------------------------------------------------------------------ shell */

function Shell({ children }) {
  return (
    <div className="rb">
      <div className="rb-bar">
        <span className="rb-bar-title">Emergency Response Brief</span>
        <span className="rb-bar-cite">VenFlo · RA 9514</span>
      </div>
      <div className="rb-page">{children}</div>
    </div>
  );
}

function LoadingBrief() {
  return (
    <div aria-busy="true" aria-label="Loading the response brief">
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

  const name = venue.venue_name || venue.project_name;
  useEffect(() => {
    document.title = `${name} — Emergency Response Brief`;
  }, [name]);

  /* Exits are lettered clockwise from the top wall, the way you would walk
     the room, so the key on the drawing has an order a person can follow. */
  const keyed = keyExits(exits);
  const undersized = keyed.filter((e) => !e.meets_min_width);
  const criticals = (compliance.violations || []).filter((v) => v.Vltn_Severity === 'critical');

  const hazards = [];
  if (exits.length === 0) hazards.push('No egress doors are recorded for this venue.');
  if (occupancy.over_capacity) {
    hazards.push(`Expected occupancy of ${occupancy.expected} is over the code maximum of ${occupancy.code_maximum} for this floor area.`);
  }
  for (const e of undersized) {
    hazards.push(`Exit ${e.key} (${e.wall} wall) is ${e.width_m} m wide — below the code minimum.`);
  }
  for (const v of criticals) hazards.push(v.Vltn_Description);

  const neverChecked = !compliance.last_checked_at;
  const verified = neverChecked
    ? 'No compliance check has ever been run for this venue.'
    : `Compliance last verified ${ago(compliance.last_checked_at)}.`;

  const tone = hazards.length ? 'alarm' : neverChecked ? 'unknown' : 'clear';
  const heading = hazards.length
    ? `${hazards.length} hazard${hazards.length === 1 ? '' : 's'} on file`
    : neverChecked
      ? 'Not verified'
      : 'No hazards on file';

  return (
    <Shell>
      {/* The venue comes first in the document so the heading order is sound
          and a screen reader says where you are before what is wrong; CSS
          order puts the verdict on top, where a glance lands. */}
      <div className="rb-lede">
        <div className="rb-venue">
          <h1>{name}</h1>
          <p className="rb-venue-meta">
            {venue.width_m} × {venue.height_m} m · {venue.floor_area_sqm} m²
            {venue.event_date && ` · event ${isoDate(venue.event_date)}`}
          </p>
        </div>

        <div className={`rb-verdict rb-verdict--${tone}`}>
          {tone === 'alarm' ? <MarkAlarm className="rb-verdict-mark" />
            : tone === 'clear' ? <MarkClear className="rb-verdict-mark" />
              : <MarkUnknown className="rb-verdict-mark" />}
          <span>
            <h2 className="rb-verdict-head">{heading}</h2>
            <span className="rb-verdict-sub">{verified}</span>
          </span>
        </div>
      </div>

      {hazards.length > 0 && (
        <ul className="rb-hazards">
          {hazards.map((h, i) => (
            <li key={h}>
              <b>{String(i + 1).padStart(2, '0')}</b>
              <span>{h}</span>
            </li>
          ))}
        </ul>
      )}

      <dl className="rb-figures">
        <Figure
          label="Occupants"
          value={occupancy.expected ?? '—'}
          sub={occupancy.code_maximum ? `code max ${occupancy.code_maximum}` : 'no maximum on file'}
          tone={occupancy.over_capacity ? 'alarm' : 'normal'}
        />
        <Figure
          label="Exits"
          value={exits.length}
          sub={exits.length === 0 ? 'none recorded'
            : undersized.length ? `${undersized.length} below code width`
              : 'all meet code width'}
          tone={exits.length === 0 || undersized.length ? 'alarm' : 'safe'}
        />
        <Figure
          label="Evac. time"
          value={evacuation.has_simulation ? (evacuation.rset_display ?? '—') : '—'}
          sub={evacuation.has_simulation ? 'modelled RSET' : 'not simulated'}
          tone="normal"
        />
      </dl>

      <section className="rb-card">
        <span className="rb-label">Floor plan</span>
        <FloorPlan
          venue={venue}
          exits={keyed}
          layout={layout}
          bottleneck={evacuation.bottleneck}
          violations={criticals}
        />
        <div className="rb-legend">
          <span><i style={{ background: SAFE }} />Egress door</span>
          <span><i style={{ background: DANGER }} />Below code width</span>
          <span><i style={{ background: WINDOW }} />Window</span>
          {evacuation.bottleneck?.cell && (
            <span><i className="dot" style={{ background: WARN }} />Congestion</span>
          )}
          {criticals.length > 0 && (
            <span><i className="dot" style={{ background: DANGER }} />Violation</span>
          )}
        </div>
      </section>

      <section className="rb-card">
        <span className="rb-label">Egress doors</span>
        {keyed.length === 0 ? (
          <p className="rb-empty">
            No egress doors are recorded for this venue. Treat the layout as unverified and locate
            exits on site.
          </p>
        ) : (
          keyed.map((e) => (
            <div key={e.id} className={`rb-exit${e.meets_min_width ? '' : ' rb-exit--bad'}`}>
              <span className={`rb-key${e.meets_min_width ? '' : ' rb-key--bad'}`}>{e.key}</span>
              <span className="rb-exit-body">
                <span className="rb-exit-name">{cap(e.wall)} wall · {cap(e.type)}</span>
                <span className="rb-exit-meta">at {e.x} m, {e.y} m</span>
              </span>
              <span className="rb-exit-width">
                <b>{e.width_m} m</b>
                <span>{e.meets_min_width ? 'meets code' : 'undersized'}</span>
              </span>
            </div>
          ))
        )}
      </section>

      <section className="rb-card">
        <span className="rb-label">Evacuation model</span>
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
      </section>

      <footer className="rb-foot">
        <p>
          {verified}
          {compliance.safety_score != null && ` Safety score ${Math.round(compliance.safety_score)}%.`}
          {compliance.unresolved_total > 0 && ` ${compliance.unresolved_total} unresolved finding${compliance.unresolved_total === 1 ? '' : 's'} in total.`}
        </p>
          <p>View-only. Generated {formatDateTime(brief.generated_at)}.</p>
      </footer>
    </Shell>
  );
}

/* ------------------------------------------------------------- floor plan */

function FloorPlan({ venue, exits, layout, bottleneck, violations }) {
  const wrapRef = useRef(null);
  const [boxWidth, setBoxWidth] = useState(320);

  useEffect(() => {
    const measure = () => {
      if (wrapRef.current) setBoxWidth(wrapRef.current.offsetWidth);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const W = venue.width_m || 20;
  const H = venue.height_m || 15;
  const pad = 20;
  const foot = 20;                       /* room for the scale note */

  // Fit both ways: a deep room used to run off the bottom of the phone,
  // which is the one direction you cannot scroll away from at a glance.
  const scale = Math.max(1, Math.min((boxWidth - pad * 2) / W, 380 / H));
  const planW = W * scale;
  const planH = H * scale;
  const ox = (boxWidth - planW) / 2;
  const stageH = planH + pad * 2 + foot;

  const px = (m) => ox + m * scale;
  const py = (m) => pad + m * scale;

  const windows = (layout.windows || []).map((w) => ({ ...w, ...wallCenter(w, W, H) }));

  return (
    <div ref={wrapRef} className="rb-plan">
      <Stage width={boxWidth} height={stageH}>
        <Layer listening={false}>
          <Rect x={ox} y={pad} width={planW} height={planH}
                fill="#1A2029" stroke="#465471" strokeWidth={2} />

          {/* Furniture — muted, for orientation. Labelled where it fits,
              because "the stage is blocking the north exit" only helps if
              you can tell which block is the stage. */}
          {(layout.placements || []).map((p) => {
            const w = (p.w || 1) * scale;
            const h = (p.h || 1) * scale;
            return (
              <Group key={p.id} x={px(p.x)} y={py(p.y)}>
                {/* Turned about its centre, as the planner drew it — a
                    responder reading the plan needs the same shape. */}
                <Group x={w / 2} y={h / 2} offsetX={w / 2} offsetY={h / 2}
                       rotation={p.rotation || 0}>
                  <Rect width={w} height={h}
                        fill="#28303E" stroke="#39445A" strokeWidth={1} cornerRadius={2} />
                </Group>
              </Group>
            );
          })}
          {(layout.placements || []).map((p) => {
            const w = (p.w || 1) * scale;
            const h = (p.h || 1) * scale;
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

          {/* Windows — secondary openings, drawn thin so they never read as
              a way out. */}
          {windows.map((w) => {
            const half = ((w.width || 1) * scale) / 2;
            const horizontal = w.wall === 'top' || w.wall === 'bottom';
            const cx = px(w.x);
            const cy = py(w.y);
            return (
              <Line key={w.id}
                    points={horizontal ? [cx - half, cy, cx + half, cy] : [cx, cy - half, cx, cy + half]}
                    stroke={WINDOW} strokeWidth={3} />
            );
          })}

          {/* Egress doors. Undersized ones are dashed as well as red, so the
              difference survives a colour-blind reader and a bad screen. */}
          {exits.map((e) => {
            const half = ((e.width_m || 1) * scale) / 2;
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
                     fill={e.meets_min_width ? '#06210F' : '#2A0505'} />
            );
          })}

          {bottleneck?.cell && (
            <>
              <Circle x={px(bottleneck.cell[0])} y={py(bottleneck.cell[1])}
                      radius={15} fill={WARN} opacity={0.3} />
              <Circle x={px(bottleneck.cell[0])} y={py(bottleneck.cell[1])}
                      radius={5} fill={WARN} />
            </>
          )}

          {violations.map((v) =>
            v.Vltn_X == null || v.Vltn_Y == null ? null : (
              <Circle key={v.Vltn_ID} x={px(v.Vltn_X)} y={py(v.Vltn_Y)}
                      radius={6} fill={DANGER} stroke="#0A0C10" strokeWidth={2} />
            )
          )}

          <KText x={ox} y={pad + planH + 7} width={planW} align="center"
                 text={`${W} m across · ${H} m deep`}
                 fontSize={10.5} fontFamily="IBM Plex Mono, monospace" fill="#8A93A3" />
        </Layer>
      </Stage>
    </div>
  );
}

/* ----------------------------------------------------------------- atoms */

function Figure({ label, value, sub, tone = 'normal' }) {
  return (
    <div className={`rb-figure${tone === 'alarm' ? ' rb-figure--alarm' : tone === 'safe' ? ' rb-figure--safe' : ''}`}>
      <dt>{label}</dt>
      <dd className="rb-figure-value">{value}</dd>
      {sub && <dd className="rb-figure-sub">{sub}</dd>}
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

/* ------------------------------------------------------------------ marks */

function MarkAlarm({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.2 22 20.5H2L12 3.2Z" stroke={DANGER} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 9.6v4.6" stroke={DANGER} strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="17.4" r="1.15" fill={DANGER} />
    </svg>
  );
}

function MarkClear({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" stroke={SAFE} strokeWidth="1.8" />
      <path d="M7.6 12.3 10.7 15.4 16.5 9" stroke={SAFE} strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MarkUnknown({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" stroke={WARN} strokeWidth="1.8" />
      <path d="M12 7.2v5.3l3.3 2" stroke={WARN} strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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
