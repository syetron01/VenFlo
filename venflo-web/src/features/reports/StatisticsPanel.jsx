import { useEffect, useState } from 'react';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { useDispatch, useSelector } from 'react-redux';
import { fetchProjectStats } from '../../store/projectSlice';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { resolveVenueGeometry } from '../../utils/venueGeometry';

const pct = (value) => (value == null ? 'Not measured' : `${Math.round(value)}%`);

const OCCUPANCY_LABELS = {
  'A-1': 'Concentrated assembly without fixed seats — 0.65 m²/person',
  'A-2': 'Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person',
};

function dimensions(project, venueType) {
  const { width: w, height: h, usingDefaults } = resolveVenueGeometry(project, venueType);
  // usingDefaults means nobody has measured this venue — not that the engine
  // would use a 20×15 room.
  if (usingDefaults) return 'Not measured';
  return `${w.toFixed(1)} m × ${h.toFixed(1)} m (${(w * h).toFixed(1)} m²)`;
}

function ScoreTrend({ versions }) {
  const measured = (versions || [])
    .filter((v) => v.safetyCompliance != null)
    .sort((a, b) => a.version - b.version);

  if (measured.length === 0) {
    return (
      <p className="text-[12px] text-venflo-text-soft leading-relaxed">
        Compliance has not been measured yet. The initial version is saved before the rule
        engine runs — save a version after a compliance check to start the trend.
      </p>
    );
  }
  if (measured.length === 1) {
    return (
      <p className="text-[12px] text-venflo-text-soft leading-relaxed">
        Only v{measured[0].version} has a measured score ({Math.round(measured[0].safetyCompliance)}%).
        A trend needs at least two measured versions.
      </p>
    );
  }

  const W = 360;
  const H = 90;
  const PAD = 12;
  const x = (i) => PAD + (i / (measured.length - 1)) * (W - PAD * 2);
  const y = (score) => H - PAD - (score / 100) * (H - PAD * 2);
  const points = measured.map((v, i) => `${x(i)},${y(v.safetyCompliance)}`).join(' ');

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="90" role="img" aria-label="Compliance score trend">
        <line x1={PAD} y1={y(100)} x2={W - PAD} y2={y(100)} stroke="#E2E5EE" strokeWidth="1" />
        <line x1={PAD} y1={y(50)} x2={W - PAD} y2={y(50)} stroke="#E2E5EE" strokeWidth="1" strokeDasharray="3 3" />
        <line x1={PAD} y1={y(0)} x2={W - PAD} y2={y(0)} stroke="#E2E5EE" strokeWidth="1" />
        <polyline points={points} fill="none" stroke="#1A2B6D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {measured.map((v, i) => (
          <circle key={v.version} cx={x(i)} cy={y(v.safetyCompliance)} r="3" fill="#1A2B6D" />
        ))}
      </svg>
      <div className="flex items-center justify-between text-[10.5px] text-venflo-text-soft font-semibold">
        <span>v{measured[0].version}</span>
        <span>compliance score (0–100)</span>
        <span>v{measured[measured.length - 1].version}</span>
      </div>
    </div>
  );
}

