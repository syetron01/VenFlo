export default function ArrivalOutcome({ counts }) {
  if (!counts) return null;
  return (
    <section aria-label="Arrival outcome" className="my-3 min-w-0 border-t border-venflo-border pt-3 text-xs leading-relaxed text-venflo-text">
      <h3 className="text-sm font-bold">Arrival outcome · End of run</h3>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 tabular-nums">
        {[["Requested", counts.requested], ["Admitted", counts.admitted],
          ["Seated", counts.seated], ["Standing at destination", counts.standing],
          ["Still settling inside", counts.settling], ["Waiting to enter", counts.waiting_to_enter]]
          .map(([label, value]) => <div key={label} className="min-w-0">
            <dt className="text-venflo-text-soft">{label}</dt>
            <dd className="mt-0.5 font-semibold">{value ?? '—'}</dd>
          </div>)}
      </dl>
      {counts.lost > 0 && <p className="mt-2 text-venflo-red">{counts.lost} admitted people were lost through the geometry.</p>}
      {counts.without_standing_target > 0 && <p className="mt-2">{counts.without_standing_target} people had no separate standing destination with enough clearance.</p>}
      <p className="mt-2 text-venflo-text-soft">Destination completion counts everyone requested, including people still waiting to enter. Standing space is a model assumption; verify the layout’s permitted capacity separately.</p>
    </section>
  );
}
