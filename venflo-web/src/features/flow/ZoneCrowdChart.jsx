import { CHART_LAYOUT, formatSeconds, zoneLabel, zoneSeries } from './heat';

/**
 * Occupancy of a single zone over the run.
 *
 * Opened from the bottleneck marker: the map says *where* the crowd packed, this
 * says *when* it happened and for how long, which is what a planner needs to
 * decide whether to move an asset or re-time an activity.
 */
export default function ZoneCrowdChart({ perMinute, zone }) {
  const series = zoneSeries(perMinute, zone);
  const { l: plotL, r: plotR, t: plotT, b: plotB } = CHART_LAYOUT;

  if (!series) {
    return (
      <div className="rounded-lg bg-venflo-bg p-3 text-xs text-venflo-text-soft">
        This run has no per-zone time series for the {zoneLabel(zone) || zone} zone.
      </div>
    );
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <div className="text-xs font-bold text-venflo-text">
          {zoneLabel(zone) || zone} crowding over time
        </div>
        <div className="text-[10.5px] font-bold text-venflo-red bg-venflo-red-tint px-[7px] py-[3px] rounded-xl">
          Peak {series.peak.value} @ {formatSeconds(series.peak.t)}
        </div>
      </div>
      <svg viewBox={`0 0 ${CHART_LAYOUT.w} ${CHART_LAYOUT.h}`} width="100%" height="140"
        role="img" aria-label={`${zoneLabel(zone) || zone} zone occupancy over the run`}>
        <line x1={plotL} y1={plotT} x2={plotL} y2={plotB} stroke="#E2E5EE" strokeWidth="1" />
        <line x1={plotL} y1={plotB} x2={plotR} y2={plotB} stroke="#E2E5EE" strokeWidth="1" />
        <line x1={plotL} y1={(plotB + plotT) / 2} x2={plotR} y2={(plotB + plotT) / 2}
          stroke="#E2E5EE" strokeWidth="1" strokeDasharray="3 3" />
        <text x={plotL - 5} y={plotT + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">{series.max}</text>
        <text x={plotL - 5} y={(plotB + plotT) / 2 + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">
          {Math.round(series.max / 2)}
        </text>
        <text x={plotL - 5} y={plotB + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">0</text>
        <path d={series.areaPath} fill="rgba(211,59,59,0.10)" />
        <polyline points={series.polyline} fill="none" stroke="#D33B3B" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={series.peak.x} cy={series.peak.y} r="3.5" fill="#D33B3B" />
        <text x={plotL} y="135" fontSize="9" fill="#6B7280" fontWeight="600">0s</text>
        <text x={plotR} y="135" fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">
          {formatSeconds(series.durationSeconds)}
        </text>
      </svg>
      <p className="text-[11px] leading-relaxed text-venflo-text-soft">
        Crowded for {series.occupiedShare}% of the run. Captured from this run's recording, so it
        describes the layout as it stood then.
      </p>
    </div>
  );
}
