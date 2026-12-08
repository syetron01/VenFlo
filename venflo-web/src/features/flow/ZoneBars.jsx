import { formatSeconds, zoneLabel } from './heat';

const ZONE_COLORS = {
  food: 'bg-venflo-accent',
  comfort: 'bg-venflo-blue',
  booth: 'bg-violet-500',
  stage: 'bg-amber-500',
  registration: 'bg-venflo-green',
  exit: 'bg-venflo-red',
};
const ZONE_COLOR_FALLBACK = 'bg-venflo-gray-500';
const CIRCULATION_COLOR = 'bg-venflo-gray-500';

/**
 * Time-weighted fallback for runs stored before `zone_shares` existed.
 *
 * Uses the same denominator basis as the server: walking crowd-time. The old
 * per-zone peak ÷ total occupants formula is deliberately gone — it took each
 * zone's maximum at a different instant and could sum past 100%.
 */
function legacyZoneShares(perMinute, zoneSources, phase) {
  const rows = (perMinute || [])
    .filter((row) => row?.zones && typeof row.zones === 'object')
    .map((row) => ({ ...row, t: Number(row.t) || 0 }))
    .sort((a, b) => a.t - b.t);
  if (rows.length === 0) return { rows: [], circulation: 0, approximate: true };

  const hasProvenance = Boolean(zoneSources && Object.keys(zoneSources).length);
  const includes = (zone) => {
    if (zone === 'exit') {
      if (phase === 'Evacuation') return true;
      if (phase) return false;
      return rows.some((row) => (Number(row.zones?.exit) || 0) > 0);
    }
    return !hasProvenance || zoneSources[zone] !== 'none';
  };

  const mass = {};
  const peaks = {};
  let totalMass = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const next = rows[i + 1]?.t;
    const previous = rows[i - 1]?.t;
    const dt = i === 0
      ? Math.max(1, (next ?? rows[i].t + 5) - rows[i].t)
      : Math.max(1, rows[i].t - previous);
    const zones = rows[i].zones || {};
    let zoneSum = 0;
    for (const [zone, raw] of Object.entries(zones)) {
      if (!includes(zone)) continue;
      const value = Math.max(0, Number(raw) || 0);
      zoneSum += value;
      if (!(zone in mass)) {
        mass[zone] = 0;
        peaks[zone] = { count: 0, t: null };
      }
      mass[zone] += value * dt;
      if (value > peaks[zone].count) peaks[zone] = { count: value, t: rows[i].t };
    }
    // A legacy snapshot could double-count overlapping zones or exit.
    // Clamp the row's population to the walking crowd it actually observed.
    totalMass += Math.max(zoneSum, Number(rows[i].active) || 0) * dt;
  }
  if (totalMass <= 0) return { rows: [], circulation: 0, approximate: true };

  const shares = Object.entries(mass)
    .filter(([, value]) => value > 0)
    .map(([zone, value]) => ({
      zone,
      share: (100 * value) / totalMass,
      peak: peaks[zone].count,
      peakT: peaks[zone].t,
      source: hasProvenance ? zoneSources[zone] : null,
      defaultPosition: hasProvenance && zoneSources[zone] === 'fallback',
    }))
    .sort((a, b) => b.share - a.share);
  const sum = shares.reduce((total, row) => total + row.share, 0);
  return {
    rows: shares,
    circulation: Math.max(0, 100 - sum),
    approximate: true,
  };
}

/** Largest-remainder rounding so the visible rows plus circulation total 100. */
function displayPercentages(rows, circulation) {
  const raw = [...rows.map((row) => Math.max(0, Number(row.share) || 0)), Math.max(0, Number(circulation) || 0)];
  const sum = raw.reduce((total, value) => total + value, 0);
  if (sum <= 0) return { values: raw.map(() => 0), circulation: 0 };
  const scale = 100 / sum;
  const scaled = raw.map((value) => value * scale);
  const values = scaled.map((value) => Math.floor(value));
  let remainder = 100 - values.reduce((total, value) => total + value, 0);
  const fractions = scaled
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  let cursor = 0;
  while (remainder > 0 && fractions.length > 0) {
    values[fractions[cursor % fractions.length].index] += 1;
    remainder -= 1;
    cursor += 1;
  }
  while (remainder < 0) {
    const largest = values
      .map((value, index) => ({ value, index }))
      .filter(({ value }) => value > 0)
      .sort((a, b) => b.value - a.value)[0];
    if (!largest) break;
    values[largest.index] -= 1;
    remainder += 1;
  }
  return { values: values.slice(0, rows.length), circulation: values[rows.length] };
}

