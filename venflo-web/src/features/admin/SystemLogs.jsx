import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { setLogFilters, flushLogs } from '../../store/adminSlice';

export default function SystemLogs() {
  const dispatch = useDispatch();
  const { systemLogs, logFilters } = useSelector((state) => state.admin);
  const [selectedLog, setSelectedLog] = useState(null);
  const [showFlushConfirm, setShowFlushConfirm] = useState(false);
  const [flushText, setFlushText] = useState('');

  const filtered = systemLogs.filter((log) => {
    if (logFilters.severity && log.SysL_Severity !== logFilters.severity) return false;
    if (logFilters.module && log.SysL_Module !== logFilters.module) return false;
    return true;
  });

  const modules = [...new Set(systemLogs.map((l) => l.SysL_Module))];
  const presets = ['Failed Logins', 'Critical Only', 'Last 24 Hours'];

  const handleFlush = () => {
    if (flushText.toLowerCase() === 'flush logs') {
      dispatch(flushLogs());
      setShowFlushConfirm(false);
      setFlushText('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-venflo-gray-900">System Logs</h1>
        <div className="flex gap-2">
          <button onClick={() => setShowFlushConfirm(true)}
            className="text-xs px-3 py-1.5 bg-red-50 text-venflo-red rounded hover:bg-red-100">Flush Logs</button>
          <button className="text-xs px-3 py-1.5 bg-venflo-blue text-white rounded hover:bg-venflo-blue-light">Export CSV</button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <select value={logFilters.severity} onChange={(e) => dispatch(setLogFilters({ severity: e.target.value }))}
          className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
          <option value="">All Severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
        <select value={logFilters.module} onChange={(e) => dispatch(setLogFilters({ module: e.target.value }))}
          className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
          <option value="">All Modules</option>
          {modules.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        {presets.map((p) => (
          <button key={p}
            onClick={() => {
              if (p === 'Critical Only') dispatch(setLogFilters({ severity: 'critical' }));
              else if (p === 'Failed Logins') dispatch(setLogFilters({ preset: p }));
            }}
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
              logFilters.preset === p ? 'bg-venflo-blue text-white border-venflo-blue' : 'border-venflo-gray-300 text-venflo-gray-500 hover:bg-venflo-gray-50'
            }`}>
            {p}
          </button>
        ))}
      </div>

      {/* Logs table */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-venflo-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-xs font-semibold">Timestamp</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Severity</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Event</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Module</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">User</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">IP</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((log) => (
              <tr key={log.SysL_ID} className="border-b border-venflo-gray-100 hover:bg-venflo-gray-50 cursor-pointer"
                onClick={() => setSelectedLog(log)}>
                <td className="px-4 py-2.5 text-xs">{new Date(log.SysL_CreatedAt).toLocaleString()}</td>
                <td className="px-4 py-2.5">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                    log.SysL_Severity === 'critical' ? 'bg-red-100 text-red-700' :
                    log.SysL_Severity === 'warning' ? 'bg-yellow-100 text-yellow-700' : 'bg-blue-100 text-blue-700'
                  }`}>{log.SysL_Severity}</span>
                </td>
                <td className="px-4 py-2.5 text-xs">{log.SysL_Event}</td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500">{log.SysL_Module}</td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500">{log.SysL_UserID}</td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500 font-mono">{log.SysL_IP}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="text-center py-8 text-venflo-gray-500 text-sm">No logs match the current filters.</p>}
      </div>

      {/* Detail modal */}
      {selectedLog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setSelectedLog(null)}>
          <div className="bg-white rounded-xl p-6 max-w-lg w-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-venflo-gray-900 mb-4">Log Detail</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-venflo-gray-500">Timestamp:</span><strong>{new Date(selectedLog.SysL_CreatedAt).toLocaleString()}</strong></div>
              <div className="flex justify-between"><span className="text-venflo-gray-500">Severity:</span><span className="font-semibold capitalize">{selectedLog.SysL_Severity}</span></div>
              <div className="flex justify-between"><span className="text-venflo-gray-500">Module:</span><strong>{selectedLog.SysL_Module}</strong></div>
              <div className="flex justify-between"><span className="text-venflo-gray-500">Event:</span><strong>{selectedLog.SysL_Event}</strong></div>
              <div className="flex justify-between"><span className="text-venflo-gray-500">User:</span><span>{selectedLog.SysL_UserID}</span></div>
              <div className="flex justify-between"><span className="text-venflo-gray-500">IP:</span><span className="font-mono">{selectedLog.SysL_IP}</span></div>
              <div><span className="text-venflo-gray-500 block mb-1">Details:</span><p className="bg-venflo-gray-50 p-2 rounded text-xs">{selectedLog.SysL_Detail}</p></div>
            </div>
            <button onClick={() => setSelectedLog(null)} className="mt-4 px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm w-full">Close</button>
          </div>
        </div>
      )}

      {/* Flush confirm modal */}
      {showFlushConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-2xl">
            <h3 className="text-lg font-bold text-venflo-red mb-2">⚠ Flush System Logs</h3>
            <p className="text-sm text-venflo-gray-500 mb-4">This permanently clears all log entries. Type &quot;flush logs&quot; below to confirm.</p>
            <input type="text" value={flushText} onChange={(e) => setFlushText(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none mb-3"
              placeholder='Type "flush logs" to confirm' />
            <div className="flex gap-3">
              <button onClick={() => { setShowFlushConfirm(false); setFlushText(''); }}
                className="flex-1 py-2 border border-venflo-gray-300 rounded-lg text-sm">Cancel</button>
              <button onClick={handleFlush}
                disabled={flushText.toLowerCase() !== 'flush logs'}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold ${
                  flushText.toLowerCase() === 'flush logs' ? 'bg-venflo-red text-white' : 'bg-venflo-gray-300 text-venflo-gray-500 cursor-not-allowed'
                }`}>
                Flush All Logs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
