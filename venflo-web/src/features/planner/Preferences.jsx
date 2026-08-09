import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updatePreferences } from '../../store/authSlice';

export default function Preferences() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const prefs = currentUser?.User_Preferences || {};
  const [saved, setSaved] = useState(false);

  const handleChange = (key, value) => {
    dispatch(updatePreferences({ [key]: value }));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleNotifChange = (channel) => {
    dispatch(updatePreferences({
      notifications: { ...prefs.notifications, [channel]: !prefs.notifications?.[channel] },
    }));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-bold text-venflo-gray-900">Preferences</h1>
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">✅ Preferences updated.</div>}

      {/* Localization */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Localization</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Language</label>
            <select value={prefs.language || 'en'} onChange={(e) => handleChange('language', e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="en">English</option>
              <option value="fil">Filipino</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Timezone</label>
            <select value={prefs.timezone || 'Asia/Manila'} onChange={(e) => handleChange('timezone', e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="Asia/Manila">Asia/Manila (UTC+8)</option>
              <option value="Asia/Singapore">Asia/Singapore (UTC+8)</option>
              <option value="Asia/Tokyo">Asia/Tokyo (UTC+9)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Date Format</label>
            <select value={prefs.dateFormat || 'MM/DD/YYYY'} onChange={(e) => handleChange('dateFormat', e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Units</label>
            <select value={prefs.units || 'metric'} onChange={(e) => handleChange('units', e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="metric">Metric (m, sqm)</option>
              <option value="imperial">Imperial (ft, sq ft)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Monitoring Alerts */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Monitoring Alerts</h2>
        <div className="space-y-3">
          {[
            { key: 'push', label: 'Push Notifications' },
            { key: 'email', label: 'Email Summaries' },
            { key: 'sms', label: 'SMS Alerts (Critical only — always on)' },
          ].map((ch) => (
            <label key={ch.key} className="flex items-center justify-between">
              <span className="text-sm text-venflo-gray-700">{ch.label}</span>
              <input
                type="checkbox"
                checked={ch.key === 'sms' ? true : (prefs.notifications?.[ch.key] || false)}
                disabled={ch.key === 'sms'}
                onChange={() => handleNotifChange(ch.key)}
                className="rounded"
              />
            </label>
          ))}
        </div>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Digest Frequency</label>
          <select value={prefs.digestFrequency || 'daily'} onChange={(e) => handleChange('digestFrequency', e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
            <option value="realtime">Real-time</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </div>
      </div>

      {/* Real-Time Auditor */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-venflo-gray-900">Real-Time Auditor</h3>
            <p className="text-sm text-venflo-gray-500">Continuously check layout as you edit.</p>
          </div>
          <input type="checkbox" checked={prefs.realTimeAuditor !== false}
            onChange={(e) => handleChange('realTimeAuditor', e.target.checked)} className="rounded" />
        </div>
      </div>
    </div>
  );
}
