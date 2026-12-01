import { useEffect, useMemo, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import {
  fetchNotifications,
  markReadAsync,
  markAllReadAsync,
  deleteNotificationAsync,
  clearReadNotificationsAsync,
  applyRegulatoryAsync,
} from '../../store/notificationSlice';
import { fetchProjects } from '../../store/projectSlice';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { toast } from '../../utils/toast';
import { IconSearch, IconWarning, IconAlertCircle, IconInfo } from '../../components/icons/Icons';

const PAGE_SIZE = 15;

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

const actionPrimary = 'inline-flex cursor-pointer items-center gap-1 rounded-full bg-venflo-blue-tint px-2.5 py-1 text-[11.5px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue/15 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45';
const actionGhost = 'inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#DCE6F7] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#3B4C70] transition-colors hover:border-venflo-blue/40 hover:bg-venflo-blue-tint hover:text-venflo-blue focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:cursor-not-allowed';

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

function formatRelativeTime(iso, dtPrefs) {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return formatDate(iso, dtPrefs);
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffHr < 48) return 'Yesterday';
  return formatDate(iso, dtPrefs);
}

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

function isNeedsAttention(n) {
  return !n.Notif_IsRead && (n.Notif_Type === 'critical' || n.Notif_Kind === 'regulatory');
}

function isSameDay(iso, todayStartMs) {
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  return !Number.isNaN(ts) && ts >= todayStartMs;
}

/** Vertical kebab: the per-row actions trigger. */
function IconDots({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
    </svg>
  );
}

