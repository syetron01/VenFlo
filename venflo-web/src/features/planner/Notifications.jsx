import { useMemo, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { markReadAsync, markAllReadAsync, deleteNotificationAsync, applyRegulatoryAsync } from '../../store/notificationSlice';
import { fetchProjects } from '../../store/projectSlice';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { toast } from '../../utils/toast';
import { IconSearch, IconWarning, IconAlertCircle, IconInfo } from '../../components/icons/Icons';

const SEVERITIES = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
];

const SEVERITY_META = {
  critical: {
    tile: 'bg-[#FDECEC] text-[#DC2626]',
    bar: 'bg-[#DC2626]',
    dot: 'bg-[#DC2626]',
    Icon: IconWarning,
  },
  warning: {
    tile: 'bg-[#FFF3D6] text-[#B45309]',
    bar: 'bg-[#F2A71B]',
    dot: 'bg-[#F2A71B]',
    Icon: IconAlertCircle,
  },
  info: {
    tile: 'bg-venflo-blue-tint text-venflo-blue',
    bar: 'bg-venflo-blue',
    dot: 'bg-venflo-blue',
    Icon: IconInfo,
  },
};

const actionPrimary = 'inline-flex items-center gap-1 rounded-full bg-venflo-blue-tint px-3 py-1.5 text-xs font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue/15 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45';
const actionGhost = 'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#4B5B7C] transition-colors hover:bg-venflo-blue-tint hover:text-venflo-blue focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45';
const actionDelete = 'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#B42318] transition-colors hover:bg-[#FDECEC] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45';

