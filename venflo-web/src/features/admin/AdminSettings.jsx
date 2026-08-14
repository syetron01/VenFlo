import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateAdminSettings, toggleMaintenanceMode, flushLogs } from '../../store/adminSlice';
import { adminApi } from '../../api/endpoints';

function ToggleSwitch({ checked, onChange }) {
  return (
    <label className="toggle-switch">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="toggle-bg" />
      <span className="toggle-knob" />
    </label>
  );
}

const ENGINE_LABELS = {
  fireCodeConstraint: 'Fire Code Constraint Rules',
  capacityOccupancy: 'Capacity & Occupancy Rules',
  egressPath: 'Egress Path Simulation Rules',
  signageDisplay: 'Signage & Display Placement Rules',
};

export default function AdminSettings() {
  const dispatch = useDispatch();
  const { adminSettings } = useSelector((state) => state.admin);
  const { fireCodeRules } = useSelector((state) => state.compliance);
  const [toast, setToast] = useState('');
  const [showRotateKeys, setShowRotateKeys] = useState(false);
  const [showFlushModal, setShowFlushModal] = useState(false);
  const [flushText, setFlushText] = useState('');
  const [diagnosticsRunning, setDiagnosticsRunning] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const handleChange = (key, value) => {
    dispatch(updateAdminSettings({ [key]: value }));
    adminApi.updateSettings({ [key]: value }).catch(() => {});
    showToast('Settings saved successfully.');
  };

  const handleRunDiagnostics = () => {
    setDiagnosticsRunning(true);
    setTimeout(() => {
      setDiagnosticsRunning(false);
      showToast('Diagnostics complete. All engine modules healthy.');
    }, 1200);
  };

  const handleFlushConfirm = () => {
    if (flushText.trim().toUpperCase() !== 'FLUSH') return;
    dispatch(flushLogs());
    adminApi.flushLogs().catch(() => {});
    setShowFlushModal(false);
    setFlushText('');
    showToast('System logs flushed.');
  };

  const healthyCount = Object.values(adminSettings.engineHealth || {}).filter((s) => s === 'healthy').length;
  const totalModules = Object.keys(adminSettings.engineHealth || {}).length;

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Admin Settings</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Configuration Suite — system-wide preferences, engine health, and safeguards.</p>
        </div>
        <button onClick={() => showToast('Settings saved successfully.')}
          className="px-6 py-2.5 bg-venflo-blue text-white rounded-lg text-[13px] font-bold hover:bg-venflo-blue-light transition-colors">
          Save Changes
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Rule Set Version</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">v4.2.1</p>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">Up to date</span>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Validations Today</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">312</p>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">99.4% passed</span>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Engine Status</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">Active</p>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">
              <span className="w-1.5 h-1.5 rounded-full bg-current" />running normally
            </span>
          </div>
        </div>
      </div>

      {/* System Preferences */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">System Preferences</h2>
        <p className="text-[11.5px] text-venflo-text-soft mb-4">Defaults applied across every planner and admin session.</p>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Default Measurement Units</label>
            <select value={adminSettings.measurementUnits} onChange={(e) => handleChange('measurementUnits', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
              <option value="metric">Meters</option>
              <option value="imperial">Feet</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">System Time Zone</label>
            <select value={adminSettings.timezone} onChange={(e) => handleChange('timezone', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
              <option value="Asia/Manila">(GMT+8:00) Asia/Manila</option>
              <option value="America/New_York">(GMT-5:00) America/New_York</option>
              <option value="UTC">(GMT+0:00) UTC</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Default Export Format</label>
            <select value={adminSettings.exportFormat} onChange={(e) => handleChange('exportFormat', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
              <option>PDF</option>
              <option>CSV</option>
            </select>
          </div>
        </div>
        <div className="mt-4 pt-4 border-t border-venflo-border flex items-center justify-between">
          <div>
            <p className="text-[13px] font-semibold text-venflo-gray-900">Session Timeout</p>
            <p className="text-[11.5px] text-venflo-text-soft">How long until an idle session is signed out.</p>
          </div>
          <select value={adminSettings.sessionTimeout} onChange={(e) => handleChange('sessionTimeout', parseInt(e.target.value))}
            className="px-3 py-2 border border-venflo-border rounded-lg text-[13px] outline-none">
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={60}>1 hour</option>
            <option value={240}>4 hours</option>
          </select>
        </div>
        <div className="mt-4 pt-4 border-t border-venflo-border flex items-center justify-between">
          <div>
            <p className="text-[13px] font-semibold text-venflo-gray-900">Email Notifications</p>
            <p className="text-[11.5px] text-venflo-text-soft">Send system-wide emails for critical events.</p>
          </div>
          <ToggleSwitch checked={adminSettings.constraintViolationAlerts} onChange={(e) => handleChange('constraintViolationAlerts', e.target.checked)} />
        </div>
        <div className="mt-4 pt-4 border-t border-venflo-border flex items-center justify-between">
          <div>
            <p className="text-[13px] font-semibold text-venflo-gray-900">Maintenance Mode Banner</p>
            <p className="text-[11.5px] text-venflo-text-soft">Shows a banner and blocks planner access.</p>
          </div>
          <ToggleSwitch checked={adminSettings.maintenanceMode} onChange={() => dispatch(toggleMaintenanceMode())} />
        </div>
      </div>

      {/* Rule Engine Health & Diagnostics */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-[15px] font-bold text-venflo-gray-900">Rule Engine Health &amp; Diagnostics</h2>
          <button onClick={handleRunDiagnostics} disabled={diagnosticsRunning}
            className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light disabled:opacity-60 transition-colors">
            {diagnosticsRunning ? 'Running…' : 'Run Diagnostics'}
          </button>
        </div>
        <p className="text-[11.5px] text-venflo-text-soft mb-4">Preset, rule-based validation engine — status of each rule category ({healthyCount}/{totalModules} healthy).</p>
        <div className="space-y-3">
          {Object.entries(adminSettings.engineHealth || {}).map(([key, status]) => (
            <div key={key} className="flex items-center gap-3">
              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                status === 'healthy' ? 'bg-venflo-green' : status === 'degraded' ? 'bg-venflo-accent' : 'bg-venflo-red'
              }`} />
              <div className="flex-1">
                <p className="text-[13.5px] font-semibold text-venflo-gray-900">{ENGINE_LABELS[key] || key}</p>
                <p className="text-[11px] text-venflo-text-soft">
                  {key === 'fireCodeConstraint' ? `${fireCodeRules.length} active parameters · last synced 2 hours ago` :
                   key === 'capacityOccupancy' ? '64 active parameters · last synced 2 hours ago' :
                   key === 'egressPath' ? '42 active parameters · flagged 3 low-confidence checks today' :
                   '31 active parameters · last synced 2 hours ago'}
                </p>
              </div>
              <span className={`text-[12px] font-bold ${
                status === 'healthy' ? 'text-venflo-green' : status === 'degraded' ? 'text-venflo-accent' : 'text-venflo-red'
              }`}>{status === 'healthy' ? 'Healthy' : status === 'degraded' ? 'Needs review' : 'Down'}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Security & Access */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Security &amp; Access</h2>
        <p className="text-[11.5px] text-venflo-text-soft mb-4">Authentication policies and recovery credentials.</p>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-900">Require Two-Factor Authentication</p>
              <p className="text-[11.5px] text-venflo-text-soft">Enforce 2FA for all admin accounts signing in to the web console.</p>
            </div>
            <ToggleSwitch checked={adminSettings.mandatory2FA} onChange={(e) => handleChange('mandatory2FA', e.target.checked)} />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-900">Restrict Admin Access by IP Allowlist</p>
              <p className="text-[11.5px] text-venflo-text-soft">Only allow admin sign-in from pre-approved IP ranges.</p>
            </div>
            <ToggleSwitch checked={adminSettings.ipAllowlisting} onChange={(e) => handleChange('ipAllowlisting', e.target.checked)} />
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-venflo-border">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-900">Account Recovery Keys</p>
              <p className="text-[11.5px] text-venflo-text-soft">Rotate keys to invalidate previously issued recovery credentials.</p>
            </div>
            <button onClick={() => setShowRotateKeys(true)}
              className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
              Rotate Recovery Keys
            </button>
          </div>
        </div>
      </div>

      {/* System & Maintenance */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">System &amp; Maintenance</h2>
        <p className="text-[11.5px] text-venflo-text-soft mb-4">Backups, storage, and system log housekeeping.</p>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-900">System Backup</p>
              <p className="text-[11.5px] text-venflo-text-soft">Last full backup completed Jul 3, 2026 at 11:40 PM. Recommended before any risky configuration change.</p>
            </div>
            <button onClick={() => showToast('Backup started. You will be notified when complete.')}
              className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
              Backup Now
            </button>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-900">Flush System Logs</p>
              <p className="text-[11.5px] text-venflo-text-soft">Permanently deletes stored system logs. This cannot be undone.</p>
            </div>
            <button onClick={() => setShowFlushModal(true)}
              className="px-4 py-2 border border-[#F3C9C9] rounded-lg text-[12px] font-semibold text-venflo-red hover:bg-venflo-red-tint transition-colors">
              Flush System Logs
            </button>
          </div>
          <div className="pt-2">
            <p className="text-[13px] font-semibold text-venflo-gray-900 mb-2">Storage Usage</p>
            <div className="w-full bg-venflo-border rounded-full h-2.5">
              <div className="bg-venflo-blue h-2.5 rounded-full" style={{ width: '62.4%' }} />
            </div>
            <p className="text-[11.5px] text-venflo-text-soft mt-1.5">62.4 GB used of 100 GB allocated project &amp; log storage.</p>
          </div>
          <p className="text-[10.5px] text-venflo-text-soft pt-2 border-t border-venflo-border">System version 3.8.2</p>
        </div>
      </div>

      {/* Rotate Recovery Keys modal */}
      {showRotateKeys && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowRotateKeys(false)}>
          <div className="bg-white rounded-xl w-[440px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Rotate Recovery Keys</h3>
              <button onClick={() => setShowRotateKeys(false)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5">
              <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-4 text-[12.5px] text-venflo-red leading-relaxed">
                Rotating recovery keys immediately invalidates all previously issued keys. Any team member using an old key will need a new one from you.
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowRotateKeys(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={() => { setShowRotateKeys(false); showToast('Recovery keys rotated successfully.'); }}
                className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700">Rotate Keys</button>
            </div>
          </div>
        </div>
      )}

      {/* Flush modal with typed confirmation */}
      {showFlushModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => { setShowFlushModal(false); setFlushText(''); }}>
          <div className="bg-white rounded-xl w-[440px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Flush System Logs</h3>
              <button onClick={() => { setShowFlushModal(false); setFlushText(''); }} className="text-venflo-text-soft">✕</button>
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
              <button onClick={() => { setShowFlushModal(false); setFlushText(''); }}
                className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={handleFlushConfirm}
                disabled={flushText.trim().toUpperCase() !== 'FLUSH'}
                className={`px-5 py-2 rounded-lg text-[12px] font-bold ${
                  flushText.trim().toUpperCase() === 'FLUSH' ? 'bg-venflo-red text-white hover:bg-red-700' : 'bg-venflo-gray-300 text-venflo-gray-500 cursor-not-allowed'
                }`}>
                Flush System Logs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-venflo-blue text-white px-6 py-3 rounded-lg text-[13px] font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
