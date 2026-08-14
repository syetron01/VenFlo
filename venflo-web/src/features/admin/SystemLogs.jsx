import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { setLogFilters, flushLogs, updateAdminSettings } from '../../store/adminSlice';

const PRESETS = ['All Activity', 'Failed Logins', 'Account Changes', 'Fire Code Edits', 'Critical Only', 'Last 24 Hours'];
const PAGE_SIZE = 10;

export default function SystemLogs() {
  const dispatch = useDispatch();
  const { systemLogs, logFilters, adminSettings } = useSelector((state) => state.admin);
  const { users } = useSelector((state) => state.auth);
  const [selectedLog, setSelectedLog] = useState(null);
  const [showFlushConfirm, setShowFlushConfirm] = useState(false);
  const [flushText, setFlushText] = useState('');
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [alertForm, setAlertForm] = useState({
    severity: 'critical',
    count: 5,
    window: 'Per hour',
    notify: 'Email + In-app',
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  /* --- Filtering (presets all functional) --- */
  const now = Date.now();
  const HOUR_24 = 24 * 60 * 60 * 1000;

  const filtered = systemLogs.filter((log) => {
    if (logFilters.severity && log.SysL_Severity !== logFilters.severity) return false;
    if (logFilters.module && log.SysL_Module !== logFilters.module) return false;
    if (logFilters.dateRange === 'today') {
      const d = new Date(log.SysL_CreatedAt);
      const today = new Date();
      if (d.toDateString() !== today.toDateString()) return false;
    }
    if (logFilters.dateRange === '24h') {
      if (now - new Date(log.SysL_CreatedAt).getTime() > HOUR_24) return false;
    }
    if (logFilters.preset === 'Failed Logins' && !/fail/i.test(log.SysL_Event)) return false;
    if (logFilters.preset === 'Account Changes' && log.SysL_Module !== 'Manage Accounts') return false;
    if (logFilters.preset === 'Fire Code Edits' && log.SysL_Module !== 'Fire Code Module') return false;
    if (search) {
      const q = search.toLowerCase();
      const hay = `${log.SysL_Event} ${log.SysL_Module} ${log.SysL_IP || ''} ${userName(log.SysL_UserID)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const criticalCount = systemLogs.filter((l) => l.SysL_Severity === 'critical').length;

  const userName = (id) => {
    if (!id) return 'unknown';
    if (id === 'system') return 'system';
    const u = users.find((x) => x.User_ID === id);
    return u ? `${u.User_FirstName} ${u.User_LastName}` : String(id);
  };

  const applyPreset = (preset) => {
    if (preset === 'All Activity') {
      dispatch(setLogFilters({ severity: '', module: '', dateRange: '', preset: '' }));
    } else if (preset === 'Critical Only') {
      dispatch(setLogFilters({ severity: 'critical', preset: 'Critical Only' }));
    } else if (preset === 'Last 24 Hours') {
      dispatch(setLogFilters({ dateRange: '24h', preset: 'Last 24 Hours', severity: '' }));
    } else {
      dispatch(setLogFilters({ preset, severity: '', module: '', dateRange: '' }));
    }
    setPage(1);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 700);
  };

  const handleExportCSV = () => {
    const rows = [
      ['Timestamp', 'Event Type', 'Severity', 'Module', 'User', 'IP Address'],
      ...filtered.map((l) => [
        new Date(l.SysL_CreatedAt).toISOString(),
        l.SysL_Event,
        l.SysL_Severity,
        l.SysL_Module,
        userName(l.SysL_UserID),
        l.SysL_IP || 'internal',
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

  const handleSaveAlertThreshold = () => {
    dispatch(updateAdminSettings({ alertThreshold: alertForm }));
    setShowAlertModal(false);
  };

  const handleFlush = () => {
    if (flushText.toLowerCase() === 'flush logs') {
      dispatch(flushLogs());
      setShowFlushConfirm(false);
      setFlushText('');
    }
  };

  const isPresetActive = (p) => {
    if (p === 'All Activity') return !logFilters.preset && !logFilters.severity && !logFilters.dateRange;
    if (p === 'Critical Only') return logFilters.preset === 'Critical Only';
    if (p === 'Last 24 Hours') return logFilters.preset === 'Last 24 Hours';
    return logFilters.preset === p;
  };

  return (
    <div className="space-y-5">
      {/* Page head + actions */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>System Logs</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Full audit trail of administrative and system-level activity across VenFlo.</p>
        </div>
        <div className="flex gap-2.5">
          <button onClick={handleRefresh}
            className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <button onClick={handleExportCSV}
            className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
            Export CSV
          </button>
          <button onClick={() => setShowAlertModal(true)}
            className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light transition-colors">
            Set Alert Threshold
          </button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Ingestion Rate</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">38</p>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">
              <span className="w-1.5 h-1.5 rounded-full bg-current" />events/min
            </span>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">System Uptime</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">99.98%</p>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">Last 30 days</span>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Events Today</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{systemLogs.length}</p>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">{criticalCount} critical</span>
          </div>
        </div>
      </div>

      {/* Filter presets */}
      <div className="flex gap-2 flex-wrap items-center">
        {PRESETS.map((p) => (
          <button key={p} onClick={() => applyPreset(p)}
            className={`px-4 py-2 rounded-full text-[12px] font-semibold border transition-colors ${
              isPresetActive(p) ? 'bg-venflo-blue text-white border-venflo-blue' : 'bg-white border-venflo-border text-venflo-text-soft hover:bg-[#F7F8FC]'
            }`}>
            {p}
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex gap-3 flex-wrap items-center">
        <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search logs by user, event, or IP address..."
          className="px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] w-80 outline-none focus:ring-2 focus:ring-venflo-blue" />
        <select value={logFilters.severity} onChange={(e) => { dispatch(setLogFilters({ severity: e.target.value })); setPage(1); }}
          className="px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
          <option value="">All Severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
        <select value={logFilters.module} onChange={(e) => { dispatch(setLogFilters({ module: e.target.value })); setPage(1); }}
          className="px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
          <option value="">All Modules</option>
          {[...new Set(systemLogs.map((l) => l.SysL_Module))].map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select value={logFilters.dateRange} onChange={(e) => { dispatch(setLogFilters({ dateRange: e.target.value })); setPage(1); }}
          className="px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
          <option value="">All Dates</option>
          <option value="today">Today</option>
          <option value="24h">Last 24 hours</option>
        </select>
      </div>

      {/* Log table */}
      <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-[#FBFBFD] border-b border-venflo-border">
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Event Type</th>
              <th className="px-4 py-3">Severity</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">IP Address</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((log) => (
              <tr key={log.SysL_ID} className="border-b border-venflo-border last:border-b-0 hover:bg-[#FBFBFD] cursor-pointer"
                onClick={() => setSelectedLog(log)}>
                <td className="px-4 py-3 text-[12.5px]">{new Date(log.SysL_CreatedAt).toLocaleString()}</td>
                <td className="px-4 py-3 text-[12.5px]">{log.SysL_Event}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                    log.SysL_Severity === 'critical' ? 'text-venflo-red' :
                    log.SysL_Severity === 'warning' ? 'text-venflo-accent' : 'text-venflo-blue'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${
                      log.SysL_Severity === 'critical' ? 'bg-venflo-red' :
                      log.SysL_Severity === 'warning' ? 'bg-venflo-accent' : 'bg-venflo-blue'
                    }`} />
                    {log.SysL_Severity.charAt(0).toUpperCase() + log.SysL_Severity.slice(1)}
                  </span>
                </td>
                <td className="px-4 py-3 text-[12.5px] text-venflo-text-soft">{userName(log.SysL_UserID)}</td>
                <td className="px-4 py-3 text-[12.5px] text-venflo-text-soft font-mono">{log.SysL_IP || 'internal'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="text-center py-8 text-venflo-text-soft text-sm">No logs match the current filters.</p>}

        {/* Pagination footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-venflo-border">
          <p className="text-[11.5px] text-venflo-text-soft">
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} events
          </p>
          <div className="flex gap-1">
            <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}
              className="px-2.5 py-1 text-[12px] font-semibold border border-venflo-border rounded disabled:opacity-40">‹</button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).slice(0, 7).map((n) => (
              <button key={n} onClick={() => setPage(n)}
                className={`px-2.5 py-1 text-[12px] font-semibold border rounded ${
                  n === page ? 'bg-venflo-blue text-white border-venflo-blue' : 'border-venflo-border'
                }`}>{n}</button>
            ))}
            <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages}
              className="px-2.5 py-1 text-[12px] font-semibold border border-venflo-border rounded disabled:opacity-40">›</button>
          </div>
        </div>
      </div>

      {/* Detail modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setSelectedLog(null)}>
          <div className="bg-white rounded-xl w-[480px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">Log Details</h3>
              <button onClick={() => setSelectedLog(null)} className="text-venflo-text-soft hover:text-venflo-gray-900">✕</button>
            </div>
            <div className="p-5 space-y-2.5 text-[13px]">
              <div><span className="font-bold text-venflo-text-soft">Event:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Event}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Timestamp:</span> <span className="text-venflo-gray-900">{new Date(selectedLog.SysL_CreatedAt).toLocaleString()}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Severity:</span> <span className="text-venflo-red font-semibold capitalize">{selectedLog.SysL_Severity}</span></div>
              <div><span className="font-bold text-venflo-text-soft">User:</span> <span className="text-venflo-gray-900">{userName(selectedLog.SysL_UserID)}</span></div>
              <div><span className="font-bold text-venflo-text-soft">IP Address:</span> <span className="text-venflo-gray-900 font-mono">{selectedLog.SysL_IP || 'internal'}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Module:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Module}</span></div>
            </div>
            {selectedLog.SysL_Detail && (
              <div className="mx-5 mb-4 p-3 bg-venflo-navy-tint rounded-lg text-[12px] text-venflo-blue">{selectedLog.SysL_Detail}</div>
            )}
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setSelectedLog(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Close</button>
              <button onClick={() => { setSelectedLog(null); }} className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light">
                Escalate to Manage Accounts
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Set Alert Threshold modal */}
      {showAlertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowAlertModal(false)}>
          <div className="bg-white rounded-xl w-[480px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">Set Alert Threshold</h3>
              <button onClick={() => setShowAlertModal(false)} className="text-venflo-text-soft hover:text-venflo-gray-900">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Severity Level</label>
                <select value={alertForm.severity} onChange={(e) => setAlertForm({ ...alertForm, severity: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
                  <option value="critical">Critical</option>
                  <option value="warning">Warning</option>
                  <option value="info">Info</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Trigger Alert When Events Exceed</label>
                <input type="number" min="1" value={alertForm.count} onChange={(e) => setAlertForm({ ...alertForm, count: parseInt(e.target.value) || 1 })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Time Window</label>
                <select value={alertForm.window} onChange={(e) => setAlertForm({ ...alertForm, window: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
                  <option>Per minute</option>
                  <option>Per 5 minutes</option>
                  <option>Per hour</option>
                  <option>Per day</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Notify Via</label>
                <select value={alertForm.notify} onChange={(e) => setAlertForm({ ...alertForm, notify: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
                  <option>Email + In-app</option>
                  <option>Email only</option>
                  <option>In-app only</option>
                </select>
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowAlertModal(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={handleSaveAlertThreshold} className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light">Save Threshold</button>
            </div>
          </div>
        </div>
      )}

      {/* Flush confirm modal */}
      {showFlushConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => { setShowFlushConfirm(false); setFlushText(''); }}>
          <div className="bg-white rounded-xl w-[440px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Flush System Logs</h3>
              <button onClick={() => { setShowFlushConfirm(false); setFlushText(''); }} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-3.5 text-[12.5px] text-venflo-red leading-relaxed">
                This permanently deletes all stored system logs. This cannot be undone.
              </div>
              <input type="text" value={flushText} onChange={(e) => setFlushText(e.target.value)}
                className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none"
                placeholder="Type FLUSH to confirm" />
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => { setShowFlushConfirm(false); setFlushText(''); }}
                className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={handleFlush}
                disabled={flushText.trim().toUpperCase() !== 'FLUSH'}
                className={`px-4 py-2 rounded-lg text-[12px] font-bold ${
                  flushText.trim().toUpperCase() === 'FLUSH' ? 'bg-venflo-red text-white hover:bg-red-700' : 'bg-venflo-gray-300 text-venflo-gray-500 cursor-not-allowed'
                }`}>
                Flush System Logs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
