import { useEffect, useState } from 'react';
import { projectApi } from '../../api/endpoints';

/**
 * Checkpoint the layout as the next version. The dialog opens on the
 * server's own diff — what a save would record right now — and lets the
 * planner attach a short note explaining why this state matters.
 */
export default function SaveVersionModal({ projectId, projectName, onClose, onSaved }) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadPreview = async () => {
    setLoading(true);
    setLoadError('');
    try {
      setPreview(await projectApi.previewVersions(projectId));
    } catch (err) {
      setLoadError(err?.message || 'Could not read the current layout. Try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadPreview(); }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const version = await projectApi.createVersion(projectId, note.trim() || null);
      onSaved(version);
    } catch (err) {
      setError(err?.message || 'Could not save this version. Try again.');
      setBusy(false);
    }
    // On success the parent closes and unmounts this modal, so busy is only
    // reset when there is still a modal to reset.
  };

  const canSave = Boolean(preview?.has_layout) && !busy;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />

      <div role="dialog" aria-modal="true" aria-labelledby="save-version-title"
           className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="save-version-title" className="text-[16px] font-bold text-venflo-text">Save Version</h2>
            <p className="mt-0.5 text-[12px] text-venflo-text-soft">
              {preview ? `v${preview.version} of ${projectName}` : projectName}
            </p>
          </div>
          <button onClick={onClose} disabled={busy} aria-label="Close"
                  className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text">
            ✕
          </button>
        </div>

        <p className="mb-4 rounded-lg border border-venflo-blue/15 bg-venflo-blue-tint/40 px-3 py-2 text-[12px] leading-relaxed text-venflo-text-soft">
          Your layout auto-saves continuously. Save a version to record this layout and compliance score in Version History so you can compare or restore it later.
        </p>

        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {error}
          </p>
        )}

        {loading ? (
          <div className="animate-pulse space-y-2">
            <div className="h-4 w-2/3 rounded bg-venflo-gray-100" />
            <div className="h-4 w-1/2 rounded bg-venflo-gray-100" />
          </div>
        ) : loadError ? (
          <div className="rounded-lg border border-venflo-border bg-venflo-gray-50 p-3">
            <p className="text-[12.5px] text-venflo-text-soft">{loadError}</p>
            <button onClick={loadPreview}
                    className="mt-2 rounded-lg border border-venflo-border px-3 py-1.5 text-[12px] font-semibold text-venflo-text hover:bg-white">
              Try again
            </button>
          </div>
        ) : (
          <>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              This save will record
            </p>
            {preview.changes.length === 0 ? (
              <p className="rounded-lg border border-venflo-border bg-venflo-gray-50 p-3 text-[12.5px] text-venflo-text">
                No layout changes since v{preview.version - 1}.
              </p>
            ) : (
              <ul className="space-y-1.5 rounded-lg border border-venflo-border bg-venflo-gray-50 p-3">
                {preview.changes.map((change, index) => (
                  <li key={`${index}-${change}`} className="text-[12.5px] text-venflo-text">• {change}</li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-venflo-text-soft">
              Safety compliance now: {preview.metrics.safety_score == null ? '—' : `${preview.metrics.safety_score}%`}
              {' · '}Expected guests: {preview.metrics.occupancy ?? '—'}
            </p>

            {!preview.has_layout && (
              <p className="mt-3 rounded-lg border border-venflo-accent/30 bg-venflo-accent-light p-3 text-[12.5px] text-venflo-text">
                There is no room or layout to save yet. Draw the room and place an asset first.
              </p>
            )}

            <label className="mt-4 block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
                Note (optional)
              </span>
              <textarea value={note} maxLength={500} rows={2}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Why this checkpoint? e.g. widened the main aisle before the client walkthrough"
                        className="w-full rounded-lg border border-venflo-border bg-white px-3.5 py-2.5 text-[13px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue" />
            </label>
          </>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button onClick={save} disabled={!canSave}
                  className="rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
            {busy ? 'Saving…' : 'Save Version'}
          </button>
          <button onClick={onClose} disabled={busy}
                  className="rounded-lg border border-venflo-border px-4 py-2.5 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
