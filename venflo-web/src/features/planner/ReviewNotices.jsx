/**
 * Non-passing findings and solver notes on Review & Confirm.
 *
 * Split out of the screen so the safety claims it makes are testable without
 * mounting the assistant and the canvas: a warning must never read as "all
 * checks pass", and a unit the arranger could not place safely is named.
 */
export default function ReviewNotices({ notes, failing = [], warnings = [] }) {
  const hasNotes = notes && (notes.skipped?.length > 0
    || notes.unplaced?.length > 0
    || notes.limitations?.length > 0);

  return (
    <>
      {hasNotes && (
        <div className="bg-venflo-accent-light border border-venflo-accent rounded-lg p-3.5 text-[12.5px] text-venflo-accent">
          <span className="font-semibold">Auto-Arrange notes:</span>{' '}
          {notes.skipped?.length > 0 && `Not placed: ${notes.skipped.join(', ')}. `}
          {notes.unplaced?.length > 0
            && `No safe position for ${notes.unplaced.join(', ')} — left where you placed ${notes.unplaced.length === 1 ? 'it' : 'them'}. `}
          {(notes.limitations || []).join(' ')}
        </div>
      )}

      {failing.length > 0 && (
        <div className="bg-venflo-red-tint border border-red-200 rounded-lg p-3.5 text-[12.5px] text-venflo-red">
          <span className="font-semibold">Failing RA 9514 checks:</span>{' '}
          {failing.map((c) => `${c.title} (${c.detail})`).join('; ')}. Ask the assistant why,
          or resolve them on the Constraint Analysis screen.
        </div>
      )}

      {failing.length === 0 && warnings.length > 0 && (
        <div className="bg-venflo-accent-light border border-venflo-accent rounded-lg p-3.5 text-[12.5px] text-venflo-accent">
          <span className="font-semibold">Checks needing review:</span>{' '}
          {warnings.map((c) => `${c.title} (${c.detail})`).join('; ')}
        </div>
      )}
    </>
  );
}
