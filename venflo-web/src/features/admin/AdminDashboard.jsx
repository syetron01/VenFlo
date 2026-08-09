import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';

export default function AdminDashboard() {
  const { users } = useSelector((state) => state.auth);
  const { systemLogs, adminSettings } = useSelector((state) => state.admin);
  const { fireCodeRules } = useSelector((state) => state.compliance);

  const activeUsers = users.filter((u) => u.User_Status === 'active');
  const criticalLogs = systemLogs.filter((l) => l.SysL_Severity === 'critical');
  const recentCritical = systemLogs.filter((l) => l.SysL_Severity === 'critical').slice(0, 5);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-venflo-gray-900">System Command Center</h1>

      {/* Health cards */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: 'Active Users', value: activeUsers.length, sub: `${users.filter(u => u.User_Status === 'active').length} online now`, color: 'text-venflo-green' },
          { label: 'Active Fire Code Rules', value: fireCodeRules.length, sub: `v${fireCodeRules[0]?.Frcode_Version || 1}`, color: 'text-venflo-blue' },
          { label: 'Critical Logs', value: criticalLogs.length, sub: 'Needs review', color: 'text-venflo-red' },
          { label: 'System Status', value: 'Online', sub: `Uptime: 99.8%`, color: 'text-venflo-green' },
        ].map((c) => (
          <div key={c.label} className="bg-white rounded-xl border border-venflo-gray-200 p-5">
            <p className="text-xs text-venflo-gray-500 uppercase">{c.label}</p>
            <p className={`text-3xl font-bold mt-1 ${c.color}`}>{c.value}</p>
            <p className="text-xs text-venflo-gray-500 mt-1">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Health details */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
          <h2 className="font-semibold text-venflo-gray-900 mb-3">System Health</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>Uptime</span><span className="text-venflo-green font-semibold">99.8%</span></div>
            <div className="flex justify-between"><span>API Latency</span><span className="font-semibold">45ms</span></div>
            <div className="flex justify-between"><span>Queued Jobs</span><span className="font-semibold">3</span></div>
            <div className="flex justify-between"><span>Maintenance Mode</span>
              <span className={adminSettings.maintenanceMode ? 'text-venflo-red' : 'text-venflo-green'}>
                {adminSettings.maintenanceMode ? 'ON' : 'OFF'}
              </span>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
          <h2 className="font-semibold text-venflo-gray-900 mb-3">Engine Health</h2>
          <div className="space-y-2 text-sm">
            {Object.entries(adminSettings.engineHealth || {}).map(([key, status]) => (
              <div key={key} className="flex justify-between items-center">
                <span className="text-venflo-gray-700 capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                  status === 'healthy' ? 'bg-green-100 text-green-700' :
                  status === 'degraded' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                }`}>{status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Jump to modules */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="font-semibold text-venflo-gray-900 mb-3">Jump to a Module</h2>
        <div className="grid grid-cols-4 gap-3">
          {[
            { to: '/admin/logs', label: 'System Logs', count: systemLogs.length },
            { to: '/admin/accounts', label: 'Manage Accounts', count: users.length },
            { to: '/admin/fire-code-rules', label: 'Fire Code Rules', count: fireCodeRules.length },
            { to: '/admin/assets', label: 'Display Management', count: null },
          ].map((m) => (
            <Link key={m.to} to={m.to}
              className="border border-venflo-gray-200 rounded-lg p-3 text-center hover:border-venflo-blue transition-colors">
              <p className="text-sm font-semibold text-venflo-gray-900">{m.label}</p>
              {m.count !== null && <p className="text-xs text-venflo-gray-500 mt-0.5">{m.count} items</p>}
            </Link>
          ))}
        </div>
      </div>

      {/* Recent critical logs */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="font-semibold text-venflo-gray-900 mb-3">Recent Critical Logs</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-venflo-gray-500 border-b border-venflo-gray-200">
              <th className="py-2">Time</th>
              <th className="py-2">Event</th>
              <th className="py-2">Module</th>
              <th className="py-2">IP</th>
            </tr>
          </thead>
          <tbody>
            {recentCritical.map((log) => (
              <tr key={log.SysL_ID} className="border-b border-venflo-gray-100">
                <td className="py-2 text-xs">{new Date(log.SysL_CreatedAt).toLocaleString()}</td>
                <td className="py-2 text-xs">{log.SysL_Event}</td>
                <td className="py-2 text-xs">{log.SysL_Module}</td>
                <td className="py-2 text-xs text-venflo-gray-500">{log.SysL_IP}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
