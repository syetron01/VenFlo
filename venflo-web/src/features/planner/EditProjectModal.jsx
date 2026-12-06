import { useEffect, useRef, useState } from 'react';

/**
 * Edit the project's identity details — the name it is filed under, the venue
 * it describes, and when it runs. The layout itself is not touched here: room
 * dimensions, doors, and asset placement stay in the editor.
 */

const inputClass =
  'w-full rounded-lg border border-venflo-border bg-white px-3.5 py-2.5 text-[13px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue';

export default function EditProjectModal({ project, venueTypes = [], onCancel, onSubmit }) {
  const [name, setName] = useState(project.Proj_Name || '');
  const [venueTypeId, setVenueTypeId] = useState(
    project.Vntyp_ID != null ? String(project.Vntyp_ID) : '',
  );
  const [venueName, setVenueName] = useState(project.Proj_VenueName || '');
  const [occupancy, setOccupancy] = useState(
    project.Proj_Occupancy != null ? String(project.Proj_Occupancy) : '',
  );
  const [eventDate, setEventDate] = useState(project.Proj_EventDate || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const firstField = useRef(null);

  useEffect(() => { firstField.current?.focus(); }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, busy]);

  const nameOk = name.trim().length > 0;
  const selectedVenueType = venueTypes.find((vt) => String(vt.VenuT_ID) === venueTypeId) || null;
  const maxOccupancy = selectedVenueType?.VenuT_MaxCapacity ?? 5000;
  const occNum = occupancy === '' ? null : Number(occupancy);
  const occupancyOk = occNum === null || (Number.isInteger(occNum) && occNum >= 1 && occNum <= maxOccupancy);
  const occupancyError = occNum !== null && (!Number.isInteger(occNum) || occNum < 1)
    ? 'Expected guests must be a whole number of at least 1.'
    : occNum !== null && occNum > maxOccupancy
      ? (selectedVenueType?.VenuT_MaxCapacity != null
        ? `Expected guests (${occNum}) exceeds ${selectedVenueType.VenuT_Name}'s maximum capacity of ${maxOccupancy}.`
        : `Expected guests cannot exceed ${maxOccupancy}.`)
      : '';
  // A project can reference a venue template the planner's library no longer
  // lists; without this option the select would silently show the first
  // template instead of the one the project actually uses. Held back until
  // the list has loaded so it does not flash during the fetch.
  const venueTypeMissing =
    venueTypes.length > 0 &&
    venueTypeId !== '' &&
    !venueTypes.some((vt) => String(vt.VenuT_ID) === venueTypeId);

  const save = async () => {
    if (!nameOk || !occupancyOk) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit({
        Proj_Name: name.trim(),
        Vntyp_ID: venueTypeId ? Number(venueTypeId) : null,
        Proj_VenueName: venueName.trim() || null,
        Proj_Occupancy: occNum,
        Proj_EventDate: eventDate || null,
      });
    } catch (err) {
      // On success the parent unmounts this modal, so only the failure path
      // still owns state worth updating.
      setError(typeof err === 'string' ? err : 'Could not save those changes. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onCancel()} />

      <div role="dialog" aria-modal="true" aria-labelledby="edit-details-title"
           className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id="edit-details-title" className="text-[16px] font-bold text-venflo-text">
            Edit project details
          </h2>
          <button onClick={onCancel} disabled={busy} aria-label="Close"
                  className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text">
            ✕
          </button>
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {error}
          </p>
        )}

        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Project name <span className="text-venflo-red">*</span>
            </span>
            <input ref={firstField} type="text" value={name} maxLength={150}
                   onChange={(e) => setName(e.target.value)} className={inputClass}
                   placeholder="e.g. Tech Summit 2026" />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Venue type
            </span>
            <select value={venueTypeId} onChange={(e) => setVenueTypeId(e.target.value)} className={inputClass}>
              <option value="">Custom (no template)</option>
              {venueTypeMissing && (
                <option value={venueTypeId}>Venue type #{venueTypeId} (not in library)</option>
              )}
              {venueTypes.map((vt) => (
                <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name}</option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-venflo-text-soft">
              The template the room is measured from. Changing it does not redraw assets already on the canvas.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Venue name
            </span>
            <input type="text" value={venueName} maxLength={200}
                   onChange={(e) => setVenueName(e.target.value)} className={inputClass}
                   placeholder="e.g. SMX Convention Center — Function Room 1" />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Expected guests
            </span>
            <input type="number" min="1" max={maxOccupancy} step="1" value={occupancy}
                   onChange={(e) => setOccupancy(e.target.value)} className={inputClass}
                   placeholder="e.g. 100" />
            <span className="mt-1 block text-[11px] text-venflo-text-soft">
              {selectedVenueType?.VenuT_MaxCapacity != null
                ? `Maximum capacity for ${selectedVenueType.VenuT_Name}: ${maxOccupancy}.`
                : 'Maximum allowed occupancy: 5000.'}
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Event date
            </span>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={inputClass} />
          </label>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button onClick={save} disabled={busy || !nameOk || !occupancyOk}
                  className="rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
          <button onClick={onCancel} disabled={busy}
                  className="rounded-lg border border-venflo-border px-4 py-2.5 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50">
            Cancel
          </button>
          {!nameOk && (
            <span className="text-[12px] font-semibold text-venflo-accent">Give the project a name.</span>
          )}
          {nameOk && occupancyError && (
            <span className="text-[12px] font-semibold text-venflo-red">{occupancyError}</span>
          )}
        </div>
      </div>
    </div>
  );
}
