import { readBehavior } from '../../utils/assetBehavior';
import { IconChevronDown } from '../../components/icons/Icons';

const INPUT = 'w-full px-3 py-2 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue';
const SELECT = `${INPUT} appearance-none pr-9`;
const SELECT_CHEVRON = 'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-venflo-text-soft';

export default function AssetBehaviorEditor({ value, onChange }) {
  const rules = readBehavior(value);
  const role = rules.type === 'booth' ? 'dwell' : rules.type || (rules.seats > 0 ? 'seating' : '');
  const known = ['', 'barrier', 'seating', 'queue', 'dwell', 'attract'].includes(role);
  const update = changes => onChange(JSON.stringify({ ...rules, ...changes }));
  const changeRole = type => {
    if (type === 'existing') return;
    if (!type) { onChange(null); return; }
    const next = { ...rules, type };
    for (const key of ['seats', 'seat_radius', 'zone', 'service_s', 'dwell_s']) delete next[key];
    if (type === 'seating') Object.assign(next, { seats: 1, seat_radius: 0.55 });
    if (type === 'queue') next.zone = 'registration';
    if (type === 'dwell') Object.assign(next, { zone: 'booth', dwell_s: 120 });
    if (type === 'attract') next.zone = 'stage';
    onChange(JSON.stringify(next));
  };
  const numberField = (label, key, fallback, min, max, step = 1) => (
    <label className="block text-[12px] font-semibold text-venflo-text-soft">
      {label}
      <input aria-label={label} className={`${INPUT} mt-1.5`} type="number" min={min} max={max} step={step}
        value={rules[key] ?? fallback} onChange={event => update({ [key]: event.target.value === '' ? '' : Number(event.target.value) })} />
    </label>
  );
  return (
    <div className="border border-venflo-border rounded-lg p-4 space-y-3">
      <label htmlFor="asset-behavior" className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider">Simulation behavior</label>
      <div className="relative">
        <select id="asset-behavior" className={SELECT} value={known ? role : 'existing'} onChange={event => changeRole(event.target.value)}>
          <option value="barrier">Obstacle only</option>
          <option value="seating">Seating</option>
          <option value="queue">Service queue</option>
          <option value="dwell">Exhibition / browsing</option>
          <option value="attract">Stage / gathering</option>
          <option value="">Legacy automatic (from name)</option>
          {!known && <option value="existing">Keep existing behavior</option>}
        </select>
        <IconChevronDown size={10} className={SELECT_CHEVRON} />
      </div>
      {role === 'seating' && <div className="grid grid-cols-2 gap-4">
        {numberField('Seats per asset', 'seats', 1, 1, 40)}
        {numberField('Seat offset (m)', 'seat_radius', 0.55, 0.2, 2, 0.05)}
      </div>}
      {role === 'queue' && <div className="grid grid-cols-2 gap-4">
        <label className="block text-[12px] font-semibold text-venflo-text-soft">Queue area
          <div className="relative mt-1.5">
            <select aria-label="Queue area" className={SELECT} value={rules.zone || 'registration'} onChange={event => update({ zone: event.target.value })}>
              <option value="registration">Registration</option><option value="food">Food service</option>
            </select>
            <IconChevronDown size={10} className={SELECT_CHEVRON} />
          </div>
        </label>
        {numberField('Service time (seconds)', 'service_s', rules.zone === 'food' ? 12 : 10, 1, 120)}
      </div>}
      {role === 'dwell' && numberField('Visit time (seconds)', 'dwell_s', 120, 10, 1800)}
      <div className="border-t border-venflo-border pt-3 space-y-2 text-[12px] leading-relaxed text-venflo-text-soft">
        {role === 'barrier' && <p className="text-venflo-text">People walk around it; it adds no seats, queue, or destination.</p>}
        {role === 'seating' && <p className="text-venflo-text">Offers up to {rules.seats ?? 1} seats around its footprint.</p>}
        {role === 'queue' && <p className="text-venflo-text">People wait in line and are served every {rules.service_s ?? (rules.zone === 'food' ? 12 : 10)} seconds.</p>}
        {role === 'dwell' && <p className="text-venflo-text">People browse here and stay about {rules.dwell_s ?? 120} seconds.</p>}
        {role === 'attract' && <p className="text-venflo-text">People gather near this stage during circulation.</p>}
        {!role && <p className="text-venflo-text">Older assets infer their activity from their name.</p>}
        {!known && <p className="text-venflo-text">This saved behavior is not recognized. Choose a supported role.</p>}
        <details>
          <summary className="cursor-pointer text-[12px] font-semibold text-venflo-blue">Learn more</summary>
          <div className="mt-1.5 space-y-1.5 text-[12px] text-venflo-text-soft">
            {role === 'seating' && <p>People start at these seats, return after activities, or settle into them after arrival. Crowded layouts can fit fewer seats.</p>}
            {role === 'queue' && <p>{rules.zone === 'food' ? 'During Circulation, people assigned to food choose the nearest service point, wait in line, then return to their seat.' : 'During Arrival, people choose the nearest check-in point, wait in line, then move to their seat.'} Overflow waits nearby, and people may leave the line without service after a long wait.</p>}
            {role === 'dwell' && <p>During Circulation, people assigned to browsing visit the booths and wait at each stop.</p>}
            {role === 'attract' && <p>During Circulation, people assigned to the stage gather near the closest stage. Their share is set when a simulation is run.</p>}
            {!role && <p>Choose a role to make behavior predictable when this asset is placed.</p>}
            <p>Every placed footprint blocks walking and may obstruct a door. The floor plan sets its size and position; the simulation setup sets how many people take each activity.</p>
          </div>
        </details>
      </div>
    </div>
  );
}
