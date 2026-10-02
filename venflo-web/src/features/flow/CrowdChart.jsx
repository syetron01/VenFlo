import { CHART_LAYOUT, crowdSeries, formatSeconds } from './heat';

export default function CrowdChart({ perMinute }) {
  const { chartPoints, peakPoint, polyline, areaPath, maxActive } = crowdSeries(perMinute);
  const { l: plotL, r: plotR, t: plotT, b: plotB } = CHART_LAYOUT;

  if (chartPoints.length === 0) {
    return (
      <div className="text-xs text-venflo-text-soft bg-venflo-bg rounded-lg p-3">
        No time-series data for this run.
      </div>
    );
  }

  return (
    <svg viewBox="0 0 280 150" width="100%" height="140">
      <line x1={plotL} y1={plotT} x2={plotL} y2={plotB} stroke="#E2E5EE" strokeWidth="1" />
      <line x1={plotL} y1={plotB} x2={plotR} y2={plotB} stroke="#E2E5EE" strokeWidth="1" />
      <line x1={plotL} y1={(plotB + plotT) / 2} x2={plotR} y2={(plotB + plotT) / 2} stroke="#E2E5EE" strokeWidth="1" strokeDasharray="3 3" />
      <text x={plotL - 5} y={plotT + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">{maxActive}</text>
      <text x={plotL - 5} y={(plotB + plotT) / 2 + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">{Math.round(maxActive / 2)}</text>
      <text x={plotL - 5} y={plotB + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">0</text>
      <path d={areaPath} fill="rgba(26,43,109,0.10)" />
      <polyline points={polyline} fill="none" stroke="#1A2B6D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {peakPoint && <circle cx={peakPoint.x} cy={peakPoint.y} r="3.5" fill="#D33B3B" />}
      <text x={plotL} y="135" fontSize="9" fill="#6B7280" fontWeight="600">0s</text>
      {chartPoints.length > 2 && (
        <text x={(plotL + plotR) / 2} y="135" fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="middle">
          {formatSeconds(chartPoints[Math.floor(chartPoints.length / 2)].t)}
        </text>
      )}
      <text x={plotR} y="135" fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">
        {formatSeconds(chartPoints[chartPoints.length - 1].t)}
      </text>
    </svg>
  );
}
