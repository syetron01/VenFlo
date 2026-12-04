import { useCallback, useEffect, useRef, useState } from 'react';
import { complianceApi } from '../../api/endpoints';

/**
 * Auto-Resolve review modal.
 *
 * Auto-resolve can reach 100% on essentially any layout — every RA 9514
 * violation the engine raises has a mechanical fix. What differs is what each
 * fix *claims*, which is why the list is tiered:
 *
 *   layout  rearranging what the planner brings in — ticked by default
 *   venue   edits to the building model (door widths, positions, new doors)
 *   event   reducing the expected headcount
 *
 * Venue and event changes start unticked and each states what applying it
 * asserts about the real room or the real event. "Reach 100%" ticks everything
 * at once for planners who know their venue and just want it done.
 *
 * Nothing moves until Apply. The score shown is the rule engine's verdict on
 * the current selection, re-scored server-side on every toggle — never an
 * estimate.
 */

const RULE_LABEL = {
  fr1: 'Exit width',
  fr2: 'Aisle width',
  fr3: 'Exit clearance',
  fr4: 'Occupant load',
  fr5: 'Travel distance',
  fr6: 'Extinguisher coverage',
  d1: 'Number of exits',
  d2: 'Exit separation',
  d3: 'Seating row spacing',
};

const TIER = {
  layout: {
    title: 'Layout changes',
    blurb: 'Rearranging what you bring into the venue. Safe to apply — this is the plan, not the building.',
  },
  venue: {
    title: 'Changes to the venue',
    blurb: 'These edit the blueprint. Tick one only if it matches the real room — the preliminary RA 9514 report will describe it as fact.',
  },
  event: {
    title: 'Changes to the event',
    blurb: 'These change what you are running, not how it is laid out.',
  },
};

