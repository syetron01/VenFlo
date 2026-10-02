import { formatSeconds } from './heat';

export default function RunStatsCards({ report, agentCount = 0 }) {
  if (!report) {
    return (
      <div className="text-xs text-venflo-text-soft bg-venflo-bg rounded-lg p-3">
        No analytics for this run yet.
      </div>
    );
  }

  const reachedCount = report.Far_CrowdReachPercent != null
    ? Math.round((report.Far_CrowdReachPercent / 100) * agentCount)
    : null;
  const density = report.Far_MaxCrowdCount != null && agentCount > 0
    ? report.Far_MaxCrowdCount / agentCount
    : null;
  const rset = report.Far_Rset ?? null;
  const aset = report.Far_Aset ?? null;

  return (
    <>
      <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
        <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#1A2B6D" strokeWidth="1.7"/><path d="M12 7v5l3.5 2" stroke="#1A2B6D" strokeWidth="1.7" strokeLinecap="round"/></svg>
        </div>
        <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Avg. Time to Reach Zone</div>
        <div className="text-xl font-bold text-venflo-text">{formatSeconds(report.Far_AvgTimeToZone)}</div>
        <div className="text-[11px] text-venflo-text-soft leading-relaxed">Mean arrival time of the crowd that reached its zone</div>
      </div>

      <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
        <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M12 2l8 4.5v9L12 20l-8-4.5v-9L12 2z" stroke="#1A2B6D" strokeWidth="1.6" strokeLinejoin="round"/></svg>
        </div>
        <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">% of Crowd That Reached Zone</div>
        <div className="text-xl font-bold text-venflo-text">{report.Far_CrowdReachPercent != null ? `${report.Far_CrowdReachPercent}%` : '—'}</div>
        <div className={`text-[11px] leading-relaxed ${(report.Far_CrowdReachPercent ?? 0) >= 80 ? 'text-venflo-green font-semibold' : 'text-venflo-red font-semibold'}`}>
          {reachedCount != null ? `${reachedCount} of ${agentCount} attendees` : 'No arrival data'}
        </div>
      </div>

      <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
        <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3" stroke="#1A2B6D" strokeWidth="1.6"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="#1A2B6D" strokeWidth="1.6" strokeLinecap="round"/><circle cx="17" cy="9" r="2.4" stroke="#1A2B6D" strokeWidth="1.4"/><path d="M15.5 20c0-2.6 1.6-4.8 3.9-5.6" stroke="#1A2B6D" strokeWidth="1.4" strokeLinecap="round"/></svg>
        </div>
        <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Max Crowd Count (Single Zone)</div>
        <div className="text-xl font-bold text-venflo-text">{report.Far_MaxCrowdCount ?? '—'}</div>
        <div className={`text-[11px] leading-relaxed ${density != null && density > 0.5 ? 'text-venflo-red font-semibold' : 'text-venflo-green font-semibold'}`}>
          {density != null
            ? `${Math.round(density * 100)}% of the crowd in one zone ${density > 0.5 ? '— above comfortable density' : '— within comfortable density'}`
            : 'No crowd data'}
        </div>
      </div>

      <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
        <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12h13M13 6l6 6-6 6" stroke="#1A2B6D" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </div>
        <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Distance to Nearest Exit</div>
        <div className="text-xl font-bold text-venflo-text">{report.Far_NearestExitDist != null ? `${report.Far_NearestExitDist} m` : '—'}</div>
        <div className="text-[11px] text-venflo-text-soft leading-relaxed">Average straight-line distance from spawn to nearest exit</div>
      </div>

      <div className={`border rounded-lg p-3 flex flex-col gap-[5px] ${rset == null ? 'border-venflo-border' : rset < aset ? 'border-venflo-green/40 bg-venflo-green-tint' : 'border-venflo-red/40 bg-venflo-red-tint'}`}>
        <div className="flex items-center justify-between mb-0.5">
          <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Evacuation — RSET vs ASET</div>
          {rset != null && (
            <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full ${rset < aset ? 'bg-venflo-green text-white' : 'bg-venflo-red text-white'}`}>
              {rset < aset ? 'PASS' : 'AT RISK'}
            </span>
          )}
        </div>
        <div className="text-xl font-bold text-venflo-text">
          {rset != null ? `${formatSeconds(rset)} vs ${formatSeconds(aset)}` : '—'}
        </div>
        <div className="text-[11px] leading-relaxed text-venflo-text-soft">
          {rset != null
            ? `${rset < aset ? 'All occupants evacuated within the available safe egress time.' : 'Evacuation exceeds the available safe egress time — revise the layout.'}`
            : 'Run an Event Close simulation to compute the evacuation time.'}
        </div>
      </div>
    </>
  );
}
