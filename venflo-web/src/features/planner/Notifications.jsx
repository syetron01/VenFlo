import { useMemo, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { markReadAsync, markAllReadAsync, deleteNotificationAsync, applyRegulatoryAsync } from '../../store/notificationSlice';
import { fetchProjects } from '../../store/projectSlice';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { IconSearch } from '../../components/icons/Icons';

const SEVERITIES = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
];

const KINDS = [
  { value: 'all', label: 'All kinds' },
  { value: 'regulatory', label: 'Regulatory updates' },
  { value: 'other', label: 'Other alerts' },
];

const READ_STATES = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
];

const DATE_RANGES = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

/** Lower bound for a date-range filter; null means no bound. */
function dateCutoff(range) {
  if (range === 'all') return null;
  const now = new Date();
  if (range === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }
  return now.getTime() - (range === '7d' ? 7 : 30) * 24 * 60 * 60 * 1000;
}

/**
 * Every filter except severity, so the severity chips can count each bucket
 * against the notifications that pass the rest of the toolbar — a count of 0
 * is then the answer to "is there any point clicking this".
 */
function matchesFilters(n, { kind, read, cutoff, q }) {
  if (kind === 'regulatory' && n.Notif_Kind !== 'regulatory') return false;
  if (kind === 'other' && n.Notif_Kind === 'regulatory') return false;
  if (read === 'unread' && n.Notif_IsRead) return false;
  if (read === 'read' && !n.Notif_IsRead) return false;
  if (cutoff != null) {
    const at = n.Notif_CreatedAt ? new Date(n.Notif_CreatedAt).getTime() : NaN;
    if (Number.isNaN(at) || at < cutoff) return false;
  }
  if (q && !`${n.Notif_Title || ''} ${n.Notif_Message || ''}`.toLowerCase().includes(q)) return false;
  return true;
}

