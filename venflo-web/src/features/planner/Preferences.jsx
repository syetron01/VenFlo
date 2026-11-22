import { useState, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updatePreferencesAsync } from '../../store/authSlice';
import { DATE_FORMAT_OPTIONS, TIMEZONE_OPTIONS } from '../../utils/datetime';
import { THEMES, applyTheme } from '../../utils/theme';
import { IconBell, IconCheck, IconLock } from '../../components/icons/Icons';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';

function IconGlobe({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3.5 12h17M12 3c2.4 2.4 3.7 5.6 3.7 9S14.4 18.6 12 21c-2.4-2.4-3.7-5.6-3.7-9S9.6 5.4 12 3z"
        stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

function IconPalette({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3a9 9 0 000 18c1.2 0 2-.8 2-2 0-.6-.2-1-.6-1.4-.4-.4-.6-.9-.6-1.4 0-1.1.9-2 2-2h2.4A3.8 3.8 0 0021 10.4C20.6 6.2 16.7 3 12 3z"
        stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="7.6" cy="11.2" r="1.1" fill="currentColor" />
      <circle cx="10.2" cy="7.4" r="1.1" fill="currentColor" />
      <circle cx="14.6" cy="7.8" r="1.1" fill="currentColor" />
      <circle cx="16.4" cy="11.6" r="1.1" fill="currentColor" />
    </svg>
  );
}

function CardIcon({ children }) {
  return (
    <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-venflo-blue-tint text-venflo-blue">
      {children}
    </span>
  );
}

/* ─── Inline ToggleSwitch ─── */
function ToggleSwitch({ checked, onChange, disabled, label }) {
  return (
    <label className={`toggle-switch ${disabled ? 'disabled' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-label={label}
      />
      <span className="toggle-bg" />
      <span className="toggle-knob" />
    </label>
  );
}

const cardClass = 'rounded-2xl border border-venflo-border bg-white p-5 shadow-[0_1px_2px_rgba(15,40,100,0.04),0_10px_28px_rgba(15,40,100,0.05)] sm:p-6';
const labelClass = 'mb-1.5 block text-[12.5px] font-semibold text-venflo-gray-700';
const selectClass = 'w-full appearance-none rounded-xl border border-venflo-gray-300 bg-white px-3.5 py-3 pr-10 text-[13px] text-venflo-gray-900 outline-none transition-colors hover:border-venflo-blue/50 focus:border-venflo-blue focus:ring-4 focus:ring-venflo-blue/15';

function Chevron() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-venflo-text-soft"
    >
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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
    setSaved(false);
  };

  const handleNotifChange = (channel) => {
    setLocalPrefs((prev) => ({
      ...prev,
      notifications: { ...prev.notifications, [channel]: !prev.notifications?.[channel] },
    }));
    setSaved(false);
  };

  const handleThemeChange = (value) => {
    setLocalPrefs((prev) => ({ ...prev, theme: value }));
    applyTheme(value);   // preview immediately; Save persists it
    setSaved(false);
  };

  /* The save is only reported as successful when the server accepted it —
     previously the banner appeared even if the request failed, so a dropped
     connection looked like a saved preference. */
  const handleSave = async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    setSaveError('');
    try {
      await dispatch(updatePreferencesAsync(localPrefs)).unwrap();
      setSaved(true);
      toast.success('Preferences saved.');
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
    setSaved(false);
  };

  const status = saveError
    ? 'Could not save preferences'
    : saving
      ? 'Saving…'
      : isDirty
        ? 'You have unsaved changes'
        : saved
          ? 'All changes saved'
          : 'No changes yet';

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => { event.preventDefault(); handleSave(); }}
    >
      {saveError && (
        <Alert variant="error" onDismiss={() => setSaveError('')} autoDismiss={6000}>
          {saveError}
        </Alert>
      )}

      {/* Page Header */}
      <header>
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
          Preferences
        </h1>
        <p className="mt-0.5 text-[13px] text-venflo-text-soft">Control how VenFlo looks, speaks, and notifies you.</p>
      </header>

      {/* Monitoring Alerts */}
      <section className={cardClass} aria-labelledby="monitoring-heading">
        <div className="flex items-center gap-3.5">
          <CardIcon><IconBell size={18} /></CardIcon>
          <h2 id="monitoring-heading" className="text-[16px] font-bold text-venflo-gray-900">Monitoring Alerts</h2>
        </div>

        <div className="mt-5 rounded-xl border border-venflo-border bg-venflo-bg p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-700">In-app Notifications</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-venflo-text-soft">
                Alerts appear in your notification centre. Regulatory updates are always delivered.
              </p>
            </div>
            <ToggleSwitch
              checked={localPrefs.notifications?.push || false}
              onChange={() => handleNotifChange('push')}
              label="In-app Notifications"
            />
          </div>
        </div>
      </section>

      {/* Localization & Time */}
      <section className={cardClass} aria-labelledby="localization-heading">
        <div className="flex items-start gap-3.5">
          <CardIcon><IconGlobe /></CardIcon>
          <div>
            <h2 id="localization-heading" className="text-[16px] font-bold text-venflo-gray-900">Localization &amp; Time</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-venflo-text-soft">
              These settings affect how dates and times are displayed across your projects.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 min-[640px]:grid-cols-2">
          <div>
            <label htmlFor="pref-timezone" className={labelClass}>Timezone</label>
            <div className="relative">
              <select
                id="pref-timezone"
                value={localPrefs.timezone || 'Asia/Manila'}
                onChange={(e) => handleChange('timezone', e.target.value)}
                className={selectClass}
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>{tz.label}</option>
                ))}
              </select>
              <Chevron />
            </div>
          </div>
          <div>
            <label htmlFor="pref-date-format" className={labelClass}>Date Format</label>
            <div className="relative">
              <select
                id="pref-date-format"
                value={localPrefs.dateFormat || 'Mon D, YYYY'}
                onChange={(e) => handleChange('dateFormat', e.target.value)}
                className={selectClass}
              >
                {DATE_FORMAT_OPTIONS.map((fmt) => (
                  <option key={fmt} value={fmt}>{fmt}</option>
                ))}
              </select>
              <Chevron />
            </div>
          </div>
        </div>

        <div className="mt-5 border-t border-venflo-border pt-5">
          <span className={labelClass} id="units-label">Units</span>
          <div
            role="textbox"
            aria-readonly="true"
            aria-labelledby="units-label"
            tabIndex={0}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-venflo-border bg-venflo-bg px-3.5 py-3 text-[13px] text-venflo-text-soft outline-none focus-visible:ring-4 focus-visible:ring-venflo-blue/15"
          >
            <span>Metric (m, m², sqm/person)</span>
            <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-venflo-border bg-white px-2 py-0.5 text-[10.5px] font-semibold text-venflo-text-soft">
              <IconLock size={11} />
              Fixed
            </span>
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-venflo-text-soft">
            RA 9514 is metric, so every measurement and compliance value is shown in metres — imperial display is not offered.
          </p>
        </div>
      </section>

      {/* Appearance */}
      <section className={cardClass} aria-labelledby="appearance-heading">
        <div className="flex items-start gap-3.5">
          <CardIcon><IconPalette /></CardIcon>
          <div>
            <h2 id="appearance-heading" className="text-[16px] font-bold text-venflo-gray-900">Appearance</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-venflo-text-soft">
              Pick the accent colour used for buttons, links, and highlights across VenFlo.
            </p>
          </div>
        </div>

        <div role="radiogroup" aria-label="Accent colour" className="mt-5 flex flex-wrap gap-2.5">
          {THEMES.map((t) => {
            const active = currentTheme === t.value;
            return (
              <label
                key={t.value}
                className={`relative flex cursor-pointer items-center gap-2.5 rounded-full border px-3.5 py-2.5 text-[12.5px] font-semibold transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-venflo-blue/15 ${
                  active
                    ? 'border-venflo-blue bg-venflo-blue-tint text-venflo-gray-900 shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-venflo-blue)_14%,transparent)]'
                    : 'border-venflo-border bg-white text-venflo-text-soft hover:border-venflo-gray-300'
                }`}
              >
                <input
                  type="radio"
                  name="accent"
                  value={t.value}
                  id={`acc-${t.value}`}
                  checked={active}
                  onChange={() => handleThemeChange(t.value)}
                  className="sr-only"
                />
                <span
                  className="h-4 w-4 rounded-full border border-black/10"
                  style={{ backgroundColor: t.swatch }}
                  aria-hidden="true"
                />
                {t.label}
                {active && <IconCheck size={13} className="text-venflo-blue" />}
              </label>
            );
          })}
        </div>
      </section>

      {/* Action bar */}
      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] font-medium text-venflo-text-soft" aria-live="polite">
            {status}
          </p>
          <div className="flex w-full gap-3 sm:w-auto">
            <button
              type="button"
              onClick={handleCancel}
              disabled={!isDirty || saving}
              className="flex-1 rounded-full border border-venflo-gray-300 bg-white px-5 py-2.5 text-[13px] font-semibold text-venflo-text transition-colors hover:bg-[#F7F8FC] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white sm:flex-none"
            >
              Cancel Changes
            </button>
            <button
              type="submit"
              disabled={!isDirty || saving}
              className="flex-1 rounded-full bg-venflo-blue px-6 py-2.5 text-[13px] font-bold text-white shadow-[0_10px_24px_-10px_color-mix(in_srgb,var(--color-venflo-blue)_70%,transparent)] transition-all hover:-translate-y-px hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-venflo-blue/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 sm:flex-none"
            >
              {saving ? 'Saving…' : 'Save Preferences'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
