import { readBehavior } from '../../utils/assetBehavior';

const INPUT = 'w-full px-3 py-2 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue';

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
      <select id="asset-behavior" className={INPUT} value={known ? role : 'existing'} onChange={event => changeRole(event.target.value)}>
        <option value="barrier">Obstacle only</option>
        <option value="seating">Seating</option>
        <option value="queue">Service queue</option>
        <option value="dwell">Exhibition / browsing</option>
        <option value="attract">Stage / gathering</option>
        <option value="">Legacy automatic (from name)</option>
        {!known && <option value="existing">Keep existing behavior</option>}
      </select>
      {role === 'seating' && <div className="grid grid-cols-2 gap-4">
        {numberField('Seats per asset', 'seats', 1, 1, 40)}
        {numberField('Seat offset (m)', 'seat_radius', 0.55, 0.2, 2, 0.05)}
      </div>}
      {role === 'queue' && <div className="grid grid-cols-2 gap-4">
        <label className="block text-[12px] font-semibold text-venflo-text-soft">Queue area
          <select aria-label="Queue area" className={`${INPUT} mt-1.5`} value={rules.zone || 'registration'} onChange={event => update({ zone: event.target.value })}>
            <option value="registration">Registration</option><option value="food">Food service</option>
          </select>
        </label>
        {numberField('Service time (seconds)', 'service_s', rules.zone === 'food' ? 12 : 10, 1, 120)}
      </div>}
      {role === 'dwell' && numberField('Visit time (seconds)', 'dwell_s', 120, 10, 1800)}
      <div className="border-t border-venflo-border pt-3 space-y-1 text-[11.5px] leading-relaxed text-venflo-text-soft">
        <p className="font-semibold text-venflo-text">What people do</p>
        {role === 'barrier' && <p>People walk around it. It adds no seats, queue, or destination.</p>}
        {role === 'seating' && <p>It offers up to {rules.seats ?? 1} seat(s) around its footprint. People start at these seats, return to them after activities, or settle into them after arrival. Crowded layouts can fit fewer seats.</p>}
        {role === 'queue' && <p>{rules.zone === 'food' ? 'During Circulation, people assigned to food choose the nearest service point, wait in line, then return to their seat.' : 'During Arrival, people choose the nearest check-in point, wait in line, then move to their seat.'} One person is served every {rules.service_s ?? (rules.zone === 'food' ? 12 : 10)} seconds. Overflow waits nearby, and people may leave the line without service after a long wait.</p>}
        {role === 'dwell' && <p>During Circulation, people assigned to browsing visit the booths and wait {rules.dwell_s ?? 120} seconds at each stop.</p>}
        {role === 'attract' && <p>During Circulation, people assigned to the stage gather near the closest stage. Their share is set when a simulation is run.</p>}
        {!role && <p>Older assets infer their activity from their name. Choose a role to make behavior predictable when this asset is placed.</p>}
        {!known && <p>This saved behavior is not recognized by the editor. Choose a supported role to replace it.</p>}
        <p>Every placed footprint blocks walking and may obstruct a door. The floor plan sets its size and position; the simulation setup sets how many people take each activity.</p>
      </div>
    </div>
  );
}