const KINDS = [
  { value: 'all', label: 'All kinds' },
  { value: 'critical', label: 'Critical violations' },
  { value: 'simulation', label: 'Simulations' },
  { value: 'regulatory', label: 'Regulatory updates' },
  { value: 'other', label: 'Other alerts' },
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
/* Kinds the toolbar names explicitly. Anything else falls under "Other", so a
   new server-side kind never disappears from every filter at once. */
const NAMED_KINDS = new Set(['regulatory', 'critical', 'simulation']);

function matchesFilters(n, { kind, cutoff, q }) {
  if ((kind === 'regulatory' || kind === 'critical' || kind === 'simulation') && n.Notif_Kind !== kind) {
    return false;
  }
  if (kind === 'other' && NAMED_KINDS.has(n.Notif_Kind)) return false;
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
  const { notifications, applyResults, latestIds = [] } = useSelector((state) => state.notifications);
  const { projects } = useSelector((state) => state.projects);
  const dtPrefs = useDateTimePrefs();

  /* Regulatory update application, per notification: which picker is open,
     which projects are ticked, which request is in flight, and what went
     wrong. Only one picker is open at a time. */
  const [openPicker, setOpenPicker] = useState(null);
  const [selected, setSelected] = useState({});
  const [applying, setApplying] = useState(null);
  const [acknowledgingId, setAcknowledgingId] = useState(null);
  const [applyErrors, setApplyErrors] = useState({});

  /* Filter state lives with the page, as it does on the project register. */
  const [severity, setSeverity] = useState('all');
  const [kind, setKind] = useState('all');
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
    return userNotifs.filter((n) => matchesFilters(n, { kind, cutoff, q }));
  }, [userNotifs, kind, dateRange, search]);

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
    search.trim() || severity !== 'all' || kind !== 'all' || dateRange !== 'all'
  );

  const clearFilters = () => {
    setSeverity('all');
    setKind('all');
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

  const handleMarkRead = async (n) => {
    if (acknowledgingId === n.Notif_ID) return;
    const isReg = n.Notif_Kind === 'regulatory';
    setAcknowledgingId(n.Notif_ID);
    try {
      await dispatch(markReadAsync({ notifId: n.Notif_ID, isRegulatory: isReg })).unwrap();
      toast.success(isReg ? 'Regulatory update acknowledged.' : 'Notification marked as read.');
    } catch (err) {
      toast.error(err || (isReg ? 'Could not acknowledge notification.' : 'Could not mark notification as read.'));
    } finally {
      setAcknowledgingId(null);
    }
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold text-venflo-blue-dark">Notifications</h1>
        <button onClick={handleMarkAllRead}
          disabled={filtering && visibleUnread.length === 0}
          className="rounded-full bg-venflo-blue px-[18px] py-[11px] text-[13px] font-semibold text-white shadow-[0_8px_20px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)] transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:cursor-default disabled:opacity-50">
          {filtering ? `Mark Visible as Read (${visibleUnread.length})` : 'Mark All as Read'}
        </button>
      </div>

      {/* ---- Filter toolbar ---- */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-full border border-[#DCE6F7] bg-white p-1">
          {SEVERITIES.map((s) => (
            <button
              key={s.value}
              onClick={() => setSeverity(s.value)}
              aria-pressed={severity === s.value}
              className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${
                severity === s.value
                  ? 'bg-venflo-blue text-white shadow-[0_4px_12px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)]'
                  : 'text-[#4B5B7C] hover:bg-venflo-blue-tint'
              }`}
            >
              {s.label}
              <span className={`ml-1.5 text-[10.5px] font-semibold ${severity === s.value ? 'text-white/70' : 'text-[#4B5B7C]'}`}>
                {severityCounts[s.value] ?? 0}
              </span>
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1.5">
          <span className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#4B5B7C]">
            Kind
          </span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}
            className="rounded-full border border-[#DCE6F7] bg-white px-3 py-2 text-[12.5px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45">
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#4B5B7C]">
            Date
          </span>
          <select value={dateRange} onChange={(e) => setDateRange(e.target.value)}
            className="rounded-full border border-[#DCE6F7] bg-white px-3 py-2 text-[12.5px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45">
            {DATE_RANGES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>

        <div className="relative ml-auto w-full min-w-[200px] max-w-[380px]">
          <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5B7C]">
            <IconSearch size={15} />
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notifications"
            aria-label="Search notifications by title or message"
            className="h-10 w-full rounded-full border border-[#DCE6F7] bg-white pl-10 pr-3.5 text-[13px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          />
        </div>
      </div>

      {categories.map((cat) => {
        const items = visible.filter((n) => n.Notif_Type === cat);
        if (items.length === 0) return null;
        const meta = SEVERITY_META[cat] || SEVERITY_META.info;
        return (
          <div key={cat}>
            <h2 className="mb-2 flex items-center gap-2 font-['JetBrains_Mono'] text-xs font-semibold uppercase tracking-[0.14em] text-[#4B5B7C]">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${meta.dot}`} />
              {cat}
            </h2>
            <div className="space-y-2">
              {items.map((n) => {
                const result = applyResults[n.Notif_ID];
                const isRegulatory = n.Notif_Kind === 'regulatory';
                const itemMeta = SEVERITY_META[n.Notif_Type] || SEVERITY_META.info;
                const SeverityIcon = itemMeta.Icon;
                const unread = !n.Notif_IsRead;
                // Only rows that arrived since the last poll animate; a row
                // that merely got re-rendered by a filter must sit still.
                const isNew = latestIds.includes(n.Notif_ID);
                return (
                  <div key={n.Notif_ID}
                    data-new={isNew ? 'true' : undefined}
                    className={`notification-card relative flex items-start gap-3 overflow-hidden rounded-[20px] border p-4 transition-[transform,box-shadow] duration-[180ms] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_color-mix(in_srgb,var(--color-venflo-blue)_14%,transparent)] ${
                      unread ? 'border-venflo-blue/30 bg-venflo-blue-tint/40' : 'border-[#DCE6F7] bg-white'
                    }`}>
                    {unread && (
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-[5px] ${itemMeta.bar}`} />
                    )}
                    <span aria-hidden="true" className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${itemMeta.tile} [&_svg]:h-[18px] [&_svg]:w-[18px]`}>
                      <SeverityIcon />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className={`text-sm text-venflo-blue-dark ${unread ? 'font-bold' : 'font-semibold'}`}>
                          {n.Notif_Title}
                        </h3>
                        {unread && <span aria-hidden="true" className="h-[9px] w-[9px] shrink-0 rounded-full bg-venflo-blue" />}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#3B4C70]">{n.Notif_Message}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {n.Notif_ActionLink && (
                          <Link to={n.Notif_ActionLink} className={actionPrimary}>
                            {n.Notif_Action} →
                          </Link>
                        )}
                        {isRegulatory && (
                          <button onClick={() => togglePicker(n)} className={actionPrimary}>
                            {openPicker === n.Notif_ID ? 'Close' : 'Apply to Projects…'}
                          </button>
                        )}
                        {/* Once acknowledged there is nothing left to do, so the
                            control goes away rather than staying on screen as a
                            no-op button. A plain "Mark Read" hides for the same
                            reason — a read row is not actionable again. */}
                        {unread && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n)}
                            disabled={acknowledgingId === n.Notif_ID}
                            className={`${actionGhost} disabled:opacity-50`}
                          >
                            {acknowledgingId === n.Notif_ID
                              ? (isRegulatory ? 'Acknowledging…' : 'Marking…')
                              : (isRegulatory ? 'Acknowledge' : 'Mark Read')}
                          </button>
                        )}
                        {isRegulatory && !unread && (
                          <span className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#0F6B43]">
                            Acknowledged
                          </span>
                        )}
                        <button onClick={() => dispatch(deleteNotificationAsync(n.Notif_ID))}
                          className={actionDelete}>
                          Delete
                        </button>
                      </div>

                      {/* Result of the last apply, kept for this session */}
                      {result && (
                        <div className="mt-2 rounded-xl border border-[#B7E5CC] bg-[#E3F6EC] p-2.5 text-[11.5px]">
                          <p className="font-bold text-[#0F6B43]">
                            Applied to {result.applied} project{result.applied === 1 ? '' : 's'}
                            {result.newCritical > 0
                              ? ` — ${result.newCritical} critical violation${result.newCritical === 1 ? '' : 's'} found`
                              : ' — no critical violations'}
                          </p>
                          <ul className="mt-1 space-y-0.5">
                            {result.results.map((r) => (
                              <li key={r.proj_id}>
                                <Link to={`/planner/projects/${r.proj_id}/compliance`}
                                  className="rounded font-semibold text-venflo-blue hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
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
                        <div className="mt-2 rounded-xl border border-[#DCE6F7] bg-venflo-blue-tint/40 p-3">
                          {projectList.length === 0 ? (
                            <p className="text-xs text-[#4B5B7C]">No projects to apply this update to.</p>
                          ) : (
                            <>
                              <p className="mb-1.5 font-['JetBrains_Mono'] text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#4B5B7C]">
                                Re-check projects against the new thresholds
                              </p>
                              <div className="space-y-1">
                                {projectList.map((p) => (
                                  <label key={p.Proj_ID}
                                    className="flex items-center gap-2 text-xs text-[#4B5B7C] cursor-pointer">
                                    <input type="checkbox" checked={!!selected[p.Proj_ID]}
                                      onChange={() => toggleProject(p.Proj_ID)}
                                      className="h-3.5 w-3.5 accent-venflo-blue" />
                                    <span className="font-semibold text-venflo-blue-dark">{p.Proj_Name}</span>
                                    <span className="text-[#4B5B7C]">
                                      {p.Proj_ComplianceScore != null ? `${p.Proj_ComplianceScore}%` : 'not checked yet'}
                                    </span>
                                  </label>
                                ))}
                              </div>
                              {applyErrors[n.Notif_ID] && (
                                <p className="mt-2 text-[11.5px] text-[#B42318]">{applyErrors[n.Notif_ID]}</p>
                              )}
                              <div className="flex items-center gap-2 mt-2.5">
                                <button onClick={() => handleApply(n)}
                                  disabled={applying === n.Notif_ID || selectedCount === 0}
                                  className="rounded-full bg-venflo-blue px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:opacity-50">
                                  {applying === n.Notif_ID ? 'Re-checking…' : `Apply to Selected (${selectedCount})`}
                                </button>
                                <button onClick={() => setOpenPicker(null)} className={actionGhost}>
                                  Cancel
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-[10px] text-[#4B5B7C]">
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
        <p className="py-12 text-center text-[#4B5B7C]">No notifications. All caught up!</p>
      ) : visible.length === 0 ? (
        <div className="rounded-[20px] border border-[#DCE6F7] bg-white p-10 text-center">
          <p className="text-[14px] font-bold text-venflo-blue-dark">Nothing matches those filters</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-[#4B5B7C]">
            Try a different search term, or widen the kind and date filters.
          </p>
          <button onClick={clearFilters}
            className="mt-4 rounded-full border border-venflo-blue/30 px-4 py-2 text-[13px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
            Clear filters
          </button>
        </div>
      ) : (
        <p className="text-[11px] text-[#4B5B7C]">
          Showing {visible.length} of {userNotifs.length}
          {filtering && (
            <>
              {' · '}
              <button onClick={clearFilters} className="rounded font-semibold text-venflo-blue hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
                clear filters
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