export default function Notifications() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications, applyResults, latestIds = [] } = useSelector((state) => state.notifications);
  const { projects, status: projectsStatus } = useSelector((state) => state.projects);
  const dtPrefs = useDateTimePrefs();

  const [openPicker, setOpenPicker] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [selected, setSelected] = useState({});
  const [applying, setApplying] = useState(null);
  const [acknowledgingId, setAcknowledgingId] = useState(null);
  const [clearingRead, setClearingRead] = useState(false);
  const [applyErrors, setApplyErrors] = useState({});
  const [expandedIds, setExpandedIds] = useState({});
  // Keep items marked read in this session visible on the Unread tab until
  // switched, so "Acknowledged" confirmation doesn't vanish abruptly.
  const [recentlyReadIds, setRecentlyReadIds] = useState(() => new Set());

  const [viewTab, setViewTab] = useState('unread'); // 'unread' | 'all'
  const [severity, setSeverity] = useState('all');
  const [kind, setKind] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  // Dismiss the per-row actions menu on an outside click or Escape.
  useEffect(() => {
    if (!openMenu) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('[data-notif-menu]')) setOpenMenu(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpenMenu(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const userNotifs = useMemo(
    () => notifications.filter((n) => n.Notif_UserID === currentUser?.User_ID),
    [notifications, currentUser]
  );

  const unreadTotal = useMemo(
    () => userNotifs.filter((n) => !n.Notif_IsRead).length,
    [userNotifs]
  );
  const readTotal = userNotifs.length - unreadTotal;
  const urgentCount = useMemo(
    () => userNotifs.filter(isNeedsAttention).length,
    [userNotifs]
  );

  const tabScoped = useMemo(() => {
    if (viewTab === 'all') return userNotifs;
    return userNotifs.filter((n) => !n.Notif_IsRead || recentlyReadIds.has(n.Notif_ID));
  }, [userNotifs, viewTab, recentlyReadIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cutoff = dateCutoff(dateRange);
    return tabScoped.filter((n) => matchesFilters(n, { kind, cutoff, q }));
  }, [tabScoped, kind, dateRange, search]);

  const visible = useMemo(
    () => (severity === 'all' ? filtered : filtered.filter((n) => n.Notif_Type === severity)),
    [filtered, severity]
  );

  const paginated = useMemo(
    () => visible.slice(0, visibleLimit),
    [visible, visibleLimit]
  );
  const hasMore = visible.length > paginated.length;

  const sections = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    const attention = [];
    const today = [];
    const earlier = [];

    for (const n of paginated) {
      if (isNeedsAttention(n)) attention.push(n);
      else if (isSameDay(n.Notif_CreatedAt, todayMs)) today.push(n);
      else earlier.push(n);
    }

    return [
      { id: 'attention', label: 'Needs attention', dot: 'bg-[#DC2626]', items: attention },
      { id: 'today', label: 'Today', dot: 'bg-venflo-blue', items: today },
      { id: 'earlier', label: 'Earlier', dot: 'bg-[#94A3B8]', items: earlier },
    ].filter((sec) => sec.items.length > 0);
  }, [paginated]);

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
    setVisibleLimit(PAGE_SIZE);
  };

  const switchTab = (nextTab) => {
    setViewTab(nextTab);
    setRecentlyReadIds(new Set());
    setVisibleLimit(PAGE_SIZE);
  };

  const visibleUnread = visible.filter((n) => !n.Notif_IsRead);

  const handleMarkAllRead = async () => {
    if (!filtering) {
      try {
        await dispatch(markAllReadAsync()).unwrap();
        setRecentlyReadIds(new Set());
        toast.success('All notifications marked as read.');
      } catch (err) {
        toast.error(err || 'Could not mark all notifications as read.');
      }
      return;
    }
    await Promise.allSettled(visibleUnread.map((n) => dispatch(markReadAsync(n.Notif_ID))));
  };

  const handleClearRead = async () => {
    if (clearingRead || readTotal === 0) return;
    setClearingRead(true);
    try {
      const deleted = await dispatch(clearReadNotificationsAsync()).unwrap();
      setRecentlyReadIds(new Set());
      toast.success(deleted > 0 ? `Cleared ${deleted} read notification${deleted === 1 ? '' : 's'}.` : 'Read notifications cleared.');
    } catch (err) {
      toast.error(err || 'Could not clear read notifications.');
    } finally {
      setClearingRead(false);
    }
  };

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
    const next = {};
    projectList.forEach((p) => { next[p.Proj_ID] = true; });
    setSelected(next);
  };

  const toggleProject = (projId) => {
    setSelected((prev) => ({ ...prev, [projId]: !prev[projId] }));
  };

  const handleMarkRead = async (n, { silent = false } = {}) => {
    if (acknowledgingId === n.Notif_ID) return;
    const isReg = n.Notif_Kind === 'regulatory';
    setAcknowledgingId(n.Notif_ID);
    try {
      await dispatch(markReadAsync({ notifId: n.Notif_ID, isRegulatory: isReg })).unwrap();
      setRecentlyReadIds((prev) => new Set(prev).add(n.Notif_ID));
      if (!silent) {
        toast.success(isReg ? 'Regulatory update acknowledged.' : 'Notification marked as read.');
      }
    } catch (err) {
      const msg = typeof err === 'string' ? err : err?.message || '';
      if (/not found|404/i.test(msg)) {
        toast.info('This notification is no longer available — refreshing your list.');
        dispatch(fetchNotifications());
      } else if (!silent) {
        toast.error(msg || (isReg ? 'Could not acknowledge notification.' : 'Could not mark notification as read.'));
      }
    } finally {
      setAcknowledgingId(null);
    }
  };

  const viewNotification = (n) => {
    const link = n.Notif_ActionLink || '';
    if (!link) {
      toast.info('No destination is linked to this notification.');
      return;
    }
    if (link.startsWith('/admin/')) {
      if (link.includes('fire-code-rules')) {
        navigate('/planner/regulations/fire-codes');
      } else {
        toast.info('That page is only available to administrators.');
      }
      return;
    }
    const projMatch = link.match(/\/projects\/(\d+)\//);
    if (projMatch && projectsStatus === 'succeeded') {
      const pid = projMatch[1];
      const exists = projects.some((p) => String(p.Proj_ID) === pid);
      if (!exists) {
        toast.error('That project could not be found — it may have been deleted.');
        return;
      }
    }
    if (!n.Notif_IsRead && n.Notif_Kind !== 'regulatory') {
      handleMarkRead(n, { silent: true });
    }
    navigate(link);
  };

  // The whole row opens the notification; clicks on its own controls do not.
  const handleRowClick = (e, n) => {
    if (e.target.closest?.('a, button, input, select, textarea, label, [data-no-row-nav]')) return;
    viewNotification(n);
  };
  const handleRowKeyDown = (e, n) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      viewNotification(n);
    }
  };

  const handleApply = async (n) => {
    const ids = projectList.filter((p) => selected[p.Proj_ID]).map((p) => p.Proj_ID);
    if (ids.length === 0) return;
    setApplying(n.Notif_ID);
    try {
      await dispatch(applyRegulatoryAsync({ notifId: n.Notif_ID, projectIds: ids })).unwrap();
      setRecentlyReadIds((prev) => new Set(prev).add(n.Notif_ID));
      dispatch(fetchProjects());
      setOpenPicker(null);
    } catch (err) {
      setApplyErrors((e) => ({ ...e, [n.Notif_ID]: err || 'Could not apply the update.' }));
    } finally {
      setApplying(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* ---- Header & quick actions ---- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-venflo-blue-dark">Notifications</h1>
          <p className="mt-0.5 text-[12.5px] text-[#4B5B7C]">
            {unreadTotal === 0
              ? 'You’re all caught up.'
              : urgentCount > 0
                ? `${urgentCount} need${urgentCount === 1 ? 's' : ''} attention · ${unreadTotal} unread`
                : `${unreadTotal} unread update${unreadTotal === 1 ? '' : 's'}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {readTotal > 0 && (
            <button
              type="button"
              onClick={handleClearRead}
              disabled={clearingRead}
              className="rounded-full border border-[#DCE6F7] bg-white px-4 py-2 text-[12.5px] font-semibold text-[#4B5B7C] transition-colors hover:border-venflo-blue/40 hover:bg-venflo-blue-tint hover:text-venflo-blue-dark focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:opacity-50"
            >
              {clearingRead ? 'Clearing…' : `Clear Read (${readTotal})`}
            </button>
          )}
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={filtering ? visibleUnread.length === 0 : unreadTotal === 0}
            className="rounded-full bg-venflo-blue px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_6px_16px_color-mix(in_srgb,var(--color-venflo-blue)_26%,transparent)] transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:cursor-default disabled:opacity-45"
          >
            {filtering ? `Mark Visible Read (${visibleUnread.length})` : 'Mark All Read'}
          </button>
        </div>
      </div>

      {/* ---- Unread / All tabs + Compact filter bar ---- */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Notification view" className="flex rounded-full border border-[#DCE6F7] bg-white p-1">
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'unread'}
            onClick={() => switchTab('unread')}
            className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
              viewTab === 'unread'
                ? 'bg-venflo-blue text-white'
                : 'text-[#4B5B7C] hover:bg-venflo-blue-tint'
            }`}
          >
            Unread
            <span className={`ml-1.5 text-[10.5px] ${viewTab === 'unread' ? 'text-white/80' : 'text-[#4B5B7C]'}`}>
              {unreadTotal}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'all'}
            onClick={() => switchTab('all')}
            className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
              viewTab === 'all'
                ? 'bg-venflo-blue text-white'
                : 'text-[#4B5B7C] hover:bg-venflo-blue-tint'
            }`}
          >
            All
            <span className={`ml-1.5 text-[10.5px] ${viewTab === 'all' ? 'text-white/80' : 'text-[#4B5B7C]'}`}>
              {userNotifs.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1 rounded-full border border-[#DCE6F7] bg-white p-1">
          {SEVERITIES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setSeverity(s.value)}
              aria-pressed={severity === s.value}
              className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${
                severity === s.value
                  ? 'bg-venflo-blue-tint text-venflo-blue-dark'
                  : 'text-[#4B5B7C] hover:bg-venflo-blue-tint/50'
              }`}
            >
              {s.label}
              <span className="ml-1 text-[10px] opacity-75">{severityCounts[s.value] ?? 0}</span>
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1.5">
          <span className="sr-only">Kind</span>
          <select
            aria-label="Kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="rounded-full border border-[#DCE6F7] bg-white px-3 py-1.5 text-[12px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          >
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="sr-only">Date</span>
          <select
            aria-label="Date"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="rounded-full border border-[#DCE6F7] bg-white px-3 py-1.5 text-[12px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          >
            {DATE_RANGES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>

        <div className="relative ml-auto w-full min-w-[180px] max-w-[300px]">
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#4B5B7C]">
            <IconSearch size={14} />
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notifications"
            aria-label="Search notifications by title or message"
            className="h-9 w-full rounded-full border border-[#DCE6F7] bg-white pl-9 pr-3 text-[12.5px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          />
        </div>
      </div>

      {/* ---- Grouped compact inbox sections ---- */}
      {sections.map((section) => (
        <section key={section.id} aria-label={section.label}>
          <h2 className="mb-1.5 flex items-center gap-2 font-['JetBrains_Mono'] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4B5B7C]">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${section.dot}`} />
            {section.label}
            <span className="font-normal opacity-70">({section.items.length})</span>
          </h2>

          <div className="divide-y divide-[#E8EFFA] rounded-2xl border border-[#DCE6F7] bg-white">
            {section.items.map((n) => {
              const result = applyResults[n.Notif_ID];
              const isRegulatory = n.Notif_Kind === 'regulatory';
              const itemMeta = SEVERITY_META[n.Notif_Type] || SEVERITY_META.info;
              const SeverityIcon = itemMeta.Icon;
              const unread = !n.Notif_IsRead;
              const isNew = latestIds.includes(n.Notif_ID);
              const meta = n.Notif_Meta && typeof n.Notif_Meta === 'object' ? n.Notif_Meta : {};
              const projectName = meta.project_name;
              const repeatCount = Number(meta.repeat_count) > 1 ? Number(meta.repeat_count) : 0;
              const rawMsg = n.Notif_Message || '';
              const isLong = rawMsg.length > 150;
              const expanded = Boolean(expandedIds[n.Notif_ID]);

              return (
                <div
                  key={n.Notif_ID}
                  data-new={isNew ? 'true' : undefined}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => handleRowClick(e, n)}
                  onKeyDown={(e) => handleRowKeyDown(e, n)}
                  className={`notification-card relative flex items-start gap-3 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-venflo-blue/45 ${
                    unread ? 'bg-venflo-blue-tint/30 hover:bg-venflo-blue-tint/50' : 'bg-white hover:bg-[#FAFBFD]'
                  } ${n.Notif_ActionLink ? 'cursor-pointer' : ''}`}
                >
                  {unread && (
                    <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${itemMeta.bar}`} />
                  )}
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${itemMeta.tile} [&_svg]:h-[16px] [&_svg]:w-[16px]`}
                  >
                    <SeverityIcon />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className={`text-[13px] text-venflo-blue-dark ${unread ? 'font-bold' : 'font-semibold'}`}>
                        {n.Notif_Title}
                      </h3>
                      {projectName && (
                        <span className="rounded-full bg-[#EEF3FB] px-2 py-0.5 text-[10.5px] font-semibold text-[#3B4C70]">
                          {projectName}
                        </span>
                      )}
                      {repeatCount > 1 && (
                        <span
                          title={`Collapsed ${repeatCount} consecutive updates`}
                          className="rounded-full bg-venflo-blue/10 px-1.5 py-0.5 text-[10px] font-bold text-venflo-blue"
                        >
                          ×{repeatCount}
                        </span>
                      )}
                      {unread && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-venflo-blue" />}
                    </div>

                    <p className="mt-0.5 text-[12px] leading-relaxed text-[#3B4C70]">
                      {isLong && !expanded ? `${rawMsg.slice(0, 150).trimEnd()}…` : rawMsg}
                      {isLong && (
                        <button
                          type="button"
                          onClick={() => setExpandedIds((prev) => ({ ...prev, [n.Notif_ID]: !expanded }))}
                          className="ml-1.5 font-semibold text-venflo-blue hover:underline"
                        >
                          {expanded ? 'Less' : 'More'}
                        </button>
                      )}
                    </p>

                    {isRegulatory && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <button type="button" onClick={() => togglePicker(n)} className={actionPrimary}>
                          {openPicker === n.Notif_ID ? 'Close' : 'Apply to Projects…'}
                        </button>
                        {unread ? (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n)}
                            disabled={acknowledgingId === n.Notif_ID}
                            className={`${actionGhost} disabled:opacity-50`}
                          >
                            {acknowledgingId === n.Notif_ID ? 'Acknowledging…' : 'Acknowledge'}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F6EC] px-2.5 py-1 text-[11.5px] font-semibold text-[#0F6B43]">
                            ✓ Acknowledged
                          </span>
                        )}
                      </div>
                    )}

                    {result && (
                      <div data-no-row-nav className="mt-2 rounded-xl border border-[#B7E5CC] bg-[#E3F6EC] p-2.5 text-[11.5px]">
                        <p className="font-bold text-[#0F6B43]">
                          Applied to {result.applied} project{result.applied === 1 ? '' : 's'}
                          {result.newCritical > 0
                            ? ` — ${result.newCritical} critical violation${result.newCritical === 1 ? '' : 's'} found`
                            : ' — no critical violations'}
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {result.results.map((r) => (
                            <li key={r.proj_id}>
                              <Link
                                to={`/planner/projects/${r.proj_id}/compliance`}
                                className="rounded font-semibold text-venflo-blue hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
                              >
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

                    {isRegulatory && openPicker === n.Notif_ID && (
                      <div data-no-row-nav className="mt-2 rounded-xl border border-[#DCE6F7] bg-venflo-blue-tint/40 p-3">
                        {projectList.length === 0 ? (
                          <p className="text-xs text-[#4B5B7C]">No projects to apply this update to.</p>
                        ) : (
                          <>
                            <p className="mb-1.5 font-['JetBrains_Mono'] text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#4B5B7C]">
                              Re-check projects against the new thresholds
                            </p>
                            <div className="space-y-1">
                              {projectList.map((p) => (
                                <label
                                  key={p.Proj_ID}
                                  className="flex cursor-pointer items-center gap-2 text-xs text-[#4B5B7C]"
                                >
                                  <input
                                    type="checkbox"
                                    checked={!!selected[p.Proj_ID]}
                                    onChange={() => toggleProject(p.Proj_ID)}
                                    className="h-3.5 w-3.5 accent-venflo-blue"
                                  />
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
                            <div className="mt-2.5 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleApply(n)}
                                disabled={applying === n.Notif_ID || selectedCount === 0}
                                className="rounded-full bg-venflo-blue px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:opacity-50"
                              >
                                {applying === n.Notif_ID ? 'Re-checking…' : `Apply to Selected (${selectedCount})`}
                              </button>
                              <button type="button" onClick={() => setOpenPicker(null)} className={actionGhost}>
                                Cancel
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <span
                    title={formatDate(n.Notif_CreatedAt, dtPrefs)}
                    className="shrink-0 whitespace-nowrap text-[11px] text-[#4B5B7C]"
                  >
                    {formatRelativeTime(n.Notif_CreatedAt, dtPrefs)}
                  </span>

                  <div className="relative shrink-0" data-notif-menu>
                    <button
                      type="button"
                      aria-label="More actions"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === n.Notif_ID}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenu((id) => (id === n.Notif_ID ? null : n.Notif_ID));
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[#4B5B7C] transition-colors hover:bg-[#EEF3FB] hover:text-venflo-blue focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
                    >
                      <IconDots />
                    </button>
                    {openMenu === n.Notif_ID && (
                      <div
                        role="menu"
                        aria-label="Notification actions"
                        data-no-row-nav
                        className="absolute right-0 top-full z-30 mt-1 w-40 overflow-hidden rounded-xl border border-[#DCE6F7] bg-white py-1 shadow-[0_12px_30px_rgba(15,40,100,0.16)]"
                      >
                        {unread && (
                          <button
                            type="button"
                            role="menuitem"
                            disabled={acknowledgingId === n.Notif_ID}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenu(null);
                              handleMarkRead(n);
                            }}
                            className="block w-full px-3 py-2 text-left text-[12px] font-semibold text-[#3B4C70] hover:bg-[#F4F7FC] disabled:opacity-50"
                          >
                            Mark as read
                          </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenu(null);
                            dispatch(deleteNotificationAsync(n.Notif_ID));
                          }}
                          className="block w-full px-3 py-2 text-left text-[12px] font-semibold text-[#B42318] hover:bg-[#FDECEC]"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {/* ---- Empty states & pagination ---- */}
      {userNotifs.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE6F7] bg-white p-10 text-center">
          <p className="text-[14px] font-bold text-venflo-blue-dark">All caught up</p>
          <p className="mt-1 text-[12.5px] text-[#4B5B7C]">
            Important compliance alerts, regulatory updates, and finished simulations will appear here.
          </p>
        </div>
      ) : viewTab === 'unread' && tabScoped.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE6F7] bg-white p-10 text-center">
          <p className="text-[14px] font-bold text-venflo-blue-dark">No unread notifications</p>
          <p className="mt-1 text-[12.5px] text-[#4B5B7C]">
            Everything is up to date. You have {readTotal} read notification{readTotal === 1 ? '' : 's'} in history.
          </p>
          <button
            type="button"
            onClick={() => switchTab('all')}
            className="mt-4 rounded-full border border-venflo-blue/30 px-4 py-2 text-[12.5px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint"
          >
            View history ({userNotifs.length})
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE6F7] bg-white p-10 text-center">
          <p className="text-[14px] font-bold text-venflo-blue-dark">Nothing matches those filters</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-[#4B5B7C]">
            Try a different search term, or widen the kind and date filters.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 rounded-full border border-venflo-blue/30 px-4 py-2 text-[12.5px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11.5px] text-[#4B5B7C]">
            Showing {paginated.length} of {visible.length}
            {filtering && (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded font-semibold text-venflo-blue hover:underline"
                >
                  clear filters
                </button>
              </>
            )}
          </p>
          {hasMore && (
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
              className="rounded-full border border-[#DCE6F7] bg-white px-4 py-1.5 text-[12px] font-semibold text-venflo-blue transition-colors hover:border-venflo-blue/40 hover:bg-venflo-blue-tint"
            >
              Show more ({visible.length - paginated.length} remaining)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
