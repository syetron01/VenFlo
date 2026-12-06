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

const SYSTEM_MODULES = new Set([
  'API Server',
  'Gemini AI',
  'Security',
  'Simulation',
  'Venue Capture',
  'System Logs',
  'Admin Settings',
]);

const isSystemLog = (log) =>
  !log.SysL_UserID ||
  SYSTEM_MODULES.has(log.SysL_Module) ||
  log.SysL_Severity === 'critical' ||
  log.SysL_Severity === 'error';

const sourceLabel = (users, id) => {
  if (!id || id === 'system') return 'System';
  const user = users.find((item) => item.User_ID === id);
  return user ? `${user.User_FirstName} ${user.User_LastName}` : String(id);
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

  const systemCount = systemLogs.filter(isSystemLog).length;
  const userCount = systemLogs.length - systemCount;

  const filtered = systemLogs.filter((log) => {
    if (categoryTab === 'system' && !isSystemLog(log)) return false;
    if (categoryTab === 'user' && isSystemLog(log)) return false;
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
      const hay = `${log.SysL_Event || ''} ${log.SysL_Module || ''} ${log.SysL_Detail || ''} ${log.SysL_IP || ''} ${sourceLabel(users, log.SysL_UserID)}`.toLowerCase();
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

  const handleExportCSV = () => {
    const rows = [
      ['Timestamp', 'Module', 'Event', 'Severity', 'Source', 'IP Address', 'Detail'],
      ...filtered.map((l) => [
        l.SysL_CreatedAt ? new Date(l.SysL_CreatedAt).toISOString() : '',
        l.SysL_Module || '',
        l.SysL_Event || '',
        l.SysL_Severity || 'info',
        sourceLabel(users, l.SysL_UserID),
        l.SysL_IP || 'internal',
        l.SysL_Detail || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'venflo_logs_export.csv';
    a.click();
    URL.revokeObjectURL(url);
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

  const handleEscalate = () => {
    if (!selectedLog?.SysL_UserID) return;
    const matched = users.find((u) => u.User_ID === selectedLog.SysL_UserID);
    const query = matched?.User_Email || `${matched?.User_FirstName || ''} ${matched?.User_LastName || ''}`.trim();
    setSelectedLog(null);
    navigate(query ? `/admin/accounts?search=${encodeURIComponent(query)}` : '/admin/accounts');
  };

  const tabs = [
    { id: 'all', label: 'All Logs', count: systemLogs.length },
    { id: 'system', label: 'System Events', count: systemCount },
    { id: 'user', label: 'User Activity', count: userCount },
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
            System errors, AI rate limits, security alerts, and administrative audit activity.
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
            onClick={handleExportCSV}
            className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors"
          >
            Export CSV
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
            placeholder="Search logs by module, event, source, or IP..."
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
                <th className="px-6 py-3">Source</th>
                <th className="px-6 py-3">IP Address</th>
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
                    <td className="px-6 py-3.5 text-[12.5px] text-venflo-text-soft">
                      {sourceLabel(users, log.SysL_UserID)}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-[12px] text-venflo-text-soft">
                      {log.SysL_IP || 'internal'}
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
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => setSelectedLog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="log-detail-modal-title"
            className="bg-white rounded-xl w-full max-w-[480px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 id="log-detail-modal-title" className="text-[15px] font-bold text-venflo-gray-900">
                Log Details
              </h3>
              <button
                type="button"
                aria-label="Close log details"
                onClick={() => setSelectedLog(null)}
                className="text-venflo-text-soft hover:text-venflo-gray-900"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-[13px]">
              <div><span className="font-bold text-venflo-text-soft">Event:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Event}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Timestamp:</span> <span className="text-venflo-gray-900">{formatDateTime(selectedLog.SysL_CreatedAt, dtPrefs)}</span></div>
              <div>
                <span className="font-bold text-venflo-text-soft">Severity:</span>{' '}
                <span className={`font-semibold capitalize ${severityStyle(selectedLog.SysL_Severity).text}`}>
                  {selectedLog.SysL_Severity}
                </span>
              </div>
              <div><span className="font-bold text-venflo-text-soft">Source:</span> <span className="text-venflo-gray-900">{sourceLabel(users, selectedLog.SysL_UserID)}</span></div>
              <div><span className="font-bold text-venflo-text-soft">IP Address:</span> <span className="text-venflo-gray-900 font-mono">{selectedLog.SysL_IP || 'internal'}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Module:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Module}</span></div>
            </div>
            {selectedLog.SysL_Detail && (
              <div className="mx-5 mb-4 p-3 bg-venflo-navy-tint rounded-lg text-[12px] text-venflo-blue">
                {selectedLog.SysL_Detail}
              </div>
            )}
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Close
              </button>
              {selectedLog.SysL_UserID && selectedLog.SysL_UserID !== 'system' && (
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
      )}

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
