import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updatePreferencesAsync } from '../../store/authSlice';
import { unmuteProject } from '../../store/complianceSlice';

/* ─── Inline ToggleSwitch ─── */
function ToggleSwitch({ checked, onChange, disabled, locked }) {
  return (
    <label className={`toggle-switch ${disabled ? 'disabled' : ''}`}>
      <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} />
      <span className={`toggle-bg ${locked && checked ? 'locked' : ''}`} />
      <span className="toggle-knob" />
    </label>
  );
}

export default function Preferences() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { mutedProjects } = useSelector((state) => state.compliance);
  const prefs = currentUser?.User_Preferences || {};

  /* Local state initialized from store preferences */
  const [localPrefs, setLocalPrefs] = useState({ ...prefs });
  const [saved, setSaved] = useState(false);

  /* Re-sync whenever the profile loads or changes.
     With an empty dependency array this ran once, before fetchProfile
     resolved, so on a hard refresh the form stayed empty and "saving" wrote
     blank preferences over the real ones. */
  useEffect(() => {
    setLocalPrefs({ ...prefs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.User_ID, JSON.stringify(prefs)]);

  const isDirty = JSON.stringify(localPrefs) !== JSON.stringify(prefs);

  const handleChange = (key, value) => {
    setLocalPrefs((prev) => ({ ...prev, [key]: value }));
  };

  const handleNotifChange = (channel) => {
    setLocalPrefs((prev) => ({
      ...prev,
      notifications: { ...prev.notifications, [channel]: !prev.notifications?.[channel] },
    }));
  };

  const handleSave = () => {
    dispatch(updatePreferencesAsync(localPrefs));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleCancel = () => {
    setLocalPrefs({ ...prefs });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800 font-medium">Preferences updated.</div>}

      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Preferences</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Control how VenFlo looks, speaks, and notifies you.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={handleCancel}
            className={`px-5 py-2.5 border border-venflo-border rounded-lg text-[13px] font-semibold transition-colors ${
              isDirty ? 'text-venflo-text hover:bg-[#F7F8FC]' : 'text-venflo-gray-300 cursor-not-allowed'
            }`}
            disabled={!isDirty}>
            Cancel Changes
          </button>
          <button onClick={handleSave}
            className={`px-6 py-2.5 rounded-lg text-[13px] font-bold transition-colors ${
              isDirty ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
            }`}
            disabled={!isDirty}>
            Save Preferences
          </button>
        </div>
      </div>

      {/* Localization & Time */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Localization &amp; Time</h2>
        <p className="text-[12px] text-venflo-text-soft mb-4">These settings affect how dates, times, and measurements are displayed across your projects.</p>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1.5">Language</label>
            <select value={localPrefs.language || 'en'} onChange={(e) => handleChange('language', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              <option value="en">English</option>
              <option value="fil">Filipino</option>
              <option value="ceb">Cebuano</option>
            </select>
          </div>
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1.5">Timezone</label>
            <select value={localPrefs.timezone || 'Asia/Manila'} onChange={(e) => handleChange('timezone', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              <option value="Asia/Manila">GMT+8 Manila / Cebu</option>
              <option value="Asia/Singapore">Asia/Singapore (UTC+8)</option>
              <option value="Asia/Tokyo">Asia/Tokyo (UTC+9)</option>
            </select>
          </div>
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1.5">Date Format</label>
            <select value={localPrefs.dateFormat || 'MM/DD/YYYY'} onChange={(e) => handleChange('dateFormat', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1.5">Units</label>
            <select value={localPrefs.units || 'metric'} onChange={(e) => handleChange('units', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              <option value="metric">Metric (m, sqm)</option>
              <option value="imperial">Imperial (ft, sq ft)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Monitoring Alerts */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-4">Monitoring Alerts</h2>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-venflo-gray-700">Push Notifications</span>
            <ToggleSwitch checked={localPrefs.notifications?.push || false} onChange={() => handleNotifChange('push')} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-venflo-gray-700">Email Summaries</span>
            <ToggleSwitch checked={localPrefs.notifications?.email || false} onChange={() => handleNotifChange('email')} />
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-venflo-gray-700">Compliance Criticality SMS</span>
              <span className="status-chip always-on">ALWAYS ON</span>
            </div>
            <ToggleSwitch checked={true} disabled={true} locked={true} />
          </div>
        </div>

        {/* Digest Frequency — segmented control */}
        <div className="mt-5 pt-4 border-t border-venflo-border">
          <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-2.5">Digest Frequency</label>
          <div className="inline-flex border border-venflo-border rounded-lg overflow-hidden">
            {['realtime', 'daily', 'weekly'].map((opt) => (
              <button key={opt} onClick={() => handleChange('digestFrequency', opt)}
                className={`px-5 py-2.5 text-[12px] font-bold border-r border-venflo-border last:border-r-0 transition-colors capitalize ${
                  (localPrefs.digestFrequency || 'daily') === opt
                    ? 'bg-venflo-blue text-white'
                    : 'bg-white text-venflo-text-soft hover:bg-[#F7F8FC]'
                }`}>
                {opt === 'realtime' ? 'Real-time' : opt === 'daily' ? 'Daily' : 'Weekly'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Real-Time Auditor */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-bold text-venflo-gray-900">Real-Time Auditor</h3>
            <p className="text-[12px] text-venflo-text-soft mt-0.5">Continuously re-check your floor plan against all active fire code rules while editing.</p>
          </div>
          <ToggleSwitch checked={localPrefs.realTimeAuditor !== false} onChange={(e) => handleChange('realTimeAuditor', e ? e.target.checked : true)} />
        </div>
      </div>

      {/* Per-Project Notification Muting */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-4">Per-Project Notification Muting</h2>
        {mutedProjects.length > 0 ? (
          <div className="space-y-2 mb-4">
            {mutedProjects.map((mp) => (
              <div key={mp.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="text-[13px] font-semibold text-venflo-gray-900">{mp.name}</p>
                  <p className="text-[11.5px] text-venflo-text-soft">{mp.venue} &middot; {mp.completedDate}</p>
                </div>
                <button onClick={() => dispatch(unmuteProject(mp.id))}
                  className="text-[12px] font-semibold text-venflo-blue hover:text-venflo-blue-light transition-colors">
                  Unmute
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-venflo-text-soft mb-3">No muted projects.</p>
        )}
        <button className="text-[12.5px] font-semibold text-venflo-blue hover:text-venflo-blue-light transition-colors flex items-center gap-1">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
          Add a project to mute list
        </button>
      </div>

      {/* Footer Bar */}
      <div className="flex items-center justify-end gap-3 pt-1">
        <button onClick={handleCancel}
          className={`px-5 py-2.5 border border-venflo-border rounded-lg text-[13px] font-semibold transition-colors ${
            isDirty ? 'text-venflo-text hover:bg-[#F7F8FC]' : 'text-venflo-gray-300 cursor-not-allowed'
          }`}
          disabled={!isDirty}>
          Cancel Changes
        </button>
        <button onClick={handleSave}
          className={`px-6 py-2.5 rounded-lg text-[13px] font-bold transition-colors ${
            isDirty ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
          }`}
          disabled={!isDirty}>
          Save Preferences
        </button>
      </div>
    </div>
  );
}
