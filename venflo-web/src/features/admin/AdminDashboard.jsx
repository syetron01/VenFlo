import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { fetchUsers } from '../../store/authSlice';
import { fetchRules } from '../../store/complianceSlice';
import {
  fetchLogs,
  fetchPlatformHealth,
  fetchGeminiUsage,
  updateAdminSettingsAsync,
} from '../../store/adminSlice';
import PlatformHealthOverview from './PlatformHealthOverview';
import GeminiUsageCard from './GeminiUsageCard';
import { countLogsFromToday, eventsTodayLabel } from '../../utils/adminMetrics';
import { toast } from '../../utils/toast';

function LivePill({ children, tone = 'green' }) {
  const tones = {
    green: 'bg-venflo-green-tint text-venflo-green',
    red: 'bg-venflo-red-tint text-venflo-red',
    amber: 'bg-venflo-accent-light text-venflo-accent',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${tones[tone]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

const CARD_SHADOW = '0 1px 2px rgba(15,40,100,0.05), 0 8px 24px rgba(15,40,100,0.05)';

export default function AdminDashboard() {
  const { users } = useSelector((state) => state.auth);
  const {
    systemLogs,
    platformHealth,
    healthStatus,
    healthError,
    geminiUsage,
    geminiUsageStatus,
    geminiUsageError,
  } = useSelector((state) => state.admin);
  const { fireCodeRules } = useSelector((state) => state.compliance);
  const dispatch = useDispatch();
  const dtPrefs = useDateTimePrefs();

  const activeUsers = users.filter((u) => u.User_Status === 'active');
  const criticalLogs = systemLogs.filter((l) => l.SysL_Severity === 'critical');
  const recentCritical = criticalLogs.slice(0, 5);
  const todayEvents = countLogsFromToday(systemLogs);

  const [selectedLog, setSelectedLog] = useState(null);
  const [refreshingAll, setRefreshingAll] = useState(false);

  const isRefreshing =
    refreshingAll || healthStatus === 'loading' || geminiUsageStatus === 'loading';

  const handleRefreshAll = async () => {
    if (isRefreshing) return;
    setRefreshingAll(true);
    try {
      await Promise.allSettled([
        dispatch(fetchPlatformHealth()),
        dispatch(fetchGeminiUsage()),
        dispatch(fetchLogs()),
        dispatch(fetchUsers()),
        dispatch(fetchRules()),
      ]);
    } finally {
      setRefreshingAll(false);
    }
  };

  useEffect(() => {
    if (!selectedLog) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedLog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedLog]);

  return (
    <div className="space-y-6">
      {/* Unified Dashboard Header — single Refresh button for all dashboard surfaces */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1
            className="text-[22px] font-bold text-venflo-blue-dark"
            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          >
            Dashboard
          </h1>
          <p className="mt-0.5 text-[13px] text-venflo-text-soft">
            Platform health, Gemini API usage, and recent critical activity.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={isRefreshing}
          aria-busy={isRefreshing}
          className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2 ${
            isRefreshing
              ? 'cursor-not-allowed bg-venflo-gray-200 text-venflo-gray-500'
              : 'bg-venflo-blue text-white hover:bg-venflo-blue-light active:bg-venflo-blue-dark'
          }`}
        >
          {isRefreshing ? (
            <span
              aria-hidden="true"
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current"
            />
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M21 12a9 9 0 11-2.64-6.36"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M21 3v6h-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          {isRefreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {/* Platform health — the primary dashboard surface. */}
      <PlatformHealthOverview
        tourId="admin-platform-health"
        report={platformHealth}
        status={healthStatus}
        error={healthError}
      />

      {/* Stat cards — one long card divided into three equal sections. */}
      <div
        className="grid grid-cols-1 divide-y divide-venflo-gray-100 overflow-hidden rounded-[20px] border border-venflo-border bg-white md:grid-cols-3 md:divide-x md:divide-y-0"
        style={{ boxShadow: CARD_SHADOW }}
        data-tour="admin-stats"
      >
        <div className="flex flex-col items-center justify-center px-5 py-6 text-center">
          <p className="font-['JetBrains_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700">
            Active Users
          </p>
          <p className="mt-2 text-[30px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-venflo-blue-dark">
            {activeUsers.length}
          </p>
        </div>

        <div className="flex flex-col items-center justify-center px-5 py-6 text-center">
          <p className="font-['JetBrains_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700">
            Active Rules
          </p>
          <p className="mt-2 text-[30px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-venflo-blue-dark">
            {fireCodeRules.length}
          </p>
        </div>

        <div className="flex flex-col items-center justify-center px-5 py-6 text-center">
          <p className="font-['JetBrains_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700">
            Critical Logs
          </p>
          <div className="mt-2 flex items-center justify-center gap-3">
            <p className={`text-[30px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${criticalLogs.length > 0 ? 'text-venflo-red' : 'text-venflo-blue-dark'}`}>{criticalLogs.length}</p>
            {criticalLogs.length > 0 ? (
              <LivePill tone="red">Needs review</LivePill>
            ) : (
              <LivePill tone="green">Clear</LivePill>
            )}
          </div>
        </div>
      </div>

      {/* Gemini API Usage — consumed requests/tokens and optional remaining quota */}
      <GeminiUsageCard
        tourId="admin-gemini"
        usage={geminiUsage}
        status={geminiUsageStatus}
        error={geminiUsageError}
        onSaveLimits={async (limits) => {
          try {
            await dispatch(updateAdminSettingsAsync(limits)).unwrap();
            await dispatch(fetchGeminiUsage());
            toast.success('Gemini quota limits updated.');
          } catch (err) {
            const msg = typeof err === 'string' ? err : err?.message || 'Failed to update quota limits.';
            toast.error(msg);
            throw err;
          }
        }}
      />

      {/* Recent Critical Logs */}
      <div
        className="overflow-hidden rounded-[20px] border border-venflo-border bg-white"
        style={{ boxShadow: CARD_SHADOW }}
        data-tour="admin-recent-logs"
      >
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-venflo-blue-dark">Recent Critical Logs</h2>
            <p className="mt-0.5 text-[11.5px] text-venflo-text-soft">{eventsTodayLabel(todayEvents)}</p>
          </div>
          <Link to="/admin/logs" className="inline-flex h-8 items-center rounded-lg border border-venflo-border px-3.5 text-[11.5px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint active:bg-venflo-navy-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2">
            View All
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-venflo-gray-50 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700">
                <th className="px-6 py-3">Timestamp</th>
                <th className="px-6 py-3">Event</th>
                <th className="px-6 py-3">Severity</th>
                <th className="px-6 py-3">Source</th>
                <th className="px-6 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {recentCritical.map((log) => (
                <tr key={log.SysL_ID} className="border-t border-venflo-border transition-colors hover:bg-[#F5F9FF]">
                  <td className="px-6 py-3.5 text-[12.5px] text-venflo-text-soft">{formatDateTime(log.SysL_CreatedAt, dtPrefs)}</td>
                  <td className="px-6 py-3.5 text-[13px] font-semibold text-venflo-blue-dark">{log.SysL_Event}</td>
                  <td className="px-6 py-3.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-venflo-red-tint px-2.5 py-1 text-[10.5px] font-bold text-venflo-red">
                      <span className="h-1.5 w-1.5 rounded-full bg-venflo-red" />
                      {log.SysL_Severity === 'critical' ? 'Critical' : log.SysL_Severity}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-[12.5px] text-venflo-text-soft">
                    {log.SysL_Module}{log.SysL_IP ? ` — ${log.SysL_IP}` : ''}
                  </td>
                  <td className="px-6 py-3.5">
                    <button onClick={() => setSelectedLog(log)} className="text-[12px] font-semibold text-venflo-blue hover:underline">
                      View Details
                    </button>
                  </td>
                </tr>
              ))}
              {recentCritical.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-[13px] text-venflo-gray-700">
                    <span className="mb-2 flex justify-center text-venflo-gray-300">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M12 3l9 16H3l9-16z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                        <path d="M12 10v4M12 17h.01" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </span>
                    No critical logs.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-venflo-border px-6 py-3.5">
          <p className="text-[11.5px] text-venflo-text-soft">Showing {recentCritical.length} of {criticalLogs.length} critical logs</p>
          <Link to="/admin/logs" className="text-[12px] font-semibold text-venflo-blue underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">Open System Logs →</Link>
        </div>
      </div>

      {/* Log detail modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => setSelectedLog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-log-detail-title"
            className="w-full max-w-[480px] max-h-[80vh] overflow-auto rounded-[20px] border border-venflo-border bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-venflo-border p-5">
              <h3 id="dashboard-log-detail-title" className="text-[16px] font-bold text-venflo-blue-dark">Log Details</h3>
              <button type="button" aria-label="Close log details" onClick={() => setSelectedLog(null)} className="text-venflo-text-soft hover:text-venflo-gray-900">✕</button>
            </div>
            <div className="space-y-2.5 p-5 text-[13px]">
              <div><span className="font-bold text-venflo-text-soft">Event:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Event}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Timestamp:</span> <span className="text-venflo-gray-900">{formatDateTime(selectedLog.SysL_CreatedAt, dtPrefs)}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Severity:</span> <span className="font-semibold capitalize text-venflo-red">{selectedLog.SysL_Severity}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Module:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Module}</span></div>
              <div><span className="font-bold text-venflo-text-soft">IP Address:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_IP || 'internal'}</span></div>
              {selectedLog.SysL_Detail && (
                <div><span className="font-bold text-venflo-text-soft">Details:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Detail}</span></div>
              )}
            </div>
            <div className="flex justify-end gap-3 border-t border-venflo-border p-5">
              <button onClick={() => setSelectedLog(null)} className="rounded-full border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-blue-tint">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
