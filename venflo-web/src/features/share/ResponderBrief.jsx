import { useEffect, useState, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Stage, Layer, Rect, Line, Circle, Text as KText } from 'react-konva';
import { shareApi } from '../../api/endpoints';

/**
 * Emergency Response Brief — public, unauthenticated.
 *
 * Reached by scanning a QR code at the venue entrance. The audience is a fire
 * marshal, security officer or responding BFP unit standing in a doorway on a
 * phone, possibly in poor light and in a hurry. Design consequences:
 *
 *   - the three numbers that drive a decision (occupant load, exits, RSET)
 *     come first, at a size readable at arm's length
 *   - the floor plan is oriented and labelled, with exits in green and
 *     hazards in red; no legend-hunting
 *   - no login, no account, no app install
 *   - nothing is shown that the system did not actually compute
 */

const DANGER = '#D33B3B';
const SAFE = '#1F9D55';
const WARN = '#E8A317';
const INK = '#0F1218';

export default function ResponderBrief() {
  const { token } = useParams();

  const [phase, setPhase] = useState('loading');   // loading | passcode | ready | error
  const [requiresPasscode, setRequiresPasscode] = useState(false);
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
        setRequiresPasscode(meta.requires_passcode);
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

  if (phase === 'loading') {
    return <Shell><p className="text-center text-white/60 py-16">Loading brief…</p></Shell>;
  }

  if (phase === 'error') {
    return (
      <Shell>
        <div className="rounded-xl border border-white/15 bg-white/5 p-6 text-center">
          <p className="text-3xl mb-2">⛔</p>
          <h1 className="text-lg font-bold text-white">Link unavailable</h1>
          <p className="mt-1 text-sm text-white/60">{error}</p>
          <p className="mt-4 text-xs text-white/40">
            The venue may have revoked this code. Ask the event organiser for a current one.
          </p>
        </div>
      </Shell>
    );
  }

  if (phase === 'passcode') {
    return (
      <Shell>
        <form onSubmit={unlock} className="rounded-xl border border-white/15 bg-white/5 p-6">
          <h1 className="text-lg font-bold text-white">Enter venue passcode</h1>
          <p className="mt-1 text-sm text-white/60">
            This emergency brief is protected. The organiser or venue staff can provide the code.
          </p>
          <label htmlFor="passcode" className="mt-5 block text-xs font-bold uppercase tracking-wider text-white/50">
            Passcode
          </label>
          <input
            id="passcode"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-white/20 bg-black/30 px-4 py-3 text-center text-2xl tracking-[0.4em] text-white outline-none focus:border-white/50"
          />
          {error && <p className="mt-3 text-sm font-semibold text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={submitting || passcode.length < 4}
            className="mt-5 w-full rounded-lg bg-white px-4 py-3 text-sm font-bold text-black disabled:opacity-40"
          >
            {submitting ? 'Checking…' : 'Open brief'}
          </button>
        </form>
      </Shell>
    );
  }

  return <BriefBody brief={brief} requiresPasscode={requiresPasscode} />;
}

/* ------------------------------------------------------------------ shell */

function Shell({ children }) {
  return (
    <div className="min-h-screen bg-[#0F1218] px-4 py-6">
      <div className="mx-auto max-w-lg">
        <header className="mb-5 flex items-center gap-2">
          <span className="text-lg">🚨</span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">
              Emergency Response Brief
            </p>
            <p className="text-[11px] text-white/30">VenFlo · RA 9514</p>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- body */

function BriefBody({ brief }) {
  const { venue, occupancy, exits, evacuation, compliance, layout } = brief;
  const criticals = (compliance.violations || []).filter((v) => v.Vltn_Severity === 'critical');
  const undersizedExits = exits.filter((e) => !e.meets_min_width);

  return (
    <Shell>
      {/* Venue identity */}
      <div className="mb-4">
        <h1 className="text-xl font-bold leading-tight text-white">{venue.venue_name || venue.project_name}</h1>
        <p className="text-sm text-white/50">
          {venue.width_m} × {venue.height_m} m · {venue.floor_area_sqm} m²
        </p>
      </div>

      {/* Top-line alerts — only when there is something to act on */}
      {(occupancy.over_capacity || undersizedExits.length > 0 || criticals.length > 0) && (
        <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-red-300">Hazards on file</p>
          <ul className="mt-2 space-y-1.5 text-sm text-red-100">
            {occupancy.over_capacity && (
              <li>• Expected occupancy {occupancy.expected} exceeds code maximum {occupancy.code_maximum}.</li>
            )}
            {undersizedExits.map((e) => (
              <li key={e.id}>• {cap(e.wall)} {e.type} is {e.width_m} m — below the {0.91} m minimum.</li>
            ))}
            {criticals.slice(0, 4).map((v) => (
              <li key={v.Vltn_ID}>• {v.Vltn_Description}</li>
            ))}
          </ul>
        </div>
      )}

      {/* The three decision numbers */}
      <div className="mb-4 grid grid-cols-3 gap-2.5">
        <Stat label="Occupants" value={occupancy.expected ?? '—'}
              sub={occupancy.code_maximum ? `max ${occupancy.code_maximum}` : null}
              tone={occupancy.over_capacity ? 'danger' : 'normal'} />
        <Stat label="Exits" value={exits.length}
              sub={undersizedExits.length ? `${undersizedExits.length} undersized` : 'all compliant'}
              tone={undersizedExits.length ? 'danger' : 'safe'} />
        <Stat label="Evac. time"
              value={evacuation.has_simulation ? (evacuation.rset_display ?? '—') : '—'}
              sub={evacuation.has_simulation ? 'modelled RSET' : 'not simulated'}
              tone="normal" />
      </div>

      {/* Floor plan */}
      <section className="mb-4 rounded-xl border border-white/12 bg-white/5 p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/45">Floor plan</p>
        <FloorPlan venue={venue} exits={exits} layout={layout}
                   bottleneck={evacuation.bottleneck} violations={criticals} />
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/50">
          <Legend color={SAFE} label="Exit" />
          <Legend color={DANGER} label="Violation" />
          <Legend color={WARN} label="Congestion point" />
        </div>
      </section>

      {/* Evacuation detail */}
      {evacuation.has_simulation ? (
        <section className="mb-4 rounded-xl border border-white/12 bg-white/5 p-4">
          <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-white/45">
            Evacuation model
          </p>
          <Row label="Full egress time (RSET)" value={evacuation.rset_display ?? 'not reached'} />
          <Row label="Scenario" value={evacuation.phase ?? '—'} />
          <Row label="Reached an exit" value={pct(evacuation.crowd_reach_percent)} />
          <Row label="Peak crowd at one point" value={evacuation.max_crowd_count ?? '—'} />
          <Row label="Mean distance to nearest exit"
               value={evacuation.avg_distance_to_exit_m != null ? `${evacuation.avg_distance_to_exit_m} m` : '—'} />
          {evacuation.bottleneck && (
            <Row label="Congestion forms at"
                 value={`${evacuation.bottleneck.zone ?? 'unknown'} zone (${evacuation.bottleneck.cell?.[0]}, ${evacuation.bottleneck.cell?.[1]} m)`} />
          )}
          <p className="mt-3 border-t border-white/10 pt-2.5 text-[11px] leading-relaxed text-white/40">
            Modelled with an agent-based Social Force Model. {evacuation.aset_excluded_reason}
          </p>
        </section>
      ) : (
        <section className="mb-4 rounded-xl border border-white/12 bg-white/5 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">Evacuation model</p>
          <p className="mt-1.5 text-sm text-white/60">{evacuation.note}</p>
        </section>
      )}

      {/* Exit inventory */}
      <section className="mb-4 rounded-xl border border-white/12 bg-white/5 p-4">
        <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-white/45">Exits</p>
        {exits.length === 0 && <p className="text-sm text-red-300">No egress doors recorded for this venue.</p>}
        {exits.map((e) => (
          <div key={e.id} className="flex items-center justify-between border-b border-white/8 py-2 last:border-b-0">
            <div>
              <p className="text-sm font-semibold text-white">{cap(e.wall)} {e.type}</p>
              <p className="text-[11px] text-white/45">at ({e.x} m, {e.y} m)</p>
            </div>
            <span className={`text-sm font-bold ${e.meets_min_width ? 'text-green-400' : 'text-red-400'}`}>
              {e.width_m} m
            </span>
          </div>
        ))}
      </section>

      <footer className="pb-8 pt-1 text-center">
        <p className="text-[11px] text-white/35">
          Compliance last verified{' '}
          {compliance.last_checked_at
            ? new Date(compliance.last_checked_at).toLocaleString()
            : 'never'}
          {compliance.safety_score != null && ` · score ${Math.round(compliance.safety_score)}%`}
        </p>
        <p className="mt-1 text-[11px] text-white/25">
          View-only. Generated {new Date(brief.generated_at).toLocaleString()}.
        </p>
      </footer>
    </Shell>
  );
}

/* ------------------------------------------------------------- floor plan */

function FloorPlan({ venue, exits, layout, bottleneck, violations }) {
  const wrapRef = useRef(null);
  const [boxWidth, setBoxWidth] = useState(320);

  // Fit the room to whatever width the phone gives us.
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
  const pad = 14;
  const scale = Math.max(1, (boxWidth - pad * 2) / W);
  const stageH = H * scale + pad * 2;
  const px = (m) => pad + m * scale;

  return (
    <div ref={wrapRef} className="w-full overflow-hidden rounded-lg bg-[#161B24]">
      <Stage width={boxWidth} height={stageH}>
        <Layer>
          {/* Room shell */}
          <Rect x={pad} y={pad} width={W * scale} height={H * scale}
                fill="#1E2531" stroke="#39445A" strokeWidth={2} />

          {/* Furniture — muted, for orientation only */}
          {(layout.placements || []).map((p) => (
            <Rect key={p.id} x={px(p.x)} y={px(p.y)}
                  width={(p.w || 1) * scale} height={(p.h || 1) * scale}
                  fill="#2C3547" cornerRadius={2} />
          ))}

          {/* Exits — thick green strokes on the wall, impossible to miss */}
          {exits.map((e) => {
            const half = ((e.width_m || 1) * scale) / 2;
            const horizontal = e.wall === 'top' || e.wall === 'bottom';
            const cx = px(e.x);
            const cy = px(e.y);
            const pts = horizontal
              ? [cx - half, cy, cx + half, cy]
              : [cx, cy - half, cx, cy + half];
            return (
              <Line key={e.id} points={pts}
                    stroke={e.meets_min_width ? SAFE : DANGER}
                    strokeWidth={7} lineCap="round" />
            );
          })}

          {/* Predicted congestion point */}
          {bottleneck?.cell && (
            <>
              <Circle x={px(bottleneck.cell[0])} y={px(bottleneck.cell[1])}
                      radius={13} fill={WARN} opacity={0.28} />
              <Circle x={px(bottleneck.cell[0])} y={px(bottleneck.cell[1])}
                      radius={5} fill={WARN} />
            </>
          )}

          {/* Unresolved critical violations */}
          {violations.map((v) =>
            v.Vltn_X == null || v.Vltn_Y == null ? null : (
              <Circle key={v.Vltn_ID} x={px(v.Vltn_X)} y={px(v.Vltn_Y)}
                      radius={6} fill={DANGER} stroke="#fff" strokeWidth={1.5} />
            )
          )}

          {/* Scale reference */}
          <KText x={pad} y={stageH - pad + 1} text={`${W} m wide`}
                 fontSize={10} fill="#6B7690" />
        </Layer>
      </Stage>
    </div>
  );
}

/* ----------------------------------------------------------------- atoms */

function Stat({ label, value, sub, tone = 'normal' }) {
  const color = tone === 'danger' ? DANGER : tone === 'safe' ? SAFE : '#FFFFFF';
  return (
    <div className="rounded-xl border border-white/12 bg-white/5 px-3 py-3 text-center">
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      <p className="mt-1 text-2xl font-bold leading-none" style={{ color }}>{value}</p>
      {sub && <p className="mt-1 text-[10px] text-white/40">{sub}</p>}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-white/8 py-1.5 last:border-b-0">
      <span className="text-[12.5px] text-white/55">{label}</span>
      <span className="text-[13px] font-semibold text-white text-right">{value}</span>
    </div>
  );
}

function Legend({ color, label }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const pct = (v) => (v == null ? '—' : `${v}%`);
