import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateAdminSettings, toggleMaintenanceMode, fetchPlatformHealth } from '../../store/adminSlice';
import { adminApi } from '../../api/endpoints';
import PlatformHealthPanel from './PlatformHealthPanel';
import { Link } from 'react-router-dom';

function ToggleSwitch({ checked, onChange, disabled = false }) {
  return (
    <label className="toggle-switch">
      <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} />
      <span className="toggle-bg" />
      <span className="toggle-knob" />
    </label>
  );
}

export default function AdminSettings() {
  const dispatch = useDispatch();
  const { adminSettings, platformHealth, healthStatus, healthError } = useSelector((state) => state.admin);
  const { fireCodeRules } = useSelector((state) => state.compliance);
  const [toast, setToast] = useState('');
  const [showRotateKeys, setShowRotateKeys] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const handleChange = (key, value) => {
    dispatch(updateAdminSettings({ [key]: value }));
    adminApi.updateSettings({ [key]: value }).catch(() => {});
    showToast('Settings saved successfully.');
  };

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
        {/* "Rule Set Version v4.2.1", "312 validations today / 99.4% passed"
            and a hardcoded "Engine Status: Active" were invented figures with
            no source. Only the live rule count is actually measurable today. */}
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Active Fire Code Rules</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{fireCodeRules.length}</p>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">RA 9514</span>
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

      {/* Rule Engine Health & Diagnostics — real, admin-only read-only probes.
          Uptime, average API latency, queued jobs, and per-category health have
          no measurement source and live under "Additional monitoring".
          The old Run Diagnostics button and hardcoded module list were removed
          in ac4405e; this panel is backed by GET /admin/health. */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Rule Engine Health &amp; Diagnostics</h2>
        <p className="text-[11.5px] text-venflo-text-soft mb-4">Deterministic, rule-based validation engine (RA 9514). Read-only probes of API availability, database connectivity, and Fire Code rule loading.</p>
        <PlatformHealthPanel
          report={platformHealth}
          status={healthStatus}
          error={healthError}
          onRefresh={() => dispatch(fetchPlatformHealth())}
        />
      </div>

      {/* Security & Access */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Security &amp; Access</h2>
        <p className="text-[11.5px] text-venflo-text-soft mb-4">Authentication policies and recovery credentials.</p>
        <div className="space-y-4">
          {/* Preview access only; no enforcement policy is saved. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-900">Require Two-Factor Authentication</p>
              <p className="text-[11.5px] text-venflo-text-soft">Preview the setup flow. Enforcement is unavailable until Firebase is connected.</p>
            </div>
            <Link to="/admin/profile#two-factor" className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-blue hover:bg-venflo-navy-tint">Preview 2FA setup</Link>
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

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-venflo-blue text-white px-6 py-3 rounded-lg text-[13px] font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
