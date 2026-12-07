import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout, updatePreferencesAsync, updateProfileAsync } from '../../store/authSlice';
import {
  DATE_FORMAT_OPTIONS,
  DEFAULT_DATE_TIME_PREFS,
  formatClock,
  formatDate,
  formatDateTime,
} from '../../utils/datetime';
import { THEMES, applyTheme } from '../../utils/theme';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import AdminTwoFactor from './AdminTwoFactor';
import { toast } from '../../utils/toast';

const ADMIN_PRIVILEGES = [
  {
    title: 'Fire Code Rules Governance',
    desc: 'Thresholds, custom rules & archive control',
    to: '/admin/fire-code-rules',
  },
  {
    title: 'Event Planner Moderation',
    desc: 'Account status, suspensions & audit trails',
    to: '/admin/accounts',
  },
  {
    title: 'System & Audit Logs',
    desc: 'Infrastructure, AI engine & security events',
    to: '/admin/logs',
  },
  {
    title: 'Display & Template Management',
    desc: 'Venue templates & spatial asset catalog',
    to: '/admin/display-management',
  },
];

const CARD_STYLE = {
  boxShadow: '0 1px 2px rgba(15,40,100,0.05), 0 10px 28px -12px rgba(15,40,100,0.12)',
};

export default function AdminProfile() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);
  const dtPrefs = useDateTimePrefs();

  const [email, setEmail] = useState(currentUser?.User_Email || '');
  const [savingEmail, setSavingEmail] = useState(false);

  const [dateFormat, setDateFormat] = useState(dtPrefs.dateFormat || DEFAULT_DATE_TIME_PREFS.dateFormat);
  const [timeFormat, setTimeFormat] = useState(dtPrefs.timeFormat || DEFAULT_DATE_TIME_PREFS.timeFormat);
  const [theme, setTheme] = useState(dtPrefs.theme || 'navy');
  const savedTheme = useRef(dtPrefs.theme || 'navy');
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    setEmail(currentUser?.User_Email || '');
  }, [currentUser?.User_Email]);

  useEffect(() => {
    setDateFormat(dtPrefs.dateFormat || DEFAULT_DATE_TIME_PREFS.dateFormat);
    setTimeFormat(dtPrefs.timeFormat || DEFAULT_DATE_TIME_PREFS.timeFormat);
    const nextTheme = dtPrefs.theme || 'navy';
    setTheme(nextTheme);
    savedTheme.current = nextTheme;
  }, [dtPrefs.dateFormat, dtPrefs.timeFormat, dtPrefs.theme]);

  useEffect(() => () => applyTheme(savedTheme.current), []);

  const handleSaveContact = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      toast.error('Enter a valid administrator email address.');
      return;
    }
    setSavingEmail(true);
    try {
      const result = await dispatch(updateProfileAsync({ User_Email: trimmed }));
      if (updateProfileAsync.rejected.match(result)) {
        toast.error(result.payload || 'Could not update administrator email.');
        return;
      }
      toast.success('Administrator contact email updated.');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleThemeSelect = (value) => {
    setTheme(value);
    applyTheme(value);
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const result = await dispatch(updatePreferencesAsync({ dateFormat, timeFormat, theme }));
      if (updatePreferencesAsync.rejected.match(result)) {
        applyTheme(savedTheme.current);
        toast.error(result.payload || 'Could not save display preferences.');
        return;
      }
      savedTheme.current = theme;
      toast.success('Display preferences saved.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSignOut = () => {
    dispatch(logout());
    navigate('/login', { replace: true });
  };

  const previewPrefs = { ...dtPrefs, dateFormat, timeFormat };
  const sampleIso = new Date().toISOString();
  const previewClock = formatClock(sampleIso, previewPrefs);
  const previewTimestamp = formatDateTime(sampleIso, previewPrefs);
  const previewDate = formatDate(sampleIso, previewPrefs);

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-venflo-blue hover:underline mb-2"
          >
            ← Back to Dashboard
          </Link>
          <h1
            className="text-[24px] font-bold tracking-tight text-venflo-blue-dark"
            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          >
            System Admin Profile
          </h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">
            Single-administrator identity, date display preferences, and sign-in security.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded-full border border-venflo-green/25 bg-venflo-green-tint px-3.5 py-1.5 text-[11.5px] font-semibold text-venflo-green">
            <span className="h-2 w-2 rounded-full bg-venflo-green" aria-hidden="true" />
            Session Active · 2FA Verified
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-venflo-border bg-white px-3.5 py-1.5 text-[12px] font-semibold text-venflo-red hover:bg-venflo-red-tint transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 xl:grid-cols-[310px_minmax(0,1fr)] gap-6 items-start">
        {/* Left rail: Identity + Governance shortcuts */}
        <div className="space-y-5 xl:sticky xl:top-6">
          <div className="overflow-hidden rounded-[20px] border border-venflo-border bg-white" style={CARD_STYLE}>
            <div
              className="h-20 w-full"
              style={{ background: 'linear-gradient(135deg, #1A2B6D 0%, #3751B5 100%)' }}
            />
            <div className="px-6 pb-6 text-center">
              <div
                className="mx-auto -mt-9 mb-3 flex h-18 w-18 items-center justify-center rounded-2xl border-4 border-white shadow-md"
                style={{ background: 'linear-gradient(135deg, #4C5FA8 0%, #1A2B6D 100%)' }}
              >
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z"
                    stroke="white"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path d="M9 12l2 2 4-4" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <p className="text-[17px] font-bold text-venflo-blue-dark" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
                System Admin
              </p>
              <p className="text-[11.5px] font-medium text-venflo-text-soft mt-0.5">
                Administrator · Full Platform Access
              </p>
              {currentUser?.User_Email && (
                <span className="mt-2.5 inline-block rounded-full bg-venflo-navy-tint px-3 py-1 text-[11.5px] font-semibold text-venflo-blue break-all">
                  {currentUser.User_Email}
                </span>
              )}

              <dl className="mt-5 space-y-2.5 border-t border-venflo-border pt-4 text-left text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-venflo-text-soft">Account Type</dt>
                  <dd className="font-semibold text-venflo-gray-900">Single System Admin</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-venflo-text-soft">Created</dt>
                  <dd className="font-semibold text-venflo-gray-900">
                    {currentUser?.User_CreatedAt ? formatDate(currentUser.User_CreatedAt, dtPrefs) : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-venflo-text-soft">Last sign-in</dt>
                  <dd className="font-semibold text-venflo-gray-900">
                    {currentUser?.User_LastLogin ? formatDate(currentUser.User_LastLogin, dtPrefs) : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-venflo-text-soft">Two-factor auth</dt>
                  <dd>
                    <a href="#two-factor" className="font-semibold text-venflo-blue hover:underline">
                      Enabled
                    </a>
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="overflow-hidden rounded-[20px] border border-venflo-border bg-white" style={CARD_STYLE}>
            <div className="border-b border-venflo-border bg-venflo-blue-tint/70 px-5 py-3.5">
              <h2 className="text-[14px] font-bold text-venflo-blue-dark">Governance Scope</h2>
              <p className="text-[11px] text-venflo-text-soft mt-0.5">Modules managed by this account</p>
            </div>
            <div className="divide-y divide-venflo-border">
              {ADMIN_PRIVILEGES.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="group flex items-center justify-between gap-3 px-5 py-3 hover:bg-venflo-blue-tint/35 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold text-venflo-gray-900 group-hover:text-venflo-blue transition-colors">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-venflo-text-soft truncate">{item.desc}</p>
                  </div>
                  <span className="text-venflo-text-soft group-hover:text-venflo-blue text-[13px] flex-shrink-0" aria-hidden="true">
                    →
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Right column: Contact, Date Format, and 2FA Security */}
        <div className="space-y-6">
          {/* 1. Admin Account Contact */}
          <form onSubmit={handleSaveContact} className="overflow-hidden rounded-[20px] border border-venflo-border bg-white" style={CARD_STYLE}>
            <div className="flex items-center justify-between gap-3 border-b border-venflo-border bg-venflo-blue-tint/70 px-6 py-4">
              <div>
                <h2 className="text-[15.5px] font-bold text-venflo-blue-dark">Admin Account Contact</h2>
                <p className="text-[11.5px] text-venflo-text-soft mt-0.5">
                  Primary email address for the single System Admin account.
                </p>
              </div>
              <span className="rounded-full bg-white px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-venflo-blue border border-venflo-border">
                Identity
              </span>
            </div>
            <div className="p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                <div>
                  <label htmlFor="admin-role" className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-1.5">
                    Account Role
                  </label>
                  <input
                    id="admin-role"
                    type="text"
                    value="System Admin"
                    disabled
                    className="w-full px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] font-semibold bg-venflo-gray-50 text-venflo-text-soft cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="admin-email" className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-1.5">
                    Admin Email Address
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20 text-venflo-gray-900"
                  />
                </div>
              </div>
              <div className="flex justify-end border-t border-venflo-border pt-4">
                <button
                  type="submit"
                  disabled={savingEmail}
                  className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12.5px] font-bold hover:bg-venflo-blue-light transition-colors disabled:opacity-50"
                >
                  {savingEmail ? 'Saving…' : 'Update Contact Email'}
                </button>
              </div>
            </div>
          </form>

          {/* 2. Display & Appearance Preferences */}
          <form onSubmit={handleSavePreferences} className="overflow-hidden rounded-[20px] border border-venflo-border bg-white" style={CARD_STYLE}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-venflo-border bg-venflo-blue-tint/70 px-6 py-4">
              <div>
                <h2 className="text-[15.5px] font-bold text-venflo-blue-dark">Display &amp; Appearance Preferences</h2>
                <p className="text-[11.5px] text-venflo-text-soft mt-0.5">
                  Customize date &amp; time formatting and accent theme across the Admin portal.
                </p>
              </div>
              <span className="rounded-full border border-venflo-border bg-white px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-venflo-blue">
                Appearance
              </span>
            </div>
            <div className="p-6 space-y-5">
              {/* Date Format cards */}
              <div>
                <p className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-2">
                  Date Format
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="radiogroup" aria-label="Date Format">
                  {DATE_FORMAT_OPTIONS.map((fmt) => {
                    const active = dateFormat === fmt;
                    const sample = formatDate(sampleIso, { ...dtPrefs, dateFormat: fmt });
                    return (
                      <button
                        key={fmt}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setDateFormat(fmt)}
                        className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-venflo-blue bg-venflo-blue-tint/60 text-venflo-blue-dark'
                            : 'border-venflo-border bg-white text-venflo-gray-900 hover:bg-venflo-gray-50'
                        }`}
                      >
                        <p className="text-[12px] font-bold">{sample}</p>
                        <p className="text-[10.5px] font-mono text-venflo-text-soft mt-0.5">{fmt}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Format + Accent Theme */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <p className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-2">
                    Time Format
                  </p>
                  <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Time Format">
                    {[
                      { value: '12h', label: '12-hour', sample: '9:00 AM' },
                      { value: '24h', label: '24-hour', sample: '09:00' },
                    ].map((opt) => {
                      const active = timeFormat === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setTimeFormat(opt.value)}
                          className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-venflo-blue bg-venflo-blue-tint/60 text-venflo-blue-dark'
                              : 'border-venflo-border bg-white text-venflo-gray-900 hover:bg-venflo-gray-50'
                          }`}
                        >
                          <p className="text-[12px] font-bold">{opt.label}</p>
                          <p className="text-[10.5px] text-venflo-text-soft mt-0.5">{opt.sample}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-2">
                    Accent Theme
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Accent Theme">
                    {THEMES.map((t) => {
                      const active = theme === t.value;
                      return (
                        <button
                          key={t.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleThemeSelect(t.value)}
                          className={`flex items-center gap-2 rounded-xl border px-2.5 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-venflo-blue bg-venflo-blue-tint/60 text-venflo-blue-dark'
                              : 'border-venflo-border bg-white text-venflo-gray-900 hover:bg-venflo-gray-50'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full flex-shrink-0 ring-1 ring-black/10"
                            style={{ backgroundColor: t.swatch }}
                            aria-hidden="true"
                          />
                          <span className="text-[12px] font-semibold truncate">{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Live Output Preview Strip */}
              <div className="rounded-xl border border-venflo-border bg-venflo-gray-50/70 p-3.5">
                <p className="font-['IBM_Plex_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700 mb-2">
                  Live Format Preview
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
                  <div className="rounded-lg border border-venflo-border bg-white px-3 py-2">
                    <p className="text-[10.5px] text-venflo-text-soft">Topbar Clock</p>
                    <p className="font-semibold text-venflo-gray-900 mt-0.5">{previewClock}</p>
                  </div>
                  <div className="rounded-lg border border-venflo-border bg-white px-3 py-2">
                    <p className="text-[10.5px] text-venflo-text-soft">Audit Timestamp</p>
                    <p className="font-semibold text-venflo-gray-900 mt-0.5">{previewTimestamp}</p>
                  </div>
                  <div className="rounded-lg border border-venflo-border bg-white px-3 py-2">
                    <p className="text-[10.5px] text-venflo-text-soft">Table Date</p>
                    <p className="font-semibold text-venflo-gray-900 mt-0.5">{previewDate}</p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end border-t border-venflo-border pt-4">
                <button
                  type="submit"
                  disabled={savingPrefs}
                  className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12.5px] font-bold hover:bg-venflo-blue-light transition-colors disabled:opacity-50"
                >
                  {savingPrefs ? 'Saving…' : 'Save Preferences'}
                </button>
              </div>
            </div>
          </form>

          {/* 3. Admin Sign-In Security */}
          <AdminTwoFactor />
        </div>
      </div>
    </div>
  );
}