function peakWalking(perMinute = []) {
  return (perMinute || []).reduce(
    (best, row) => Math.max(best, Number(row?.active) || 0),
    0,
  );
}

export default function ZoneBars({
  zoneShares = null,
  circulationSharePct = 0,
  agentCount = 0,
  perMinute = [],
  zoneSources = null,
  phase = null,
}) {
  const serverRows = Object.entries(zoneShares || {})
    .filter(([, value]) => value?.source !== 'none')
    .map(([zone, value]) => ({
      zone,
      share: Math.max(0, Number(value?.share_pct) || 0),
      peak: Number(value?.peak_count) || 0,
      peakT: value?.peak_t ?? null,
      source: value?.source || null,
      defaultPosition: Boolean(value?.default_position),
    }))
    .sort((a, b) => b.share - a.share);
  const hasServerShares = serverRows.length > 0;

  const legacy = hasServerShares ? null : legacyZoneShares(perMinute, zoneSources, phase);
  const rows = hasServerShares ? serverRows : legacy.rows;
  const circulation = hasServerShares ? Number(circulationSharePct) || 0 : legacy.circulation;
  const approximate = !hasServerShares && legacy.approximate;
  const totalMass = rows.reduce((total, row) => total + row.share, 0) + Math.max(0, circulation);
  const walkingPeak = peakWalking(perMinute);
  const display = displayPercentages(rows, circulation);

  return (
    <div>
      <div className="flex items-center justify-between mb-2.5">
        <div className="text-xs font-bold text-venflo-text">Walking Crowd-Time by Area</div>
        <div
          className="text-[10.5px] font-bold bg-venflo-navy-tint text-venflo-blue px-[7px] py-[3px] rounded-xl"
          title="Total simulated occupants. The bars share walking crowd-time, the same basis as the heat map."
        >
          {agentCount} occupants{walkingPeak ? ` · ${walkingPeak} walking at peak` : ''}
        </div>
      </div>

      {totalMass <= 0 ? (
        <p className="text-[11px] text-venflo-text-soft bg-venflo-bg rounded-lg px-2.5 py-2 mb-2">
          {rows.length === 0
            ? 'No walking crowd was recorded for this run.'
            : 'No walking crowd-time was recorded in these areas.'}
        </p>
      ) : (
        <>
          {rows.map((row, index) => {
            const color = ZONE_COLORS[row.zone] || ZONE_COLOR_FALLBACK;
            const percent = display.values[index] ?? 0;
            return (
              <div key={row.zone} className="flex flex-col gap-[5px] mb-3">
                <div className="flex items-center justify-between text-[11.5px]">
                  <div className="flex items-center gap-[7px] font-semibold text-venflo-text min-w-0">
                    <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${color}`} />
                    <span className="truncate">{zoneLabel(row.zone)}</span>
                    {row.defaultPosition && (
                      <span
                        className="shrink-0 rounded-full bg-venflo-bg px-1.5 py-0.5 text-[9px] font-bold text-venflo-text-soft"
                        title="This area is using the engine's default position; no asset anchors it."
                      >
                        default position
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-venflo-text tabular-nums">{percent}%</div>
                </div>
                <div className="h-[7px] bg-venflo-bg rounded overflow-hidden">
                  <div className={`h-full rounded ${color}`} style={{ width: `${Math.min(100, percent)}%` }} />
                </div>
                {row.peak > 0 && (
                  <div className="text-[10px] font-medium text-venflo-text-soft">
                    Peak {row.peak} at {formatSeconds(row.peakT)}
                  </div>
                )}
              </div>
            );
          })}

          {display.circulation > 0 && (
            <div className="flex flex-col gap-[5px] mb-3">
              <div className="flex items-center justify-between text-[11.5px]">
                <div className="flex items-center gap-[7px] font-semibold text-venflo-text">
                  <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${CIRCULATION_COLOR}`} />
                  Circulation / in transit
                </div>
                <div className="font-bold text-venflo-text tabular-nums">{display.circulation}%</div>
              </div>
              <div className="h-[7px] bg-venflo-bg rounded overflow-hidden">
                <div className={`h-full rounded ${CIRCULATION_COLOR}`} style={{ width: `${Math.min(100, display.circulation)}%` }} />
              </div>
            </div>
          )}
        </>
      )}

      <p className="text-[10px] text-venflo-text-soft leading-relaxed mt-1.5">
        {approximate
          ? 'Approximate — this legacy run has no zone-share payload; shares are time-weighted from its recorded snapshots.'
          : 'Share of walking crowd-time across the run — the same basis as the heat map. Heat colour is relative to the busiest cell.'}
      </p>
    </div>
  );
}
