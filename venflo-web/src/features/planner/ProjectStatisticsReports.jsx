import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { fetchProjectStats } from '../../store/projectSlice';
import { projectApi } from '../../api/endpoints';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

/**
 * Project Statistics & Reports — the version register.
 *
 * One reading per saved version: the headline metrics with their movement
 * since v1, then the version-by-version table of what changed. A NULL metric
 * renders as "—", never 0: "not measured" and "scored zero" are different
 * claims, and only the rule engine's safety score is measured today.
 */

const pct = (value) => (value == null ? '—' : `${Math.round(value)}%`);

function sinceV1(stats, key) {
  const values = stats.map((v) => v[key]).filter((v) => v != null);
  if (values.length < 2) return '—';
  const diff = Math.round(values[values.length - 1] - values[0]);
  if (diff === 0) return 'no change since v1';
  return `${diff > 0 ? '+' : ''}${diff} since v1`;
}

export default function ProjectStatisticsReports() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const prefs = useDateTimePrefs();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects, projectStats } = useSelector((state) => state.projects);
  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const stats = projectStats[id] || [];
  const isFree = currentUser?.User_Tier === 'free';

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    dispatch(fetchProjectStats(Number(id)))
      .unwrap()
      .catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dispatch, id, reloadKey]);

  const handleExport = async () => {
    if (isFree || stats.length === 0) return;
    setExporting(true);
    try {
      await projectApi.exportVersions(id);
      setToast('Version history downloaded.');
    } catch (err) {
      setToast(err.message || 'Could not export the version history.');
    } finally {
      setExporting(false);
      setTimeout(() => setToast(''), 2800);
    }
  };

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-venflo-gray-500">Project not found.</p>
        <Link to="/planner/projects" className="text-venflo-blue text-sm hover:underline">Back to Projects</Link>
      </div>
    );
  }

  const latest = stats[stats.length - 1] || null;
  const cards = [
    {
      label: 'Layout Accuracy',
      value: latest?.layoutAccuracy,
      change: sinceV1(stats, 'layoutAccuracy'),
    },
    {
      label: 'Safety Compliance',
      value: latest?.safetyCompliance ?? project.Proj_ComplianceScore,
      change: sinceV1(stats, 'safetyCompliance'),
    },
    {
      label: 'Optimization',
      value: latest?.optimization ?? project.Proj_OptimizationScore,
      change: sinceV1(stats, 'optimization'),
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link to={`/planner/projects/${id}/editor`} className="text-sm text-venflo-blue hover:underline">← Back to Editor</Link>
          <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">
            Project Statistics &amp; Reports — {project.Proj_Name}
          </h1>
        </div>
        <button
          onClick={handleExport}
          disabled={isFree || exporting || stats.length === 0}
          title={isFree ? 'Premium feature — upgrade in Account Settings' : undefined}
          className="shrink-0 bg-white border border-venflo-border rounded-lg px-4 py-2 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
        >
          {exporting ? 'Preparing…' : `${isFree ? '🔒 ' : ''}Export CSV`}
        </button>
      </div>

      {toast && (
        <div aria-live="polite" className="rounded-lg border border-venflo-border bg-white p-3 text-[13px] font-semibold text-venflo-text">
          {toast}
        </div>
      )}

      {/* Headline metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cards.map((m) => (
          <div key={m.label} className="bg-white rounded-xl border border-venflo-gray-200 p-5">
            <p className="text-xs text-venflo-gray-500 uppercase">{m.label}</p>
            <p className="text-3xl font-bold text-venflo-gray-900 mt-1">{pct(m.value)}</p>
            <p className="text-xs text-venflo-text-soft mt-1">{m.change}</p>
          </div>
        ))}
      </div>

      {/* Version history */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-2">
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
              A first version is saved automatically when the project gets its first asset.
              After that, use <b>Save version</b> in the Layout Editor or Constraint Analysis
              to checkpoint the layout and explain why.
            </p>
            <Link to={`/planner/projects/${id}/editor`}
                  className="mt-4 inline-block rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light">
              Open the editor
            </Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-venflo-gray-50 border-b border-venflo-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-semibold">Version</th>
                <th className="text-left px-4 py-3 font-semibold">Date</th>
                <th className="text-left px-4 py-3 font-semibold">Accuracy</th>
                <th className="text-left px-4 py-3 font-semibold">Compliance</th>
                <th className="text-left px-4 py-3 font-semibold">Optimization</th>
                <th className="text-left px-4 py-3 font-semibold">Changes</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((v) => (
                <tr key={v.version} className="border-b border-venflo-gray-100 align-top">
                  <td className="px-4 py-3 font-medium">v{v.version}</td>
                  <td className="px-4 py-3 text-venflo-gray-500 whitespace-nowrap">
                    {v.date ? formatDate(v.date, prefs) : '—'}
                  </td>
                  <td className="px-4 py-3">{pct(v.layoutAccuracy)}</td>
                  <td className="px-4 py-3">{pct(v.safetyCompliance)}</td>
                  <td className="px-4 py-3">{pct(v.optimization)}</td>
                  <td className="px-4 py-3 text-venflo-gray-500 text-xs">{v.changes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