export default function Notifications() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications, applyResults } = useSelector((state) => state.notifications);
  const { projects } = useSelector((state) => state.projects);
  const dtPrefs = useDateTimePrefs();

  /* Regulatory update application, per notification: which picker is open,
     which projects are ticked, which request is in flight, and what went
     wrong. Only one picker is open at a time. */
  const [openPicker, setOpenPicker] = useState(null);
  const [selected, setSelected] = useState({});
  const [applying, setApplying] = useState(null);
  const [applyErrors, setApplyErrors] = useState({});

  /* Filter state lives with the page, as it does on the project register. */
  const [severity, setSeverity] = useState('all');
  const [kind, setKind] = useState('all');
  const [read, setRead] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [search, setSearch] = useState('');

  const userNotifs = useMemo(
    () => notifications.filter((n) => n.Notif_UserID === currentUser?.User_ID),
    [notifications, currentUser]
  );
  const categories = ['critical', 'warning', 'info'];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cutoff = dateCutoff(dateRange);
    return userNotifs.filter((n) => matchesFilters(n, { kind, read, cutoff, q }));
  }, [userNotifs, kind, read, dateRange, search]);

  const visible = useMemo(
    () => (severity === 'all' ? filtered : filtered.filter((n) => n.Notif_Type === severity)),
    [filtered, severity]
  );

  const severityCounts = useMemo(() => {
    const counts = { all: filtered.length, critical: 0, warning: 0, info: 0 };
    for (const n of filtered) if (counts[n.Notif_Type] != null) counts[n.Notif_Type] += 1;
    return counts;
  }, [filtered]);

  const filtering = Boolean(
    search.trim() || severity !== 'all' || kind !== 'all' || read !== 'all' || dateRange !== 'all'
  );

  const clearFilters = () => {
    setSeverity('all');
    setKind('all');
    setRead('all');
    setDateRange('all');
    setSearch('');
  };

  const visibleUnread = visible.filter((n) => !n.Notif_IsRead);

  /* With a filter active, "all" means everything the planner is looking at:
     the backend's read-all would quietly clear the notifications they just
     filtered away from view. */
  const handleMarkAllRead = () => {
    if (!filtering) {
      dispatch(markAllReadAsync());
      return;
    }
    Promise.allSettled(visibleUnread.map((n) => dispatch(markReadAsync(n.Notif_ID))));
  };

  // projectApi.list is already owner-scoped; keep the projects this account owns.
  const projectList = projects.filter(
    (p) => String(p.Proj_UserID ?? p.Owner_ID) === String(currentUser?.User_ID)
  );
  const selectedCount = projectList.filter((p) => selected[p.Proj_ID]).length;

  const togglePicker = (n) => {
    setApplyErrors((e) => ({ ...e, [n.Notif_ID]: '' }));
    if (openPicker === n.Notif_ID) {
      setOpenPicker(null);
      return;
    }
    setOpenPicker(n.Notif_ID);
    // Default to every project: applying to all of them is the common case.
    const next = {};
    projectList.forEach((p) => { next[p.Proj_ID] = true; });
    setSelected(next);
  };

  const toggleProject = (projId) => {
    setSelected((prev) => ({ ...prev, [projId]: !prev[projId] }));
  };

  const handleApply = async (n) => {
    const ids = projectList.filter((p) => selected[p.Proj_ID]).map((p) => p.Proj_ID);
    if (ids.length === 0) return;
    setApplying(n.Notif_ID);
    try {
      await dispatch(applyRegulatoryAsync({ notifId: n.Notif_ID, projectIds: ids })).unwrap();
      dispatch(fetchProjects());   // scores and statuses move with the re-check
      setOpenPicker(null);
    } catch (err) {
      setApplyErrors((e) => ({ ...e, [n.Notif_ID]: err || 'Could not apply the update.' }));
    } finally {
      setApplying(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-venflo-gray-900">Notifications</h1>
        <button onClick={handleMarkAllRead}
          disabled={filtering && visibleUnread.length === 0}
          className="text-sm text-venflo-blue hover:underline disabled:cursor-default disabled:text-venflo-gray-300 disabled:no-underline">
          {filtering ? `Mark Visible as Read (${visibleUnread.length})` : 'Mark All as Read'}
        </button>
      </div>

      {/* ---- Filter toolbar ---- */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-venflo-text-soft">
            <IconSearch size={15} />
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notifications"
            aria-label="Search notifications by title or message"
            className="w-full rounded-lg border border-venflo-gray-200 bg-white py-2.5 pl-9 pr-3 text-[13px] outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue"
          />
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-venflo-gray-200 bg-white p-1">
          {SEVERITIES.map((s) => (
            <button
              key={s.value}
              onClick={() => setSeverity(s.value)}
              aria-pressed={severity === s.value}
              className={`rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                severity === s.value
                  ? 'bg-venflo-blue text-white'
                  : 'text-venflo-gray-500 hover:bg-venflo-gray-50'
              }`}
            >
              {s.label}
              <span className={`ml-1.5 font-mono text-[10.5px] ${severity === s.value ? 'text-white/70' : 'text-venflo-gray-300'}`}>
                {severityCounts[s.value] ?? 0}
              </span>
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1.5">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-gray-500">
            Kind
          </span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}
            className="rounded-lg border border-venflo-gray-200 bg-white px-2.5 py-2 text-[12.5px] outline-none focus:ring-2 focus:ring-venflo-blue">
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-gray-500">
            Read
          </span>
          <select value={read} onChange={(e) => setRead(e.target.value)}
            className="rounded-lg border border-venflo-gray-200 bg-white px-2.5 py-2 text-[12.5px] outline-none focus:ring-2 focus:ring-venflo-blue">
            {READ_STATES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-gray-500">
            Date
          </span>
          <select value={dateRange} onChange={(e) => setDateRange(e.target.value)}
            className="rounded-lg border border-venflo-gray-200 bg-white px-2.5 py-2 text-[12.5px] outline-none focus:ring-2 focus:ring-venflo-blue">
            {DATE_RANGES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>
      </div>

      {categories.map((cat) => {
        const items = visible.filter((n) => n.Notif_Type === cat);
        if (items.length === 0) return null;
        return (
          <div key={cat}>
            <h2 className="text-xs uppercase tracking-wide font-semibold text-venflo-gray-500 mb-2 capitalize">{cat}</h2>
            <div className="space-y-2">
              {items.map((n) => {
                const result = applyResults[n.Notif_ID];
                const isRegulatory = n.Notif_Kind === 'regulatory';
                return (
                  <div key={n.Notif_ID}
                    className={`bg-white rounded-lg border p-4 flex items-start gap-3 transition-colors ${
                      n.Notif_IsRead ? 'border-venflo-gray-200' : 'border-l-4 border-l-venflo-blue border-venflo-gray-200'
                    }`}>
                    <span className="text-lg mt-0.5">
                      {n.Notif_Type === 'critical' ? '🔴' : n.Notif_Type === 'warning' ? '🟡' : '🔵'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className={`text-sm font-semibold ${n.Notif_IsRead ? 'text-venflo-gray-700' : 'text-venflo-gray-900'}`}>
                          {n.Notif_Title}
                        </h3>
                        {!n.Notif_IsRead && <span className="w-2 h-2 rounded-full bg-venflo-blue flex-shrink-0" />}
                      </div>
                      <p className="text-xs text-venflo-gray-500 mt-0.5">{n.Notif_Message}</p>
                      <div className="flex items-center gap-3 mt-2 flex-wrap">
                        {n.Notif_ActionLink && (
                          <Link to={n.Notif_ActionLink} className="text-xs text-venflo-blue font-semibold hover:underline">
                            {n.Notif_Action} →
                          </Link>
                        )}
                        {isRegulatory && (
                          <button onClick={() => togglePicker(n)}
                            className="text-xs font-bold text-white bg-venflo-blue rounded-md px-2.5 py-1 hover:bg-venflo-blue-light">
                            {openPicker === n.Notif_ID ? 'Close' : 'Apply to Projects…'}
                          </button>
                        )}
                        <button onClick={() => dispatch(markReadAsync(n.Notif_ID))}
                          className="text-xs text-venflo-gray-500 hover:text-venflo-gray-700">
                          {isRegulatory ? 'Acknowledge' : 'Mark Read'}
                        </button>
                        <button onClick={() => dispatch(deleteNotificationAsync(n.Notif_ID))}
                          className="text-xs text-venflo-red hover:text-red-700">
                          Delete
                        </button>
                      </div>

                      {/* Result of the last apply, kept for this session */}
                      {result && (
                        <div className="mt-2 rounded-md bg-venflo-green-tint border border-venflo-green/30 p-2.5 text-[11.5px]">
                          <p className="font-bold text-venflo-green">
                            Applied to {result.applied} project{result.applied === 1 ? '' : 's'}
                            {result.newCritical > 0
                              ? ` — ${result.newCritical} critical violation${result.newCritical === 1 ? '' : 's'} found`
                              : ' — no critical violations'}
                          </p>
                          <ul className="mt-1 space-y-0.5">
                            {result.results.map((r) => (
                              <li key={r.proj_id}>
                                <Link to={`/planner/projects/${r.proj_id}/compliance`}
                                  className="text-venflo-blue font-semibold hover:underline">
                                  {r.name}
                                </Link>
                                {r.error
                                  ? ` — ${r.error}`
                                  : ` — ${r.score}% · ${r.violations} violation${r.violations === 1 ? '' : 's'}`}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Project picker — apply the update where it matters */}
                      {isRegulatory && openPicker === n.Notif_ID && (
                        <div className="mt-2 rounded-md border border-venflo-gray-200 bg-venflo-bg p-3">
                          {projectList.length === 0 ? (
                            <p className="text-xs text-venflo-gray-500">No projects to apply this update to.</p>
                          ) : (
                            <>
                              <p className="text-[11px] font-bold uppercase tracking-wide text-venflo-gray-500 mb-1.5">
                                Re-check projects against the new thresholds
                              </p>
                              <div className="space-y-1">
                                {projectList.map((p) => (
                                  <label key={p.Proj_ID}
                                    className="flex items-center gap-2 text-xs text-venflo-gray-700 cursor-pointer">
                                    <input type="checkbox" checked={!!selected[p.Proj_ID]}
                                      onChange={() => toggleProject(p.Proj_ID)} />
                                    <span className="font-semibold">{p.Proj_Name}</span>
                                    <span className="text-venflo-gray-500">
                                      {p.Proj_ComplianceScore != null ? `${p.Proj_ComplianceScore}%` : 'not checked yet'}
                                    </span>
                                  </label>
                                ))}
                              </div>
                              {applyErrors[n.Notif_ID] && (
                                <p className="text-[11.5px] text-venflo-red mt-2">{applyErrors[n.Notif_ID]}</p>
                              )}
                              <div className="flex items-center gap-2 mt-2.5">
                                <button onClick={() => handleApply(n)}
                                  disabled={applying === n.Notif_ID || selectedCount === 0}
                                  className="text-xs font-bold text-white bg-venflo-blue rounded-md px-3 py-1.5 hover:bg-venflo-blue-light disabled:opacity-50">
                                  {applying === n.Notif_ID ? 'Re-checking…' : `Apply to Selected (${selectedCount})`}
                                </button>
                                <button onClick={() => setOpenPicker(null)}
                                  className="text-xs font-semibold text-venflo-gray-500 hover:text-venflo-gray-700">
                                  Cancel
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] text-venflo-gray-500 whitespace-nowrap">
                      {formatDate(n.Notif_CreatedAt, dtPrefs)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {userNotifs.length === 0 ? (
        <p className="text-center py-12 text-venflo-gray-500">No notifications. All caught up!</p>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-venflo-gray-200 bg-white p-10 text-center">
          <p className="text-[14px] font-bold text-venflo-gray-900">Nothing matches those filters</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-venflo-gray-500">
            Try a different search term, or widen the kind, read, and date filters.
          </p>
          <button onClick={clearFilters}
            className="mt-4 rounded-lg border border-venflo-gray-200 px-4 py-2 text-[13px] font-semibold text-venflo-gray-700 hover:bg-venflo-gray-50">
            Clear filters
          </button>
        </div>
      ) : (
        <p className="font-mono text-[11px] text-venflo-gray-500">
          Showing {visible.length} of {userNotifs.length}
          {filtering && (
            <>
              {' · '}
              <button onClick={clearFilters} className="font-semibold text-venflo-blue hover:underline">
                clear filters
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
