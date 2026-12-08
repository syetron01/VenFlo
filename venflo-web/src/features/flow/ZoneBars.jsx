import { zoneLabel } from './heat';

const ZONE_COLORS = {
  food: 'bg-venflo-accent',
  comfort: 'bg-venflo-blue',
  booth: 'bg-violet-500',
  stage: 'bg-amber-500',
  registration: 'bg-venflo-green',
  exit: 'bg-venflo-red',
};
const ZONE_COLOR_FALLBACK = 'bg-venflo-gray-500';

const ACTIVITY_ZONES = ['comfort', 'registration', 'food', 'stage', 'booth'];

function observedZonePeaks(perMinute = [], agentCount = 0) {
  if (!Array.isArray(perMinute) || !perMinute.length) return {};
  const peaks = {};
  for (const snap of perMinute) {
    const zones = snap?.zones || {};
    for (const [z, count] of Object.entries(zones)) {
      const val = Number(count || 0);
      if (val > (peaks[z] || 0)) peaks[z] = val;
    }
  }
  const denom = agentCount > 0 ? agentCount : Object.values(peaks).reduce((s, v) => s + v, 0);
  if (!denom) return {};
  const dist = {};
  for (const [z, peak] of Object.entries(peaks)) {
    if (peak > 0) dist[z] = Math.round((peak / denom) * 100);
  }
  return dist;
}

export default function ZoneBars({
  zoneDist,
  agentCount = 0,
  perMinute = [],
  zoneAssets = null,
  zoneSources = null,
  zoneAnchors = null,
}) {
  const configured = Boolean(zoneDist && Object.keys(zoneDist).length > 0);
  const rawObserved = observedZonePeaks(perMinute, agentCount);
  const hasProvenance = Boolean(
    (zoneAssets && Object.keys(zoneAssets).length > 0) ||
    (zoneSources && Object.keys(zoneSources).length > 0)
  );

  const isZonePlaced = (z) => {
    if (!hasProvenance) return true;
    if (z === 'exit') {
      if (Array.isArray(zoneAnchors?.exits)) return zoneAnchors.exits.length > 0;
      return configured ? (zoneDist.exit ?? 0) > 0 : (rawObserved.exit ?? 0) > 0;
    }
    return Boolean((zoneAssets?.[z] && zoneAssets[z].length > 0) || zoneSources?.[z] === 'override');
  };

  let effectiveDist = {};
  if (configured) {
    for (const [z, val] of Object.entries(zoneDist)) {
      if (isZonePlaced(z)) effectiveDist[z] = val;
    }
  } else if (hasProvenance) {
    for (const [z, val] of Object.entries(rawObserved)) {
      if (isZonePlaced(z)) effectiveDist[z] = val;
    }
    for (const z of [...ACTIVITY_ZONES, 'exit']) {
      if (!(z in effectiveDist) && isZonePlaced(z)) {
        effectiveDist[z] = 0;
      }
    }
  } else {
    effectiveDist = rawObserved;
  }

  const keys = Object.keys(effectiveDist || {});

  return (
    <div>
      <div className="flex items-center justify-between mb-2.5">
        <div className="text-xs font-bold text-venflo-text">% of Crowd per Area</div>
        <div className="text-[10.5px] font-bold bg-venflo-navy-tint text-venflo-blue px-[7px] py-[3px] rounded-xl">{agentCount} total</div>
      </div>
      {keys.length === 0 && hasProvenance && (
        <p className="text-[11px] text-venflo-text-soft bg-venflo-bg rounded-lg px-2.5 py-2 mb-2">
          No placed activity areas or exits for this layout.
        </p>
      )}
      {keys.map((z) => {
        const color = ZONE_COLORS[z] || ZONE_COLOR_FALLBACK;
        return (
          <div key={z} className="flex flex-col gap-[5px] mb-3">
            <div className="flex items-center justify-between text-[11.5px]">
              <div className="flex items-center gap-[7px] font-semibold text-venflo-text">
                <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${color}`} />{zoneLabel(z)}
              </div>
              <div className="font-bold text-venflo-text">{Math.round(effectiveDist?.[z] || 0)}%</div>
            </div>
            <div className="h-[7px] bg-venflo-bg rounded overflow-hidden">
              <div className={`h-full rounded ${color}`} style={{ width: `${Math.min(100, effectiveDist?.[z] || 0)}%` }} />
            </div>
          </div>
        );
      })}
      <p className="text-[10px] text-venflo-text-soft leading-relaxed mt-1.5">
        {configured
          ? 'Zone distribution configured for this run (crowd split at spawn).'
          : 'Peak observed share near each placed area during the simulation.'}
      </p>
    </div>
  );
}