export default function StatisticsPanel({ project, venueType, isFree, generating, onGenerate }) {
  const dispatch = useDispatch();
  const prefs = useDateTimePrefs();
  const { projectStats } = useSelector((state) => state.projects);
  const stats = projectStats[project.Proj_ID];
  const [statsPage, setStatsPage] = useState(1);
  const statsList = stats || [];
  const pagedStats = pageSlice(statsList, statsPage);
  const [loading, setLoading] = useState(!stats);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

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

  const lockTitle = isFree ? 'Premium feature — upgrade in Billing' : undefined;

  return (
    <div className="flex flex-col gap-5">
      {/* ── Block A: solid navy project identity and venue details ── */}
      <section className="rounded-[16px] bg-venflo-blue p-6 text-white sm:p-8">
        <p className="font-['JetBrains_Mono'] text-[10px] font-semibold uppercase tracking-[0.14em] text-venflo-navy-tint">
          Project &amp; Venue
        </p>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[32px] font-bold leading-tight text-white sm:text-[40px]">
            {project.Proj_Name}
          </h2>
          <span className="text-[14px] font-medium text-white/80 sm:text-[15px]">
            Venue: {project.Proj_VenueName || 'Not recorded'}
          </span>
        </div>

        <div aria-hidden="true" className="mt-6 border-t border-white/15" />

        <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-3">
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-venflo-navy-tint/80">Event date</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-white">{project.Proj_EventDate || 'Not scheduled'}</dd>
          </div>
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-venflo-navy-tint/80">Dimensions</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-white">{dimensions(project, venueType)}</dd>
          </div>
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-venflo-navy-tint/80">Occupancy</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-white">
              {project.Proj_Occupancy != null ? `${project.Proj_Occupancy} persons` : 'Not set'}
            </dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-venflo-navy-tint/80">Occupancy Classification</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-white">
              {OCCUPANCY_LABELS[project.Proj_OccupancyClass] || (project.Proj_OccupancyClass ? project.Proj_OccupancyClass : 'Not assessed')}
            </dd>
          </div>
        </dl>
      </section>

      {/* ── Block B: latest version, last checked, and the score trend ── */}
      <section className="rounded-[16px] border border-venflo-border bg-white p-6">
        <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-venflo-text-soft">Latest version</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-venflo-gray-900">v{project.Proj_Version}</dd>
          </div>
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-venflo-text-soft">Last checked</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-venflo-gray-900">
              {project.Proj_LastCheckedAt ? formatDate(project.Proj_LastCheckedAt, prefs) : 'Never checked'}
            </dd>
          </div>
        </dl>

        <div className="mt-6">
          <h2 className="text-[13px] font-bold text-venflo-text">Compliance-Score Trend</h2>
          <div className="mt-4">
            {loading ? (
              <div className="h-[110px] animate-pulse rounded bg-venflo-gray-100" />
            ) : (
              <ScoreTrend versions={stats || []} />
            )}
          </div>
        </div>
      </section>

      {/* ── Block C: saved-version history ── */}
      <section className="overflow-hidden rounded-[16px] border border-venflo-border bg-white">
        <div className="flex items-center justify-between border-b border-venflo-border px-6 py-4">
          <h2 className="text-[13px] font-bold text-venflo-text">Saved-Version History</h2>
          <button
            onClick={() => onGenerate({ Rprt_Type: 'Project Statistics', Rprt_Format: 'PDF' })}
            disabled={isFree || generating}
            title={lockTitle}
            className="rounded-lg bg-venflo-blue px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-venflo-blue-light disabled:opacity-50"
          >
            {generating ? 'Generating…' : `${isFree ? '🔒 ' : ''}Export PDF`}
          </button>
        </div>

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
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-4 rounded-lg border border-venflo-border px-4 py-2 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50"
            >
              Try again
            </button>
          </div>
        ) : (stats || []).length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-[14px] font-bold text-venflo-text">No versions recorded yet</p>
            <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
              Every project starts at v1 when it is created. Save a version in the Layout
              Editor or Violation Check to record later checkpoints.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-venflo-bg text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                    <th className="px-6 py-3 font-semibold">Version</th>
                    <th className="px-6 py-3 font-semibold">Date</th>
                    <th className="px-6 py-3 font-semibold">Compliance</th>
                    <th className="px-6 py-3 font-semibold">Change summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-venflo-border">
                  {pagedStats.map((v) => (
                    <tr key={v.version} className="h-14">
                      <td className="px-6 text-[13px] font-medium text-venflo-gray-900">v{v.version}</td>
                      <td className="whitespace-nowrap px-6 text-[13px] text-venflo-text-soft">
                        {v.date ? formatDate(v.date, prefs) : '—'}
                      </td>
                      <td className="px-6 text-[13px] text-venflo-gray-900">{pct(v.safetyCompliance)}</td>
                      <td className="px-6 text-[12.5px] text-venflo-text-soft">{v.changes || 'No change summary recorded.'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination page={statsPage} total={statsList.length} onPageChange={setStatsPage} />
          </>
        )}

        <p className="px-6 pb-5 pt-3 text-[11px] leading-relaxed text-venflo-text-soft">
          Layout accuracy and optimization scores are not shown because the current engine
          does not compute them. Compliance is measured when a version is saved.
        </p>
      </section>
    </div>
  );
}
