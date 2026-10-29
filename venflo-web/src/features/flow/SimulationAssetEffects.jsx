const ROLE_LABELS = {
  barrier: 'Obstacle only',
  seating: 'Seating',
  queue: 'Service queue',
  dwell: 'Browsing stop',
  attract: 'Gathering point',
};

export default function SimulationAssetEffects({ effects = [], scenario, overriddenZones = new Set() }) {
  if (!effects.length) return null;
  const relevant = effects.filter(effect => effect.activity_scenarios?.includes(scenario) && !overriddenZones.has(effect.zone)).length;
  return (
    <details className="mb-4 border border-venflo-border rounded-lg bg-white">
      <summary className="cursor-pointer px-3 py-2.5 text-[11.5px] font-bold text-venflo-text">
        Placed asset effects · {relevant} relevant / {effects.length} placed
      </summary>
      <div className="border-t border-venflo-border px-3 py-2.5 text-[11px] leading-relaxed text-venflo-text-soft">
        <p className="mb-2">Every footprint blocks walking in every scenario. Visitor counts are set below when relevant.</p>
        <ul className="max-h-52 overflow-y-auto divide-y divide-venflo-border">
          {effects.map((effect, index) => {
            const applies = effect.activity_scenarios?.includes(scenario);
            const overridden = applies && overriddenZones.has(effect.zone);
            return <li key={`${effect.id ?? 'asset'}-${index}`} className="py-2 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-venflo-text break-words">{effect.name}</span>
                <span className="shrink-0">{ROLE_LABELS[effect.role] || effect.role}</span>
              </div>
              <p>{overridden ? 'A manual activity anchor replaces this asset’s destination and timing for this run; its footprint still blocks walking.'
                : applies ? effect.activity_effect : 'Footprint only in this scenario.'}</p>
            </li>;
          })}
        </ul>
      </div>
    </details>
  );
}
