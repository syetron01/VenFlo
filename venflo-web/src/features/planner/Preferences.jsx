import { useState, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updatePreferencesAsync } from '../../store/authSlice';
import { DATE_FORMAT_OPTIONS, TIMEZONE_OPTIONS } from '../../utils/datetime';
import { THEMES, applyTheme } from '../../utils/theme';
import { IconCheck } from '../../components/icons/Icons';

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
  const prefs = currentUser?.User_Preferences || {};

  /* Local state initialized from store preferences */
  const [localPrefs, setLocalPrefs] = useState({ ...prefs });
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  /* Re-sync whenever the profile loads or changes.
     With an empty dependency array this ran once, before fetchProfile
     resolved, so on a hard refresh the form stayed empty and "saving" wrote
     blank preferences over the real ones. */
  useEffect(() => {
    setLocalPrefs({ ...prefs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.User_ID, JSON.stringify(prefs)]);

  /* Theme is previewed on click, so cancelling or leaving without saving has
     to put the saved palette back. */
  const currentTheme = localPrefs.theme || 'navy';
  const savedTheme = useRef(prefs.theme || 'navy');
  useEffect(() => { savedTheme.current = prefs.theme || 'navy'; }, [prefs.theme]);
  useEffect(() => () => applyTheme(savedTheme.current), []);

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

  const handleThemeChange = (value) => {
    setLocalPrefs((prev) => ({ ...prev, theme: value }));
    applyTheme(value);   // preview immediately; Save persists it
  };

  /* The save is only reported as successful when the server accepted it —
     previously the banner appeared even if the request failed, so a dropped
     connection looked like a saved preference. */
  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await dispatch(updatePreferencesAsync(localPrefs)).unwrap();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setSaveError(err || 'Could not save preferences — nothing was changed.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setLocalPrefs({ ...prefs });
    applyTheme(prefs.theme);
    setSaveError('');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800 font-medium">Preferences updated.</div>}
      {saveError && <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-3 text-sm text-venflo-red font-medium">{saveError}</div>}

      {/* Page Header — the only Save/Cancel pair lives at the foot of the form */}
      <div>
        <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Preferences</h1>
        <p className="text-[13px] text-venflo-text-soft mt-0.5">Control how VenFlo looks, speaks, and notifies you.</p>
      </div>

      {/* Localization & Time */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Localization &amp; Time</h2>
        <p className="text-[12px] text-venflo-text-soft mb-4">These settings affect how dates and times are displayed across your projects.</p>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1.5">Timezone</label>
            <select value={localPrefs.timezone || 'Asia/Manila'} onChange={(e) => handleChange('timezone', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value}>{tz.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1.5">Date Format</label>
            <select value={localPrefs.dateFormat || 'MM/DD/YYYY'} onChange={(e) => handleChange('dateFormat', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              {DATE_FORMAT_OPTIONS.map((fmt) => (
                <option key={fmt} value={fmt}>{fmt}</option>
              ))}
            </select>
          </div>
        </div>
        {/* Measurement units are not a preference: RA 9514 thresholds, the
            layout geometry, and every compliance export are metric. An
            imperial selector would change labels without changing the numbers
            the code is enforced in. */}
        <div className="mt-4 pt-4 border-t border-venflo-border">
          <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1.5">Units</label>
          <div className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] text-venflo-text-soft bg-venflo-bg">
            Metric (m, m², sqm/person)
          </div>
          <p className="text-[11.5px] text-venflo-text-soft mt-1.5">
            RA 9514 is metric, so every measurement and compliance value is shown in metres — imperial display is not offered.
          </p>
        </div>
      </div>

      {/* Appearance */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Appearance</h2>
        <p className="text-[12px] text-venflo-text-soft mb-4">Pick the accent colour used for buttons, links, and highlights across VenFlo.</p>
        <div className="flex flex-wrap gap-2.5">
          {THEMES.map((t) => {
            const active = currentTheme === t.value;
            return (
              <button key={t.value} type="button" onClick={() => handleThemeChange(t.value)}
                aria-pressed={active}
                className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-[12.5px] font-semibold transition-colors ${
                  active
                    ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-gray-900'
                    : 'border-venflo-border text-venflo-text-soft hover:bg-[#F7F8FC]'
                }`}>
                <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: t.swatch }} />
                {t.label}
                {active && <IconCheck size={13} className="text-venflo-blue" />}
              </button>
            );
          })}
        </div>
        <p className="text-[11.5px] text-venflo-text-soft mt-3">
          Floor-plan colours and compliance indicators stay fixed — the theme only repaints the interface.
        </p>
      </div>

      {/* Monitoring Alerts */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-4">Monitoring Alerts</h2>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-700">In-app Notifications</p>
              <p className="text-[11.5px] text-venflo-text-soft mt-0.5">
                Alerts appear in your notification centre. Regulatory updates are always delivered.
              </p>
            </div>
            <ToggleSwitch checked={localPrefs.notifications?.push || false} onChange={() => handleNotifChange('push')} />
          </div>
        </div>
      </div>

      {/* Footer Bar — the only Save/Cancel pair on the page */}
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
            isDirty && !saving ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
          }`}
          disabled={!isDirty || saving}>
          {saving ? 'Saving…' : 'Save Preferences'}
        </button>
      </div>
    </div>
  );
}
