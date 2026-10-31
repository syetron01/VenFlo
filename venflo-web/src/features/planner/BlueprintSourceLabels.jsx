import { useState } from 'react';
import { blueprintApi } from '../../api/endpoints';

export default function BlueprintSourceLabels({ projectId, draft, onSaved }) {
  const rooms = draft.source_evidence?.rooms || [];
  const [exclusions, setExclusions] = useState(() => Object.fromEntries(
    (draft.evidence_exclusions || []).map((entry) => [entry.index, entry.reason]),
  ));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!rooms.length) return null;

  const selected = Object.entries(exclusions).filter(([, reason]) => reason !== undefined)
    .map(([index, reason]) => ({ index: Number(index), reason: reason.trim() }));
  const valid = selected.every((entry) => entry.reason.length >= 10 && entry.reason.length <= 500);
  const original = draft.evidence_exclusions || [];
  const changed = JSON.stringify(selected.sort((a, b) => a.index - b.index)) !==
    JSON.stringify([...original].sort((a, b) => a.index - b.index));

  async function save() {
    if (!valid || !changed || busy) return;
    setBusy(true); setError('');
    try {
      const next = await blueprintApi.save(projectId, { revision: draft.revision, evidence_exclusions: selected });
      onSaved(next);
    } catch (cause) { setError(cause.message || 'Could not save source-label corrections.'); }
    finally { setBusy(false); }
  }

  return <details className="rounded-xl border border-venflo-border bg-white p-4">
    <summary className="cursor-pointer text-sm font-semibold text-venflo-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue">Check detected source labels ({rooms.length})</summary>
    <p className="mt-2 text-xs leading-relaxed text-venflo-text-soft">These labels were read in a separate image pass. If one is not actually a room label, mark it and explain why. This does not change the drawing’s walls.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {rooms.map((room, index) => <div key={`${room.name}-${index}`} className="rounded-lg border border-venflo-border p-3 text-xs">
        <p className="font-semibold text-venflo-text">{room.name}{room.area_text ? ` · ${room.area_text}` : ''}</p>
        <label className="mt-2 flex items-start gap-2 text-venflo-text-soft">
          <input type="checkbox" checked={exclusions[index] !== undefined}
            onChange={(event) => setExclusions((current) => {
              const next = { ...current };
              if (event.target.checked) next[index] = '';
              else delete next[index];
              return next;
            })} className="mt-0.5 accent-venflo-blue" /> Not a room label in the source
        </label>
        {exclusions[index] !== undefined && <label className="mt-2 block text-venflo-text-soft">Why is this detection incorrect?
          <textarea aria-label={`Reason for excluding ${room.name}`} value={exclusions[index]}
            onChange={(event) => setExclusions((current) => ({ ...current, [index]: event.target.value }))}
            maxLength={500} rows={2} className="mt-1 w-full rounded border border-venflo-border p-2 text-venflo-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue" />
        </label>}
      </div>)}
    </div>
    {error && <p role="alert" className="mt-3 text-xs text-venflo-red">{error}</p>}
    <button type="button" disabled={!changed || !valid || busy} onClick={save}
      className="mt-3 rounded-lg border border-venflo-blue px-4 py-2 text-xs font-semibold text-venflo-blue disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">
      {busy ? 'Saving label corrections…' : 'Save label corrections'}
    </button>
  </details>;
}
