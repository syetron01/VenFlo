import { useEffect, useRef, useState } from 'react';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { useSelector, useDispatch } from 'react-redux';
import { fetchProjects, fetchProjectStats, setProjectVersion } from '../../store/projectSlice';
import { projectApi } from '../../api/endpoints';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

/**
 * Version history for one project, opened from the Layout Editor menu or the
 * project register's Version column: the version-by-version table of what
 * changed, with non-destructive restore to any saved version. Compliance is
 * the rule engine's score at that save; a NULL renders as "—", never 0.
 */

const pct = (value) => (value == null ? '—' : `${Math.round(value)}%`);

export default function VersionHistoryModal({ project, onClose, onRestored, canRestore = true }) {
  const dispatch = useDispatch();
  const prefs = useDateTimePrefs();
  const { currentUser } = useSelector((state) => state.auth);
  const { projectStats } = useSelector((state) => state.projects);
  const stats = projectStats[project.Proj_ID] || [];
  const [statsPage,setStatsPage]=useState(1);
  const pagedStats=pageSlice(stats,statsPage);
  const isFree = currentUser?.User_Tier === 'free';

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [confirmVersion, setConfirmVersion] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const dialogRef = useRef(null);

  const latestVersion = stats.reduce((max, v) => Math.max(max, v.version ?? 0), 0);
  const busy = exporting || restoring;

  useEffect(() => { dialogRef.current?.focus(); }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    dispatch(fetchProjectStats(project.Proj_ID))
      .unwrap()
      .catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dispatch, project.Proj_ID, reloadKey]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const handleExport = async () => {
    if (isFree || busy || stats.length === 0) return;
    setExporting(true);
    setExportError('');
    try {
      await projectApi.exportVersions(project.Proj_ID);
    } catch (err) {
      setExportError(err?.message || 'Could not export the version history.');
    } finally {
      setExporting(false);
    }
  };

  const handleRestore = async () => {
    if (confirmVersion == null || busy) return;
    setRestoring(true);
    setRestoreError('');
    try {
      const restored = await projectApi.restoreVersion(project.Proj_ID, confirmVersion);
      dispatch(setProjectVersion({ projectId: project.Proj_ID, version: restored.ProjV_Version }));
      dispatch(fetchProjects());
      await dispatch(fetchProjectStats(project.Proj_ID)).unwrap().catch(() => {});
      const sourceVersion = confirmVersion;
      setConfirmVersion(null);
      if (onRestored) await onRestored(restored, sourceVersion);
    } catch (err) {
      setRestoreError(err?.message || `Could not restore v${confirmVersion}. Try again.`);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />

      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="version-history-title" tabIndex={-1}
           className="relative z-10 max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="version-history-title" className="text-[16px] font-bold text-venflo-text">
              Version History
            </h2>
            <p className="mt-0.5 text-[12px] text-venflo-text-soft">{project.Proj_Name}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExport}
              disabled={isFree || busy || stats.length === 0}
              title={isFree ? 'Premium feature — upgrade in Account Settings' : undefined}
              className="rounded-lg border border-venflo-border px-3.5 py-2 text-[12.5px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
            >
              {exporting ? 'Preparing…' : `${isFree ? '🔒 ' : ''}Export CSV`}
            </button>
            <button onClick={onClose} disabled={busy} aria-label="Close"
                    className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text">
              ✕
            </button>
          </div>
        </div>

        {(exportError || restoreError) && (
          <p role="alert" className="mt-3 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {restoreError || exportError}
          </p>
        )}

        {confirmVersion != null && (
          <div role="region" aria-label="Confirm restore" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-venflo-blue/25 bg-venflo-blue-tint/50 px-4 py-3">
            <p className="text-[12.5px] leading-relaxed text-venflo-text">
              Restore <b>v{confirmVersion}</b>? Your current layout will be replaced and logged as <b>v{latestVersion + 1}</b> so nothing in your history is lost.
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleRestore}
                disabled={restoring}
                className="rounded-lg bg-venflo-blue px-3.5 py-1.5 text-[12px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50"
              >
                {restoring ? 'Restoring…' : `Restore v${confirmVersion}`}
              </button>
              <button
                type="button"
                onClick={() => { setConfirmVersion(null); setRestoreError(''); }}
                disabled={restoring}
                className="rounded-lg border border-venflo-border bg-white px-3 py-1.5 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Version table */}
        <div className="mt-4 overflow-x-auto rounded-xl border border-venflo-gray-200 bg-white">
          {loading ? (
            <div className="space-y-2 p-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-5 animate-pulse rounded bg-venflo-gray-100" />
              ))}
            </div>
          ) : loadFailed ? (
            <div className="p-10 text-center">
              <p className="text-[14px] font-bold text-venflo-text">Could not load the version history</p>
              <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
                The server did not answer. Check your connection and try again.
              </p>
              <button onClick={() => setReloadKey((k) => k + 1)}
                      className="mt-4 rounded-lg border border-venflo-border px-4 py-2 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50">
                Try again
              </button>
            </div>
          ) : stats.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-[14px] font-bold text-venflo-text">No versions recorded yet</p>
              <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
                Every project starts at v1 when it is created. Use <b>Save Version</b>{' '}
                in the Layout Editor or Violation Check to record later checkpoints.
              </p>
            </div>
          ) : (
            <>
            <table className="w-full text-sm">
              <thead className="border-b border-venflo-gray-200 bg-venflo-gray-50">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Version</th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Date</th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Compliance</th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Changes</th>
                  {canRestore && <th scope="col" className="px-4 py-3 text-right font-semibold">Action</th>}
                </tr>
              </thead>
              <tbody>
                {pagedStats.map((v) => {
                  const isCurrent = v.version === latestVersion;
                  return (
                    <tr key={v.version} className="border-b border-venflo-gray-100 align-top last:border-b-0">
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        v{v.version}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-venflo-gray-500">
                        {v.date ? formatDate(v.date, prefs) : '—'}
                      </td>
                      <td className="px-4 py-3">{pct(v.safetyCompliance)}</td>
                      <td className="px-4 py-3 text-xs text-venflo-gray-500">{v.changes}</td>
                      {canRestore && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {isCurrent ? (
                            <span className="inline-flex items-center rounded-full bg-venflo-blue-tint px-2.5 py-0.5 text-[11px] font-semibold text-venflo-blue">
                              Current
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => { setConfirmVersion(v.version); setRestoreError(''); }}
                              disabled={busy}
                              className="rounded-lg border border-venflo-border px-2.5 py-1 text-[11.5px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
                            >
                              Restore
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <TablePagination page={statsPage} total={stats.length} onPageChange={setStatsPage} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
