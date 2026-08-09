import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateAdminSettings, toggleMaintenanceMode } from '../../store/adminSlice';

export default function AdminSettings() {
  const dispatch = useDispatch();
  const { adminSettings } = useSelector((state) => state.admin);
  const [saved, setSaved] = useState(false);

  const handleChange = (key, value) => {
    dispatch(updateAdminSettings({ [key]: value }));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-bold text-venflo-gray-900">Admin Settings — System Configuration</h1>
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">✅ Settings updated.</div>}

      {/* Platform defaults */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Platform Defaults</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Measurement Units</label>
            <select value={adminSettings.measurementUnits} onChange={(e) => handleChange('measurementUnits', e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="metric">Metric (m, sqm)</option>
              <option value="imperial">Imperial (ft, sq ft)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Timezone</label>
            <select value={adminSettings.timezone} onChange={(e) => handleChange('timezone', e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="Asia/Manila">Asia/Manila (UTC+8)</option>
              <option value="Asia/Singapore">Asia/Singapore (UTC+8)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Export Format</label>
            <select value={adminSettings.exportFormat} onChange={(e) => handleChange('exportFormat', e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="PDF">PDF</option>
              <option value="DXF">DXF</option>
              <option value="CSV">CSV</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Session Timeout (min)</label>
            <input type="number" value={adminSettings.sessionTimeout} onChange={(e) => handleChange('sessionTimeout', parseInt(e.target.value) || 30)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
          </div>
        </div>
      </div>

      {/* System Behaviors */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">System Behaviors</h2>
        <div className="space-y-3">
          <label className="flex items-center justify-between">
            <div>
              <span className="text-sm text-venflo-gray-700">Maintenance Mode</span>
              <p className="text-xs text-venflo-gray-500">Shows a banner and blocks planner access.</p>
            </div>
            <input type="checkbox" checked={adminSettings.maintenanceMode} onChange={() => dispatch(toggleMaintenanceMode())} />
          </label>
          <label className="flex items-center justify-between">
            <div>
              <span className="text-sm text-venflo-gray-700">Constraint Violation Email Alerts</span>
              <p className="text-xs text-venflo-gray-500">Send email when critical violations are detected.</p>
            </div>
            <input type="checkbox" checked={adminSettings.constraintViolationAlerts}
              onChange={(e) => handleChange('constraintViolationAlerts', e.target.checked)} />
          </label>
        </div>
      </div>

      {/* Engine Health */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Compliance Engine Health</h2>
        <div className="space-y-2 text-sm">
          {Object.entries(adminSettings.engineHealth || {}).map(([key, status]) => (
            <div key={key} className="flex items-center justify-between p-2 bg-venflo-gray-50 rounded-lg">
              <span className="text-venflo-gray-700 capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                status === 'healthy' ? 'bg-green-100 text-green-700' :
                status === 'degraded' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
              }`}>{status}</span>
            </div>
          ))}
        </div>
        <button className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm hover:bg-venflo-blue-light">
          Run Diagnostics
        </button>
      </div>

      {/* Security & Access */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Security & Access</h2>
        <div className="space-y-3">
          <label className="flex items-center justify-between">
            <div>
              <span className="text-sm text-venflo-gray-700">Mandatory 2FA for Admins</span>
              <p className="text-xs text-venflo-gray-500">All admin accounts must use two-factor authentication.</p>
            </div>
            <input type="checkbox" checked={adminSettings.mandatory2FA}
              onChange={(e) => handleChange('mandatory2FA', e.target.checked)} />
          </label>
          <label className="flex items-center justify-between">
            <div>
              <span className="text-sm text-venflo-gray-700">IP Allowlisting</span>
              <p className="text-xs text-venflo-gray-500">Restrict admin access to specific IP ranges.</p>
            </div>
            <input type="checkbox" checked={adminSettings.ipAllowlisting}
              onChange={(e) => handleChange('ipAllowlisting', e.target.checked)} />
          </label>
        </div>
      </div>
    </div>
  );
}
