import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { fetchLogs, flushLogsAsync, setLogFilters } from '../../store/adminSlice';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { IconSearch } from '../../components/icons/Icons';
import TablePagination from '../../components/TablePagination';
import { toast } from '../../utils/toast';

const PAGE_SIZE = 10;

const SYSTEM_INFRA_MODULES = new Set(['API Server', 'Platform Health']);
const AI_ENGINE_MODULES = new Set(['Gemini AI', 'Simulation', 'Venue Capture']);
const SECURITY_ADMIN_MODULES = new Set([
  'Security',
  'Manage Accounts',
  'Fire Code Module',
  'Display Management',
  'Admin Settings',
  'System Logs',
]);

function matchesPillar(log, pillar) {
  if (pillar === 'all') return true;
  if (pillar === 'infra') return SYSTEM_INFRA_MODULES.has(log.SysL_Module);
  if (pillar === 'ai') return AI_ENGINE_MODULES.has(log.SysL_Module);
  if (pillar === 'security') return SECURITY_ADMIN_MODULES.has(log.SysL_Module);
  return true;
}

const PILLAR_LABELS = [
  [SYSTEM_INFRA_MODULES, 'System & Infra'],
  [AI_ENGINE_MODULES, 'AI & Engines'],
  [SECURITY_ADMIN_MODULES, 'Security & Admin'],
];

function pillarLabel(moduleName) {
  const match = PILLAR_LABELS.find(([set]) => set.has(moduleName));
  return match ? match[1] : 'Platform';
}

