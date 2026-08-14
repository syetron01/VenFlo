import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';

/* Prototype-style pill + dot components */
function LivePill({ children, tone = 'green' }) {
  const tones = {
    green: 'bg-venflo-green-tint text-venflo-green',
    red: 'bg-venflo-red-tint text-venflo-red',
    amber: 'bg-venflo-accent-light text-venflo-accent',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${tones[tone]}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

function StatusDot({ color }) {
  return <span className={`w-2 h-2 rounded-full ${color} flex-shrink-0`} />;
}

export default function AdminDashboard() {
  const { users } = useSelector((state) => state.auth);
  const { systemLogs, adminSettings } = useSelector((state) => state.admin);
  const { fireCodeRules } = useSelector((state) => state.compliance);
  const navigate = useNavigate();

  const activeUsers = users.filter((u) => u.User_Status === 'active');
  const criticalLogs = systemLogs.filter((l) => l.SysL_Severity === 'critical');
  const flaggedUsers = users.filter((u) => u.User_Status === 'flagged');
  const recentCritical = criticalLogs.slice(0, 5);

  const [selectedLog, setSelectedLog] = useState(null);

  return (
    <div className="space-y-6">
      {/* Page head */}
      <div>
        <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>System Command Center</h1>
        <p className="text-[13px] text-venflo-text-soft mt-0.5">Live platform health, access activity, and the modules that need your attention right now.</p>
      </div>

      {/* Stat cards — 3 (matches prototype) */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Active Users</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{users.length}</p>
            <LivePill>84 online</LivePill>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Active Rules</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{fireCodeRules.length}</p>
            <LivePill>+3 this month</LivePill>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Critical Logs</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-red">{criticalLogs.length}</p>
            <LivePill tone="red">Needs review</LivePill>
          </div>
        </div>
      </div>

      {/* System Health Strip — 4 segments */}
      <div className="bg-white rounded-xl border border-venflo-border p-5">
        <div className="grid grid-cols-4 gap-4">
          <div className="flex items-center gap-2.5">
            <StatusDot color="bg-venflo-green" />
            <div>
              <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">System Status</p>
              <p className="text-[13px] font-semibold text-venflo-gray-900">All Systems Operational</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <StatusDot color="bg-venflo-green" />
            <div>
              <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Uptime (30d)</p>
              <p className="text-[13px] font-semibold text-venflo-gray-900">99.98%</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <StatusDot color="bg-venflo-green" />
            <div>
              <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">API Latency</p>
              <p className="text-[13px] font-semibold text-venflo-gray-900">142 ms avg</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <StatusDot color="bg-venflo-accent" />
            <div>
              <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Queued Jobs</p>
              <p className="text-[13px] font-semibold text-venflo-gray-900">3 pending</p>
            </div>
          </div>
        </div>
      </div>

      {/* Jump to a Module */}
      <div>
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-3">Jump to a Module</h2>
        <div className="grid grid-cols-4 gap-4">
          {[
            { to: '/admin/logs', label: 'System Logs', desc: 'Full audit trail of admin and system-level activity, with export and filtering.', meta: `${systemLogs.length} events today`, metaTone: 'text-venflo-green' },
            { to: '/admin/accounts', label: 'Manage Accounts', desc: 'Oversee system access and control user statuses for event safety and planning.', meta: `${flaggedUsers.length} flags need review`, metaTone: 'text-venflo-red' },
            { to: '/admin/fire-code-rules', label: 'Fire Code Rules', desc: 'Configure occupancy limits, clearance thresholds, and RA 9514 compliance rules.', meta: `${fireCodeRules.length} active rules`, metaTone: 'text-venflo-green' },
            { to: '/admin/display-management', label: 'Display Management', desc: 'Manage assets and venue templates available across every project.', meta: 'Assets & venue types', metaTone: 'text-venflo-green' },
          ].map((m) => (
            <div key={m.to} className="bg-white rounded-xl border border-venflo-border p-4 flex flex-col">
              <p className="text-[14px] font-bold text-venflo-gray-900">{m.label}</p>
              <p className="text-[12px] text-venflo-text-soft mt-1 leading-relaxed flex-1">{m.desc}</p>
              <p className={`text-[11.5px] font-semibold mt-2 ${m.metaTone}`}>{m.meta}</p>
              <button
                onClick={() => navigate(m.to)}
                className="mt-3 w-full py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light transition-colors"
              >
                Launch Viewer
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Critical Logs */}
      <div className="bg-white rounded-xl border border-venflo-border p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[15px] font-bold text-venflo-gray-900">Recent Critical Logs</h2>
          <Link to="/admin/logs" className="text-[12px] font-semibold text-venflo-blue hover:underline">View All</Link>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider border-b border-venflo-border">
              <th className="py-2.5 pr-3">Timestamp</th>
              <th className="py-2.5 pr-3">Event</th>
              <th className="py-2.5 pr-3">Severity</th>
              <th className="py-2.5 pr-3">Source</th>
              <th className="py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {recentCritical.map((log) => (
              <tr key={log.SysL_ID} className="border-b border-venflo-border last:border-b-0">
                <td className="py-2.5 pr-3 text-[12.5px]">{new Date(log.SysL_CreatedAt).toLocaleString()}</td>
                <td className="py-2.5 pr-3 text-[12.5px]">{log.SysL_Event}</td>
                <td className="py-2.5 pr-3">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-venflo-red">
                    <span className="w-1.5 h-1.5 rounded-full bg-venflo-red" />
                    {log.SysL_Severity === 'critical' ? 'Critical' : log.SysL_Severity}
                  </span>
                </td>
                <td className="py-2.5 pr-3 text-[12.5px] text-venflo-text-soft">
                  {log.SysL_Module}{log.SysL_IP ? ` — ${log.SysL_IP}` : ''}
                </td>
                <td className="py-2.5">
                  <button onClick={() => setSelectedLog(log)} className="text-[12px] font-semibold text-venflo-blue hover:underline">
                    View Details
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-venflo-border">
          <p className="text-[11.5px] text-venflo-text-soft">Showing {recentCritical.length} of {criticalLogs.length} critical logs</p>
          <Link to="/admin/logs" className="text-[12px] font-semibold text-venflo-blue hover:underline">Open System Logs →</Link>
        </div>
      </div>

      {/* Log detail modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => setSelectedLog(null)}>
          <div className="bg-white rounded-xl w-[480px] max-h-[80vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">Log Details</h3>
              <button onClick={() => setSelectedLog(null)} className="text-venflo-text-soft hover:text-venflo-gray-900">✕</button>
            </div>
            <div className="p-5 space-y-2.5 text-[13px]">
              <div><span className="font-bold text-venflo-text-soft">Event:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Event}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Timestamp:</span> <span className="text-venflo-gray-900">{new Date(selectedLog.SysL_CreatedAt).toLocaleString()}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Severity:</span> <span className="text-venflo-red font-semibold capitalize">{selectedLog.SysL_Severity}</span></div>
              <div><span className="font-bold text-venflo-text-soft">Module:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Module}</span></div>
              <div><span className="font-bold text-venflo-text-soft">IP Address:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_IP || 'internal'}</span></div>
              {selectedLog.SysL_Detail && (
                <div><span className="font-bold text-venflo-text-soft">Details:</span> <span className="text-venflo-gray-900">{selectedLog.SysL_Detail}</span></div>
              )}
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setSelectedLog(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
