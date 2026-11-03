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
  const [statsPage,setStatsPage]=useState(1);
  const statsList=stats||[];
  const pagedStats=pageSlice(statsList,statsPage);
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

  const lockTitle = isFree ? 'Premium feature — upgrade in Account Settings' : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Project + venue details */}
        <section className="rounded-xl border border-venflo-border bg-white p-4">
          <h2 className="text-[13px] font-bold text-venflo-text mb-3">Project & Venue</h2>
          <dl className="grid grid-cols-[130px_1fr] gap-y-2 text-[12.5px]">
            <dt className="text-venflo-text-soft font-semibold">Project</dt><dd className="text-venflo-text">{project.Proj_Name}</dd>
            <dt className="text-venflo-text-soft font-semibold">Venue</dt><dd className="text-venflo-text">{project.Proj_VenueName || 'Not recorded'}</dd>
            <dt className="text-venflo-text-soft font-semibold">Event date</dt><dd className="text-venflo-text">{project.Proj_EventDate || 'Not scheduled'}</dd>
            <dt className="text-venflo-text-soft font-semibold">Dimensions</dt><dd className="text-venflo-text">{dimensions(project, venueType)}</dd>
            <dt className="text-venflo-text-soft font-semibold">Occupancy</dt>
            <dd className="text-venflo-text">
              {project.Proj_Occupancy != null ? `${project.Proj_Occupancy} persons` : 'Not set'}
            </dd>
            <dt className="text-venflo-text-soft font-semibold">Occupancy Classification</dt>
            <dd className="text-venflo-text">
              {OCCUPANCY_LABELS[project.Proj_OccupancyClass] || (project.Proj_OccupancyClass ? project.Proj_OccupancyClass : 'Not assessed')}
            </dd>
            <dt className="text-venflo-text-soft font-semibold">Latest version</dt><dd className="text-venflo-text">v{project.Proj_Version}</dd>
            <dt className="text-venflo-text-soft font-semibold">Last checked</dt>
            <dd className="text-venflo-text">
              {project.Proj_LastCheckedAt ? formatDate(project.Proj_LastCheckedAt, prefs) : 'Never checked'}
            </dd>
          </dl>
        </section>

        {/* Score trend */}
        <section className="rounded-xl border border-venflo-border bg-white p-4">
          <h2 className="text-[13px] font-bold text-venflo-text mb-3">Compliance-Score Trend</h2>
          {loading ? (
            <div className="h-[110px] animate-pulse rounded bg-venflo-gray-100" />
          ) : (
            <ScoreTrend versions={stats || []} />
          )}
        </section>
      </div>

      {/* Version table */}
      <section className="rounded-xl border border-venflo-border bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-venflo-border">
          <h2 className="text-[13px] font-bold text-venflo-text">Saved-Version History</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onGenerate({ Rprt_Type: 'Project Statistics', Rprt_Format: 'CSV' })}
              disabled={isFree || generating}
              title={lockTitle}
              className="rounded-lg border border-venflo-border px-3.5 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
            >
              {generating ? 'Generating…' : `${isFree ? '🔒 ' : ''}Export CSV`}
            </button>
            <button
              onClick={() => onGenerate({ Rprt_Type: 'Project Statistics', Rprt_Format: 'PDF' })}
              disabled={isFree || generating}
              title={lockTitle}
              className="rounded-lg bg-venflo-blue px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-venflo-blue-light disabled:opacity-50"
            >
              {generating ? 'Generating…' : `${isFree ? '🔒 ' : ''}Export PDF`}
            </button>
          </div>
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
          <table className="w-full text-sm">
            <thead className="border-b border-venflo-gray-200 bg-venflo-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Version</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Date</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Compliance</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Change summary</th>
              </tr>
            </thead>
            <tbody>
              {pagedStats.map((v) => (
                <tr key={v.version} className="border-b border-venflo-gray-100 align-top last:border-b-0">
                  <td className="px-4 py-3 font-medium">v{v.version}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-venflo-gray-500">
                    {v.date ? formatDate(v.date, prefs) : '—'}
                  </td>
                  <td className="px-4 py-3">{pct(v.safetyCompliance)}</td>
                  <td className="px-4 py-3 text-xs text-venflo-gray-500">{v.changes || 'No change summary recorded.'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <TablePagination page={statsPage} total={statsList.length} onPageChange={setStatsPage} />
          </>
        )}
      </section>

      <p className="text-[11px] text-venflo-text-soft leading-relaxed">
        Layout accuracy and optimization scores are not shown because the current engine
        does not compute them. Compliance is measured when a version is saved.
      </p>
    </div>
  );
}
