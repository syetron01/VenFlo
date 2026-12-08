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
  const W = 720;
  const H = 180;
  const LEFT = 34;
  const RIGHT = 12;
  const TOP = 16;
  const BOTTOM = 14;
  const plotW = W - LEFT - RIGHT;
  const plotH = H - TOP - BOTTOM;
  const x = (i) => (measured.length === 1
    ? LEFT + plotW / 2
    : LEFT + (i / (measured.length - 1)) * plotW);
  const y = (score) => TOP + (1 - score / 100) * plotH;
  const points = measured.map((v, i) => `${x(i)},${y(v.safetyCompliance)}`).join(' ');
  const ticks = [0, 25, 50, 75, 100];

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Compliance score trend">
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={LEFT}
              y1={y(tick)}
              x2={W - RIGHT}
              y2={y(tick)}
              strokeWidth="1"
              className="stroke-venflo-border"
            />
            <text
              x={LEFT - 6}
              y={y(tick) + 3}
              textAnchor="end"
              fontSize="9"
              className="fill-venflo-text-soft"
            >
              {tick}
            </text>
          </g>
        ))}
        {measured.length > 1 && (
          <polyline
            points={points}
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-venflo-blue"
          />
        )}
        {measured.map((v, i) => (
          <g key={v.version}>
            <circle cx={x(i)} cy={y(v.safetyCompliance)} r="3" className="fill-venflo-blue" />
            <text
              x={x(i)}
              y={Math.max(TOP + 8, y(v.safetyCompliance) - 8)}
              textAnchor="middle"
              fontSize="9"
              fontWeight="600"
              className="fill-venflo-blue"
            >
              v{v.version}
            </text>
          </g>
        ))}
      </svg>
      <p className="mt-1 text-center text-[10.5px] font-semibold text-venflo-text-soft">
        compliance score (0–100)
      </p>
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
      <section className="rounded-[16px] bg-venflo-blue p-5 text-white sm:p-6">
        <p className="font-['JetBrains_Mono'] text-[10px] font-semibold uppercase tracking-[0.14em] text-venflo-navy-tint">
          Project &amp; Venue
        </p>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[24px] font-bold leading-tight text-white sm:text-[28px]">
            {project.Proj_Name}
          </h2>
          <span className="text-[12.5px] font-medium text-white/80 sm:text-[13px]">
            Venue: {project.Proj_VenueName || 'Not recorded'}
          </span>
        </div>

        <div aria-hidden="true" className="mt-4 border-t border-white/15" />

        <dl className="mt-4 grid grid-cols-1 gap-y-3">
          <div className="grid grid-cols-1 items-baseline gap-x-6 gap-y-0.5 sm:grid-cols-[170px_1fr]">
            <dt className="font-['JetBrains_Mono'] text-[10px] font-bold uppercase tracking-[0.12em] text-venflo-navy-tint">Event date</dt>
            <dd className="text-[13.5px] font-normal leading-snug text-white/90">{project.Proj_EventDate || 'Not scheduled'}</dd>
          </div>
          <div className="grid grid-cols-1 items-baseline gap-x-6 gap-y-0.5 sm:grid-cols-[170px_1fr]">
            <dt className="font-['JetBrains_Mono'] text-[10px] font-bold uppercase tracking-[0.12em] text-venflo-navy-tint">Dimensions</dt>
            <dd className="text-[13.5px] font-normal leading-snug text-white/90">{dimensions(project, venueType)}</dd>
          </div>
          <div className="grid grid-cols-1 items-baseline gap-x-6 gap-y-0.5 sm:grid-cols-[170px_1fr]">
            <dt className="font-['JetBrains_Mono'] text-[10px] font-bold uppercase tracking-[0.12em] text-venflo-navy-tint">Occupancy</dt>
            <dd className="text-[13.5px] font-normal leading-snug text-white/90">
              {project.Proj_Occupancy != null ? `${project.Proj_Occupancy} persons` : 'Not set'}
            </dd>
          </div>
          <div className="grid grid-cols-1 items-baseline gap-x-6 gap-y-0.5 sm:grid-cols-[170px_1fr]">
            <dt className="font-['JetBrains_Mono'] text-[10px] font-bold uppercase tracking-[0.12em] text-venflo-navy-tint">Occupancy Classification</dt>
            <dd className="text-[13.5px] font-normal leading-snug text-white/90">
              {OCCUPANCY_LABELS[project.Proj_OccupancyClass] || (project.Proj_OccupancyClass ? project.Proj_OccupancyClass : 'Not assessed')}
            </dd>
          </div>
          <div className="grid grid-cols-1 items-baseline gap-x-6 gap-y-0.5 sm:grid-cols-[170px_1fr]">
            <dt className="font-['JetBrains_Mono'] text-[10px] font-bold uppercase tracking-[0.12em] text-venflo-navy-tint">Latest version</dt>
            <dd className="text-[13.5px] font-normal leading-snug text-white/90">v{project.Proj_Version}</dd>
          </div>
          <div className="grid grid-cols-1 items-baseline gap-x-6 gap-y-0.5 sm:grid-cols-[170px_1fr]">
            <dt className="font-['JetBrains_Mono'] text-[10px] font-bold uppercase tracking-[0.12em] text-venflo-navy-tint">Last checked</dt>
            <dd className="text-[13.5px] font-normal leading-snug text-white/90">
              {project.Proj_LastCheckedAt ? formatDate(project.Proj_LastCheckedAt, prefs) : 'Never checked'}
            </dd>
          </div>
        </dl>
      </section>

      {/* ── Block B: latest version, last checked, and the score trend ── */}
      <section className="rounded-[16px] border border-venflo-border bg-white p-6">
        <h2 className="text-[13px] font-bold text-venflo-text">Compliance-Score Trend</h2>
        <div className="mt-4">
          {loading ? (
            <div className="h-[180px] animate-pulse rounded bg-venflo-gray-100" />
          ) : (
            <ScoreTrend versions={stats || []} />
          )}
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