function formatRelativeAge(iso) {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diff = Math.max(0, Date.now() - ts);
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function parseDetailSegments(detail) {
  if (!detail || !String(detail).trim()) return [];
  return String(detail)
    .split(/\s*(?:\u00b7|\|)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

const sourceLabel = (users, id) => {
  if (!id || id === 'system') return 'System';
  const user = users.find((item) => item.User_ID === id);
  if (!user) return String(id);
  if (user.User_Type === 'admin' || user.User_Role === 'admin') return 'System Admin';
  return `${user.User_FirstName} ${user.User_LastName}`;
};

const userEmail = (users, id) => {
  if (!id || id === 'system') return null;
  return users.find((item) => item.User_ID === id)?.User_Email || null;
};

const SEVERITY_BADGE = {
  critical: { pill: 'bg-venflo-red-tint text-venflo-red', dot: 'bg-venflo-red', text: 'text-venflo-red' },
  error: { pill: 'bg-venflo-red-tint text-venflo-red', dot: 'bg-venflo-red', text: 'text-venflo-red' },
  warning: { pill: 'bg-venflo-accent-light text-[#8A5A00]', dot: 'bg-venflo-accent', text: 'text-[#8A5A00]' },
  info: { pill: 'bg-venflo-navy-tint text-venflo-blue', dot: 'bg-venflo-blue', text: 'text-venflo-blue' },
};

function severityStyle(severity) {
  return SEVERITY_BADGE[severity] || SEVERITY_BADGE.info;
}

function severityLabel(severity) {
  if (!severity) return 'Info';
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

export default function SystemLogs() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { systemLogs, logFilters } = useSelector((state) => state.admin);
  const { users } = useSelector((state) => state.auth);
  const dtPrefs = useDateTimePrefs();

  const [categoryTab, setCategoryTab] = useState('all'); // 'all' | 'system' | 'user'
  const [selectedLog, setSelectedLog] = useState(null);
  const [showFlushConfirm, setShowFlushConfirm] = useState(false);
  const [flushText, setFlushText] = useState('');
  const [flushing, setFlushing] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (showFlushConfirm) {
        setShowFlushConfirm(false);
        setFlushText('');
      } else if (selectedLog) {
        setSelectedLog(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedLog, showFlushConfirm]);

  const now = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;

  const infraCount = systemLogs.filter((l) => matchesPillar(l, 'infra')).length;
  const aiCount = systemLogs.filter((l) => matchesPillar(l, 'ai')).length;
  const securityCount = systemLogs.filter((l) => matchesPillar(l, 'security')).length;

  const filtered = systemLogs.filter((log) => {
    if (!matchesPillar(log, categoryTab)) return false;
    if (logFilters.severity && log.SysL_Severity !== logFilters.severity) return false;
    if (logFilters.module && log.SysL_Module !== logFilters.module) return false;
    if (logFilters.dateRange === 'today') {
      const d = new Date(log.SysL_CreatedAt);
      if (d.toDateString() !== new Date().toDateString()) return false;
    } else if (logFilters.dateRange === '7d') {
      if (now - new Date(log.SysL_CreatedAt).getTime() > 7 * DAY_MS) return false;
    } else if (logFilters.dateRange === '30d') {
      if (now - new Date(log.SysL_CreatedAt).getTime() > 30 * DAY_MS) return false;
    }
    if (search) {
      const q = search.toLowerCase();
      const hay = `${log.SysL_Event || ''} ${log.SysL_Module || ''} ${log.SysL_Detail || ''} ${log.SysL_IP || ''} ${sourceLabel(users, log.SysL_UserID)} ${log.SysL_Subject ? sourceLabel(users, log.SysL_Subject) : ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await dispatch(fetchLogs()).unwrap();
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Failed to refresh logs.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleFlush = async () => {
    if (flushText.trim().toUpperCase() !== 'FLUSH' || flushing) return;
    setFlushing(true);
    try {
      await dispatch(flushLogsAsync()).unwrap();
      await dispatch(fetchLogs());
      setShowFlushConfirm(false);
      setFlushText('');
      setPage(1);
      toast.success('System logs flushed.');
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Failed to flush system logs.');
    } finally {
      setFlushing(false);
    }
  };

  const [copiedLogId, setCopiedLogId] = useState(null);

  const selectedIndex = selectedLog
    ? filtered.findIndex((item) => item.SysL_ID === selectedLog.SysL_ID)
    : -1;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < filtered.length - 1;

  const escalateTargetId =
    selectedLog?.SysL_Subject && selectedLog.SysL_Subject !== 'system'
      ? selectedLog.SysL_Subject
      : selectedLog?.SysL_UserID && selectedLog.SysL_UserID !== 'system'
        ? selectedLog.SysL_UserID
        : null;

  const handleEscalate = () => {
    if (!escalateTargetId) return;
    const matched = users.find((u) => u.User_ID === escalateTargetId);
    const query =
      matched?.User_Email ||
      `${matched?.User_FirstName || ''} ${matched?.User_LastName || ''}`.trim() ||
      String(escalateTargetId);
    setSelectedLog(null);
    navigate(query ? `/admin/accounts?search=${encodeURIComponent(query)}` : '/admin/accounts');
  };

  const handleCopyDetails = async () => {
    if (!selectedLog) return;
    const lines = [
      `Log #${selectedLog.SysL_ID} — ${selectedLog.SysL_Event}`,
      `Severity: ${selectedLog.SysL_Severity}`,
      `Timestamp: ${formatDateTime(selectedLog.SysL_CreatedAt, dtPrefs)}`,
      `Pillar & Module: ${pillarLabel(selectedLog.SysL_Module)} · ${selectedLog.SysL_Module}`,
      `Actor (Source): ${sourceLabel(users, selectedLog.SysL_UserID)}${userEmail(users, selectedLog.SysL_UserID) ? ` (${userEmail(users, selectedLog.SysL_UserID)})` : ''}`,
      ...(selectedLog.SysL_Subject
        ? [
            `Affected Account (Subject): ${sourceLabel(users, selectedLog.SysL_Subject)}${userEmail(users, selectedLog.SysL_Subject) ? ` (${userEmail(users, selectedLog.SysL_Subject)})` : ''}`,
          ]
        : []),
      `IP Address: ${selectedLog.SysL_IP || 'internal'}`,
      `Details: ${selectedLog.SysL_Detail || 'No extra diagnostic payload recorded.'}`,
    ];
    try {
      await navigator.clipboard?.writeText(lines.join('\n'));
      setCopiedLogId(selectedLog.SysL_ID);
      toast.success('Log details copied.');
      setTimeout(() => setCopiedLogId((prev) => (prev === selectedLog.SysL_ID ? null : prev)), 2000);
    } catch {
      toast.error('Unable to copy to clipboard.');
    }
  };

  const tabs = [
    { id: 'all', label: 'All', count: systemLogs.length },
    { id: 'infra', label: 'System & Infra', count: infraCount },
    { id: 'ai', label: 'AI & Engines', count: aiCount },
    { id: 'security', label: 'Security & Admin', count: securityCount },
  ];

  return (
    <div className="space-y-5">
      {/* Page head + actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
            System Logs
          </h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">
            System &amp; infrastructure health, AI/engine errors, and security &amp; admin governance.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-60 transition-colors"
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={() => setShowFlushConfirm(true)}
            className="px-4 py-2 border border-[#F3C9C9] bg-venflo-red-tint rounded-lg text-[12px] font-bold text-venflo-red hover:bg-venflo-red hover:text-white transition-colors"
          >
            Flush Logs
          </button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-venflo-border pb-3">
        {tabs.map((tab) => {
          const active = categoryTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCategoryTab(tab.id);
                setPage(1);
              }}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
                active
                  ? 'bg-venflo-blue text-white'
                  : 'bg-venflo-gray-50 text-venflo-gray-700 hover:bg-venflo-gray-100'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-white text-venflo-gray-700'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="flex gap-3 flex-wrap items-center">
        <select
          aria-label="Filter by severity"
          value={logFilters.severity}
          onChange={(e) => {
            dispatch(setLogFilters({ severity: e.target.value }));
            setPage(1);
          }}
          className="h-11 rounded-full border border-venflo-border px-4 text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
        >
          <option value="">All Severities</option>
          <option value="critical">Critical</option>
          <option value="error">Error</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
        <select
          aria-label="Filter by module"
          value={logFilters.module}
          onChange={(e) => {
            dispatch(setLogFilters({ module: e.target.value }));
            setPage(1);
          }}
          className="h-11 rounded-full border border-venflo-border px-4 text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
        >
          <option value="">All Modules</option>
          {[...new Set(systemLogs.map((l) => l.SysL_Module).filter(Boolean))].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select
          aria-label="Filter by date range"
          value={logFilters.dateRange}
          onChange={(e) => {
            dispatch(setLogFilters({ dateRange: e.target.value }));
            setPage(1);
          }}
          className="h-11 rounded-full border border-venflo-border px-4 text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
        >
          <option value="">All Dates</option>
          <option value="today">Today</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
        </select>

        <div className="relative ml-auto w-80 max-w-full">
          <IconSearch size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search logs by module, event, or details..."
            className="h-11 w-full rounded-full border border-venflo-border py-2 pl-9 pr-4 text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          />
        </div>
      </div>

      {/* Log table */}
      <div
        className="overflow-hidden rounded-[20px] border border-venflo-border bg-white"
        style={{ boxShadow: '0 1px 2px rgba(15,40,100,0.05), 0 8px 24px rgba(15,40,100,0.05)' }}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[#F4F8FF] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
                <th className="px-6 py-3">Timestamp</th>
                <th className="px-6 py-3">Module</th>
                <th className="px-6 py-3">Event</th>
                <th className="px-6 py-3">Severity</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((log) => {
                const style = severityStyle(log.SysL_Severity);
                return (
                  <tr
                    key={log.SysL_ID}
                    className="cursor-pointer border-t border-venflo-border transition-colors hover:bg-[#F5F9FF]"
                    onClick={() => setSelectedLog(log)}
                  >
                    <td className="px-6 py-3.5 text-[12.5px] text-venflo-text-soft whitespace-nowrap">
                      {formatDateTime(log.SysL_CreatedAt, dtPrefs)}
                    </td>
                    <td className="px-6 py-3.5">
                      <span className="inline-flex rounded-md border border-venflo-border bg-venflo-gray-50 px-2 py-0.5 text-[11px] font-medium text-venflo-gray-700 whitespace-nowrap">
                        {log.SysL_Module || 'System'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-[13px] font-semibold text-venflo-blue-dark">
                      {log.SysL_Event}
                    </td>
                    <td className="px-6 py-3.5">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${style.pill}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                        {severityLabel(log.SysL_Severity)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <p className="text-center py-8 text-venflo-text-soft text-sm">No logs match the current filters.</p>
        )}

        <TablePagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </div>

      {/* Detail modal */}
      {selectedLog && (() => {
        const sev = severityStyle(selectedLog.SysL_Severity);
        const actorName = sourceLabel(users, selectedLog.SysL_UserID);
        const actorMail = userEmail(users, selectedLog.SysL_UserID);
        const subjectName = selectedLog.SysL_Subject ? sourceLabel(users, selectedLog.SysL_Subject) : null;
        const subjectMail = selectedLog.SysL_Subject ? userEmail(users, selectedLog.SysL_Subject) : null;
        const detailSegments = parseDetailSegments(selectedLog.SysL_Detail);
        const relAge = formatRelativeAge(selectedLog.SysL_CreatedAt);

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(14,23,64,0.55)' }}
            onClick={() => setSelectedLog(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="log-detail-modal-title"
              className="bg-white rounded-xl w-full max-w-[560px] overflow-hidden shadow-xl border border-venflo-border"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header strip */}
              <div className="px-5 py-4 border-b border-venflo-border bg-[#F9FAFD] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-venflo-border/60 text-venflo-gray-900">
                      Log #{selectedLog.SysL_ID}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${sev.bg} ${sev.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${sev.dot}`} />
                      {selectedLog.SysL_Severity}
                    </span>
                    <span id="log-detail-modal-title" className="text-[11px] font-semibold uppercase tracking-wide text-venflo-text-soft">
                      Log Details
                    </span>
                  </div>
                  <h4 className="text-[15px] font-bold text-venflo-gray-900 break-words">
                    {selectedLog.SysL_Event}
                  </h4>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyDetails}
                    className="px-2.5 py-1.5 border border-venflo-border rounded-lg text-[11px] font-semibold text-venflo-text bg-white hover:bg-[#F7F8FC] whitespace-nowrap"
                  >
                    {copiedLogId === selectedLog.SysL_ID ? 'Copied' : 'Copy Details'}
                  </button>
                  <button
                    type="button"
                    aria-label="Close log details"
                    onClick={() => setSelectedLog(null)}
                    className="p-1 text-venflo-text-soft hover:text-venflo-gray-900"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* 2-column Metadata Grid */}
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[12.5px]">
                <div className="p-3 rounded-lg bg-[#F9FAFD] border border-venflo-border/70">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-venflo-text-soft mb-1">
                    Timestamp
                  </div>
                  <div className="font-semibold text-venflo-gray-900">
                    {formatDateTime(selectedLog.SysL_CreatedAt, dtPrefs)}
                  </div>
                  {relAge && (
                    <div className="text-[11px] text-venflo-text-soft mt-0.5">{relAge}</div>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-[#F9FAFD] border border-venflo-border/70">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-venflo-text-soft mb-1">
                    Pillar & Module
                  </div>
                  <div className="font-semibold text-venflo-gray-900">
                    {pillarLabel(selectedLog.SysL_Module)}
                  </div>
                  <div className="text-[11px] text-venflo-text-soft mt-0.5">{selectedLog.SysL_Module}</div>
                </div>

                <div className="p-3 rounded-lg bg-[#F9FAFD] border border-venflo-border/70">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-venflo-text-soft mb-1">
                    Actor (Source)
                  </div>
                  <div className="font-semibold text-venflo-gray-900">{actorName}</div>
                  {actorMail && (
                    <div className="text-[11px] text-venflo-text-soft mt-0.5 truncate">{actorMail}</div>
                  )}
                </div>

                {subjectName && (
                  <div className="p-3 rounded-lg bg-[#F9FAFD] border border-venflo-border/70">
                    <div className="text-[10.5px] font-bold uppercase tracking-wide text-venflo-text-soft mb-1">
                      Affected Account (Subject)
                    </div>
                    <div className="font-semibold text-venflo-gray-900">{subjectName}</div>
                    {subjectMail && (
                      <div className="text-[11px] text-venflo-text-soft mt-0.5 truncate">{subjectMail}</div>
                    )}
                  </div>
                )}

                <div className="p-3 rounded-lg bg-[#F9FAFD] border border-venflo-border/70">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-venflo-text-soft mb-1">
                    IP Address
                  </div>
                  <div className="font-mono font-semibold text-venflo-gray-900">
                    {selectedLog.SysL_IP || 'internal'}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#F9FAFD] border border-venflo-border/70">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-venflo-text-soft mb-1">
                    Record ID
                  </div>
                  <div className="font-mono font-semibold text-venflo-gray-900">
                    #{selectedLog.SysL_ID}
                  </div>
                </div>
              </div>

              {/* Structured Context / Diagnostic Panel */}
              <div className="px-5 pb-5">
                <div className="text-[10.5px] font-bold uppercase tracking-wide text-venflo-text-soft mb-1.5">
                  Diagnostic Context
                </div>
                {detailSegments.length > 0 ? (
                  <div className="p-3.5 bg-venflo-navy-tint rounded-lg border border-venflo-blue/15 flex flex-wrap gap-2">
                    {detailSegments.map((segment, idx) => (
                      <span
                        key={`${idx}-${segment}`}
                        className="inline-flex items-center px-2.5 py-1 rounded-md bg-white border border-venflo-blue/20 text-[12px] font-medium text-venflo-blue break-all"
                      >
                        {segment}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="p-3.5 bg-[#F9FAFD] rounded-lg border border-venflo-border/70 text-[12px] text-venflo-text-soft italic">
                    No extra diagnostic payload recorded.
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-venflo-border bg-[#F9FAFD] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!hasPrev}
                    onClick={() => hasPrev && setSelectedLog(filtered[selectedIndex - 1])}
                    className="px-2.5 py-1.5 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text bg-white hover:bg-[#F7F8FC] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    ← Prev
                  </button>
                  {selectedIndex >= 0 && (
                    <span className="text-[11px] font-semibold text-venflo-text-soft">
                      {selectedIndex + 1} of {filtered.length}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!hasNext}
                    onClick={() => hasNext && setSelectedLog(filtered[selectedIndex + 1])}
                    className="px-2.5 py-1.5 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text bg-white hover:bg-[#F7F8FC] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Next →
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedLog(null)}
                    className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text bg-white hover:bg-[#F7F8FC]"
                  >
                    Close
                  </button>
                  {escalateTargetId && (
                    <button
                      type="button"
                      onClick={handleEscalate}
                      className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light"
                    >
                      Escalate to Manage Accounts
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Flush confirm modal */}
      {showFlushConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => {
            setShowFlushConfirm(false);
            setFlushText('');
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="flush-logs-modal-title"
            className="bg-white rounded-xl w-full max-w-[440px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 id="flush-logs-modal-title" className="text-[15px] font-bold text-venflo-red">
                Flush All System Logs
              </h3>
              <button
                type="button"
                aria-label="Close flush confirmation"
                onClick={() => {
                  setShowFlushConfirm(false);
                  setFlushText('');
                }}
                className="text-venflo-text-soft hover:text-venflo-gray-900"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-[13px] text-venflo-gray-700 leading-relaxed">
                This permanently clears the current system log table and records a single audit entry for this flush. Type <strong className="font-mono text-venflo-red">FLUSH</strong> to confirm.
              </p>
              <input
                type="text"
                value={flushText}
                onChange={(e) => setFlushText(e.target.value)}
                placeholder="Type FLUSH"
                className="w-full px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] font-mono outline-none focus:border-venflo-red"
              />
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowFlushConfirm(false);
                  setFlushText('');
                }}
                className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={flushText.trim().toUpperCase() !== 'FLUSH' || flushing}
                onClick={handleFlush}
                className="px-4 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold disabled:opacity-40 hover:opacity-90"
              >
                {flushing ? 'Flushing...' : 'Flush All Logs'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
