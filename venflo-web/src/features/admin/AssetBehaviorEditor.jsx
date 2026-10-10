import { readBehavior } from '../../utils/assetBehavior';

const INPUT = 'w-full px-3 py-2 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue';

export default function AssetBehaviorEditor({ value, onChange }) {
  const rules = readBehavior(value);
  const role = rules.type === 'booth' ? 'dwell' : rules.type || (rules.seats > 0 ? 'seating' : '');
  const known = ['', 'seating', 'queue', 'dwell', 'attract'].includes(role);
  const update = changes => onChange(JSON.stringify({ ...rules, ...changes }));
  const changeRole = type => {
    if (!type) { onChange(null); return; }
    const next = { ...rules, type };
    for (const key of ['seats', 'seat_radius', 'zone', 'service_s', 'dwell_s']) delete next[key];
    if (type === 'seating') Object.assign(next, { seats: 1, seat_radius: 0.55 });
    if (type === 'queue') Object.assign(next, { zone: 'registration', service_s: 10 });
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
        <option value="">Automatic (from asset name)</option>
        <option value="seating">Seating</option>
        <option value="queue">Service queue</option>
        <option value="dwell">Exhibition / browsing</option>
        <option value="attract">Stage / gathering</option>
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
        {numberField('Service time (seconds)', 'service_s', 10, 1, 120)}
      </div>}
      {role === 'dwell' && numberField('Visit time (seconds)', 'dwell_s', 120, 10, 1800)}
      <p className="text-[11px] text-venflo-text-soft">Controls seating and activity around this asset in crowd simulations.</p>
    </div>
  );
}