function ScoreDelta({ from, to, busy }) {
  return (
    <div className={`flex items-center gap-2.5 transition-opacity ${busy ? 'opacity-40' : ''}`}>
      <span className="text-[26px] font-bold text-venflo-text-soft leading-none">{from}</span>
      <svg width="20" height="14" viewBox="0 0 24 24" fill="none" className="text-venflo-text-soft">
        <path d="M4 12h14M14 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={`text-[26px] font-bold leading-none ${
        to === 100 ? 'text-venflo-green' : to > from ? 'text-venflo-blue' : 'text-venflo-text-soft'
      }`}>{to}</span>
      <span className="text-[11px] font-semibold text-venflo-text-soft self-end mb-1">
        safety compliance
      </span>
    </div>
  );
}

function ActionRow({ action, checked, onToggle }) {
  const isMove = action.kind === 'move_placement';
  const title = action.label
    || (isMove ? `Move ${action.label || 'item'}` : action.kind);
  return (
    <label className="px-3 py-2.5 flex items-start gap-2.5 cursor-pointer hover:bg-[#F7F8FC]">
      <input type="checkbox" checked={checked} onChange={() => onToggle(action.id)}
        className="mt-0.5 w-3.5 h-3.5 accent-venflo-blue flex-shrink-0 cursor-pointer" />
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-semibold text-venflo-text">
          {isMove ? `Move ${action.label}` : title}
        </div>
        {isMove && (
          <div className="text-[10.5px] text-venflo-text-soft font-mono">
            ({action.from[0]}, {action.from[1]}) → ({action.to[0]}, {action.to[1]}) · {action.distance} m
          </div>
        )}
        {action.kind === 'add_placement' && (
          <div className="text-[10.5px] text-venflo-text-soft font-mono">
            mounted at ({action.to[0]}, {action.to[1]})
          </div>
        )}
        {action.asserts && (
          <div className="text-[10.5px] text-[#8A6413] mt-1 leading-relaxed">
            Applying this asserts: {action.asserts}
          </div>
        )}
      </div>
      <div className="flex gap-1 flex-shrink-0">
        {(action.rules || []).map((r) => (
          <span key={r} className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-venflo-navy-tint text-venflo-blue whitespace-nowrap">
            {RULE_LABEL[r] || r}
          </span>
        ))}
      </div>
    </label>
  );
}

export default function AutoResolveModal({ projectId, onClose, onApplied }) {
  const [plan, setPlan] = useState(null);
  const [selected, setSelected] = useState(null);   // Set of action ids
  const [scoring, setScoring] = useState(false);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState(false);
  const reqSeq = useRef(0);

  // Initial plan: layout changes preselected.
  useEffect(() => {
    let cancelled = false;
    complianceApi.previewAutoResolve(projectId)
      .then((p) => {
        if (cancelled) return;
        setPlan(p);
        setSelected(new Set(p.default_selected));
      })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not build a resolution plan.'); });
    return () => { cancelled = true; };
  }, [projectId]);

  /* Re-score server-side whenever the selection changes. The number has to be
     the engine's verdict on this exact set, so it cannot be computed here. */
  const rescore = useCallback(async (ids) => {
    const seq = ++reqSeq.current;
    setScoring(true);
    try {
      const p = await complianceApi.previewAutoResolve(projectId, [...ids]);
      if (seq === reqSeq.current) setPlan(p);   // ignore out-of-order replies
    } catch {
      /* keep the last good score rather than blanking the panel */
    } finally {
      if (seq === reqSeq.current) setScoring(false);
    }
  }, [projectId]);

  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
    rescore(next);
  };

  const setAll = (ids) => {
    const next = new Set(ids);
    setSelected(next);
    rescore(next);
  };

  const handleApply = async () => {
    setApplying(true);
    try {
      onApplied(await complianceApi.applyAutoResolve(projectId, [...selected]));
    } catch (e) {
      setError(e.message || 'Could not apply the plan.');
      setApplying(false);
    }
  };

  const actions = plan?.actions || [];
  const allIds = actions.map((a) => a.id);
  const tiers = ['layout', 'venue', 'event'].filter((t) => actions.some((a) => a.tier === t));
  const everythingOn = plan && selected && allIds.every((i) => selected.has(i)) && allIds.length > 0;
  const nothingToDo = plan && actions.length === 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget && !applying) onClose(); }}>
      <div className="bg-white rounded-xl w-full max-w-[660px] max-h-[88vh] flex flex-col shadow-2xl">

        {/* Header */}
        <div className="px-5 py-4 border-b border-venflo-border flex items-start justify-between gap-4">
          <div>
            <div className="text-[15px] font-bold text-venflo-text">Auto-Resolve</div>
            <div className="text-[11.5px] text-venflo-text-soft mt-0.5">
              Review every change before anything moves.
            </div>
          </div>
          {plan && <ScoreDelta from={plan.current_score} to={plan.projected_score} busy={scoring} />}
        </div>

        {/* Body */}
        <div className="px-5 py-4 overflow-y-auto flex-1">
          {!plan && !error && (
            <div className="py-12 flex flex-col items-center gap-3">
              <svg className="animate-spin" width="26" height="26" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" stroke="#E3E6EF" strokeWidth="3" />
                <path d="M21 12a9 9 0 00-9-9" stroke="#1A2B6D" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <div className="text-[12.5px] text-venflo-text-soft">
                Checking the layout and planning fixes…
              </div>
            </div>
          )}

          {error && (
            <div className="bg-venflo-red-tint border border-venflo-red/30 rounded-lg p-3 text-[12px] text-venflo-red">
              {error}
            </div>
          )}

          {nothingToDo && (
            <div className="py-10 text-center">
              <div className="text-[13px] font-bold text-venflo-green">Nothing to resolve.</div>
              <div className="text-[11.5px] text-venflo-text-soft mt-1">
                This layout passes all evaluated RA 9514 layout rules.
              </div>
            </div>
          )}

          {/* Reach 100% */}
          {plan && actions.length > 0 && (
            <div className={`rounded-lg p-3 mb-4 border ${
              plan.full_compliance_possible
                ? 'bg-venflo-navy-tint border-venflo-blue/25'
                : 'bg-venflo-accent-light border-venflo-accent/40'
            }`}>
              {plan.full_compliance_possible ? (
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <div className="text-[12px] font-bold text-venflo-blue">
                      100% is reachable on this layout.
                    </div>
                    <div className="text-[11.5px] text-venflo-text-soft mt-0.5 leading-relaxed">
                      It needs every change below, including the ones that edit the venue
                      or the event. Read what each one asserts before you commit.
                    </div>
                  </div>
                  <button
                    onClick={() => setAll(everythingOn ? plan.default_selected : allIds)}
                    className="px-3 py-1.5 rounded-lg bg-venflo-blue text-white text-[11.5px] font-bold hover:bg-venflo-blue-light whitespace-nowrap">
                    {everythingOn ? 'Layout only' : 'Select all → 100%'}
                  </button>
                </div>
              ) : (
                <div>
                  <div className="text-[12px] font-bold text-[#8A6413]">
                    {plan.max_achievable_score}% is the most auto-resolve can reach here.
                  </div>
                  <div className="text-[11.5px] text-[#8A6413] mt-0.5 leading-relaxed">
                    {plan.remaining_rules?.length > 0 ? (
                      <>
                        Even with every change applied,{' '}
                        {plan.remaining_rules.map((r) => RULE_LABEL[r] || r).join(', ')}{' '}
                        would still have an active finding. Review those in the layout or venue structure.
                      </>
                    ) : (
                      'Some venue or structural findings cannot be adjusted automatically and require manual review.'
                    )}
                    {plan.unplaceable?.length > 0 && (
                      <div className="mt-1">
                        Could not find a valid spot for: {plan.unplaceable.join(', ')}.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tiers.map((tier) => {
            const rows = actions.filter((a) => a.tier === tier);
            return (
              <section key={tier} className="mb-4">
                <div className="flex items-center justify-between gap-3 mb-1">
                  <div className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">
                    {TIER[tier].title} ({rows.length})
                  </div>
                  <button
                    onClick={() => {
                      const ids = rows.map((r) => r.id);
                      const on = ids.every((i) => selected.has(i));
                      const next = new Set(selected);
                      ids.forEach((i) => (on ? next.delete(i) : next.add(i)));
                      setSelected(next);
                      rescore(next);
                    }}
                    className="text-[10.5px] font-semibold text-venflo-blue hover:underline">
                    {rows.every((r) => selected?.has(r.id)) ? 'Clear' : 'Select all'}
                  </button>
                </div>
                <div className="text-[11px] text-venflo-text-soft mb-2 leading-relaxed">
                  {TIER[tier].blurb}
                </div>
                <div className="border border-venflo-border rounded-lg divide-y divide-venflo-border">
                  {rows.map((a) => (
                    <ActionRow key={a.id} action={a}
                      checked={!!selected?.has(a.id)} onToggle={toggle} />
                  ))}
                </div>
              </section>
            );
          })}

          {plan?.unplaceable?.length > 0 && (
            <section>
              <div className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">
                Could not be placed
              </div>
              <div className="text-[11.5px] text-venflo-text-soft leading-relaxed border border-venflo-border rounded-lg p-3">
                Could not be placed: {plan.unplaceable.join(', ')}. The current aisle and
                clearance minimums leave no legal position — remove an item or enlarge
                the space.
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-venflo-border flex items-center justify-between gap-3">
          <div className="text-[11px] text-venflo-text-soft">
            {selected?.size > 0 && 'You can undo this immediately after applying.'}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} disabled={applying}
              className="px-3.5 py-2 rounded-lg border border-venflo-border bg-white text-xs font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-60">
              Cancel
            </button>
            <button onClick={handleApply} disabled={!plan || applying || scoring || !selected?.size}
              className="px-3.5 py-2 rounded-lg bg-venflo-blue border border-venflo-blue text-white text-xs font-semibold hover:bg-venflo-blue-light disabled:opacity-40 disabled:cursor-not-allowed">
              {applying ? 'Applying…' : `Apply ${selected?.size || 0} change${selected?.size === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
