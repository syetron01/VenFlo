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

export default function ZoneBars({ zoneDist, agentCount = 0 }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2.5">
        <div className="text-xs font-bold text-venflo-text">% of Crowd per Area</div>
        <div className="text-[10.5px] font-bold bg-venflo-navy-tint text-venflo-blue px-[7px] py-[3px] rounded-xl">{agentCount} total</div>
      </div>
      {Object.keys(zoneDist || {}).map((z) => {
        const color = ZONE_COLORS[z] || ZONE_COLOR_FALLBACK;
        return (
          <div key={z} className="flex flex-col gap-[5px] mb-3">
            <div className="flex items-center justify-between text-[11.5px]">
              <div className="flex items-center gap-[7px] font-semibold text-venflo-text">
                <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${color}`} />{zoneLabel(z)}
              </div>
              <div className="font-bold text-venflo-text">{Math.round(zoneDist?.[z] || 0)}%</div>
            </div>
            <div className="h-[7px] bg-venflo-bg rounded overflow-hidden">
              <div className={`h-full rounded ${color}`} style={{ width: `${Math.min(100, zoneDist?.[z] || 0)}%` }} />
            </div>
          </div>
        );
      })}
      <p className="text-[10px] text-venflo-text-soft leading-relaxed mt-1.5">
        Zone distribution configured for this run (crowd split at spawn).
      </p>
    </div>
  );
}
