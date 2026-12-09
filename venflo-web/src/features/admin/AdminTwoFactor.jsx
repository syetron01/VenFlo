import { useEffect, useId, useState } from 'react';
import QRCode from 'qrcode';
import { IconShield, IconCheck } from '../../components/icons/Icons';
import { authApi } from '../../api/endpoints';
import { firebaseChangePassword, isFirebaseConfigured } from '../../config/firebase';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { toast } from '../../utils/toast';
import './adminTwoFactor.css';

/**
 * Admin sign-in security & RFC 6238 Authenticator App (TOTP) 2FA.
 *
 * - `signIn={true}`: second-step challenge screen shown after Firebase Auth password verification.
 * - `signIn={false}`: signed-in System Admin security panel on /admin/profile with QR enrollment,
 *   authenticator reset, and Change Admin Password.
 */
export default function AdminTwoFactor({
  challenge = false,
  signIn = false,
  showPasswordForm = true,
  destination = 'the administrator account',
  onVerified,
  onCancel,
  showSignOut = true,
}) {
  const dtPrefs = useDateTimePrefs();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // TOTP enrollment state (signed-in Admin Profile view)
  const [totpStatus, setTotpStatus] = useState({ loading: !signIn, enabled: false, mode: 'fallback', enrolled_at: null });
  const [setupData, setSetupData] = useState(null); // { secret, otpauth_uri, qrDataUrl }
  const [setupCode, setSetupCode] = useState('');
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [showResetForm, setShowResetForm] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const id = useId();
  const codeId = `${id}-code`;
  const errorId = `${id}-error`;

  useEffect(() => {
    if (signIn) return undefined;
    let active = true;
    authApi.twoFactorStatus()
      .then((res) => {
        if (active && res) {
          setTotpStatus({
            loading: false,
            enabled: Boolean(res.enabled),
            mode: res.mode || 'fallback',
            enrolled_at: res.enrolled_at || null,
          });
        }
      })
      .catch(() => {
        if (active) setTotpStatus((prev) => ({ ...prev, loading: false }));
      });
    return () => { active = false; };
  }, [signIn]);

  async function handleStartSetup() {
    if (setupBusy) return;
    setSetupBusy(true);
    setSetupError('');
    try {
      const data = await authApi.setup2FA();
      const qrDataUrl = await QRCode.toDataURL(data.otpauth_uri, { width: 180, margin: 1 });
      setSetupData({ ...data, qrDataUrl });
      setSetupCode('');
    } catch (err) {
      setSetupError(typeof err === 'string' ? err : err?.message || 'Could not start authenticator setup.');
    } finally {
      setSetupBusy(false);
    }
  }

  async function handleConfirmSetup(event) {
    event.preventDefault();
    if (setupBusy) return;
    const trimmed = setupCode.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      setSetupError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    setSetupBusy(true);
    setSetupError('');
    try {
      const res = await authApi.confirm2FA(trimmed);
      setTotpStatus({
        loading: false,
        enabled: true,
        mode: res.mode || 'totp',
        enrolled_at: res.enrolled_at || new Date().toISOString(),
      });
      setSetupData(null);
      setSetupCode('');
      toast.success('Authenticator 2FA is now active on System Admin.');
    } catch (err) {
      setSetupError(typeof err === 'string' ? err : err?.message || 'Invalid 6-digit code.');
    } finally {
      setSetupBusy(false);
    }
  }

  async function handleConfirmReset(event) {
    event.preventDefault();
    if (resetBusy) return;
    const trimmed = resetCode.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      setResetError('Enter your current 6-digit authenticator code to reset.');
      return;
    }
    setResetBusy(true);
    setResetError('');
    try {
      await authApi.disable2FA(trimmed);
      setTotpStatus({ loading: false, enabled: false, mode: 'fallback', enrolled_at: null });
      setShowResetForm(false);
      setResetCode('');
      toast.success('Authenticator 2FA reset. You can now enroll a new device.');
    } catch (err) {
      setResetError(typeof err === 'string' ? err : err?.message || 'Invalid 6-digit code.');
    } finally {
      setResetBusy(false);
    }
  }

  async function handleCopySecret() {
    if (!setupData?.secret) return;
    try {
      await navigator.clipboard?.writeText(setupData.secret);
      toast.success('Setup key copied.');
    } catch {
      toast.error('Could not copy setup key.');
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    if (savingPw) return;
    setPwError('');

    if (!currentPassword) {
      setPwError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setPwError('New password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwError('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }

    setSavingPw(true);
    try {
      if (isFirebaseConfigured) {
        await firebaseChangePassword(currentPassword, newPassword);
        await authApi.changeAdminPassword({ firebase_updated: true }).catch(() => {});
      } else {
        await authApi.changeAdminPassword({
          current_password: currentPassword,
          new_password: newPassword,
          firebase_updated: false,
        });
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Admin password updated successfully.');
    } catch (err) {
      setPwError(typeof err === 'string' ? err : err?.message || 'Could not update password.');
    } finally {
      setSavingPw(false);
    }
  }

  async function verify(event) {
    event.preventDefault();
    if (!/^\d{3,6}$/.test(code.trim())) {
      setError('Enter the verification code.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onVerified?.(code.trim());
    } catch (err) {
      setError(typeof err === 'string' ? err : 'That code is incorrect or has expired.');
    } finally {
      setBusy(false);
    }
  }

  if (!signIn) {
    return (
      <section id="two-factor" className="admin-two-factor" aria-labelledby={`${id}-title`}>
        <header className="atf-header">
          <div className="atf-title-row">
            <IconShield size={22} />
            <div>
              <h2 id={`${id}-title`}>Admin sign-in security</h2>
              <p className="text-[11.5px] text-venflo-text-soft mt-0.5 mb-0">
                Firebase Authentication paired with Authenticator App (TOTP) two-factor verification
              </p>
            </div>
          </div>
          <span className="atf-badge">
            {totpStatus.enabled ? '2FA Active' : 'Setup Available'}
          </span>
        </header>

        {/* Section 1: Authenticator App (TOTP) 2FA */}
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[14px] font-bold text-venflo-blue-dark">Authenticator App (TOTP 2FA)</p>
              <p className="text-[11.5px] text-venflo-text-soft mt-0.5">
                {totpStatus.enabled
                  ? `Protected with Google Authenticator / Authy${totpStatus.enrolled_at ? ` · Enrolled ${formatDateTime(totpStatus.enrolled_at, dtPrefs)}` : ''}.`
                  : 'Link Google Authenticator, Authy, or Microsoft Authenticator to require a rotating 6-digit code at every admin sign-in.'}
              </p>
            </div>

            {!totpStatus.loading && !totpStatus.enabled && !setupData && (
              <button
                type="button"
                disabled={setupBusy}
                onClick={handleStartSetup}
                className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light transition-colors disabled:opacity-50"
              >
                {setupBusy ? 'Generating QR…' : 'Set Up Authenticator App'}
              </button>
            )}

            {!totpStatus.loading && totpStatus.enabled && !showResetForm && (
              <button
                type="button"
                onClick={() => { setShowResetForm(true); setResetError(''); setResetCode(''); }}
                className="px-3.5 py-1.5 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Reset Authenticator
              </button>
            )}
          </div>

          {setupError && !setupData && (
            <p role="alert" className="text-[12px] font-semibold text-venflo-red">{setupError}</p>
          )}

          {/* QR Enrollment flow */}
          {setupData && (
            <form onSubmit={handleConfirmSetup} className="rounded-xl border border-venflo-border bg-venflo-gray-50/70 p-4 space-y-4">
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                <img
                  src={setupData.qrDataUrl}
                  alt="Authenticator 2FA QR code"
                  className="h-[160px] w-[160px] rounded-lg border border-venflo-border bg-white p-2 flex-shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-2.5">
                  <p className="text-[12.5px] font-semibold text-venflo-gray-900">
                    1. Scan this QR code in Google Authenticator, Authy, or Microsoft Authenticator.
                  </p>
                  <p className="text-[11.5px] text-venflo-text-soft">
                    Or enter this setup key manually:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="rounded-md border border-venflo-border bg-white px-2.5 py-1 font-mono text-[12px] font-semibold tracking-wider text-venflo-blue-dark break-all">
                      {setupData.secret}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      className="rounded-md border border-venflo-border bg-white px-2.5 py-1 text-[11px] font-semibold text-venflo-blue hover:bg-venflo-blue-tint"
                    >
                      Copy Key
                    </button>
                  </div>
                  <div className="pt-1">
                    <label htmlFor={`${id}-totp-confirm`} className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-1">
                      2. Enter 6-digit code to confirm
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id={`${id}-totp-confirm`}
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={setupCode}
                        onChange={(e) => { setSetupCode(e.target.value.replace(/\D/g, '')); setSetupError(''); }}
                        placeholder="000000"
                        className="w-36 rounded-lg border border-venflo-border bg-white px-3 py-2 font-mono text-[14px] tracking-[0.25em] text-center outline-none focus:border-venflo-blue"
                      />
                      <button
                        type="submit"
                        disabled={setupBusy}
                        className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light disabled:opacity-50"
                      >
                        {setupBusy ? 'Verifying…' : 'Verify & Enable 2FA'}
                      </button>
                      <button
                        type="button"
                        disabled={setupBusy}
                        onClick={() => { setSetupData(null); setSetupCode(''); setSetupError(''); }}
                        className="px-3 py-2 border border-venflo-border bg-white rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  {setupError && (
                    <p role="alert" className="text-[12px] font-semibold text-venflo-red">{setupError}</p>
                  )}
                </div>
              </div>
            </form>
          )}

          {/* Reset Authenticator confirmation */}
          {showResetForm && (
            <form onSubmit={handleConfirmReset} className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
              <p className="text-[12px] font-semibold text-amber-950">
                Enter the current 6-digit code from your authenticator app to reset 2FA before linking a new device.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label="Current authenticator code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => { setResetCode(e.target.value.replace(/\D/g, '')); setResetError(''); }}
                  placeholder="000000"
                  className="w-36 rounded-lg border border-venflo-border bg-white px-3 py-2 font-mono text-[14px] tracking-[0.25em] text-center outline-none focus:border-venflo-blue"
                />
                <button
                  type="submit"
                  disabled={resetBusy}
                  className="px-4 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-venflo-red/90 disabled:opacity-50"
                >
                  {resetBusy ? 'Resetting…' : 'Confirm Reset'}
                </button>
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => { setShowResetForm(false); setResetCode(''); setResetError(''); }}
                  className="px-3 py-2 border border-venflo-border bg-white rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
                >
                  Cancel
                </button>
              </div>
              {resetError && (
                <p role="alert" className="text-[12px] font-semibold text-venflo-red">{resetError}</p>
              )}
            </form>
          )}
        </div>

        {/* Section 2: Change Admin Password */}
        {showPasswordForm && (
        <form onSubmit={handleChangePassword} noValidate className="border-t border-venflo-border p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[14px] font-bold text-venflo-blue-dark">Change Admin Password</p>
              <p className="text-[11.5px] text-venflo-text-soft mt-0.5">
                Use at least 8 characters with a mix of letters and numbers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="text-[11.5px] font-semibold text-venflo-blue hover:underline"
            >
              {showPasswords ? 'Hide passwords' : 'Show passwords'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor={`${id}-cur-pw`} className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-1.5">
                Current Password
              </label>
              <input
                id={`${id}-cur-pw`}
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => { setCurrentPassword(e.target.value); setPwError(''); }}
                placeholder="Enter current password"
                className="w-full px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20 text-venflo-gray-900"
              />
            </div>
            <div>
              <label htmlFor={`${id}-new-pw`} className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-1.5">
                New Password
              </label>
              <input
                id={`${id}-new-pw`}
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); setPwError(''); }}
                placeholder="At least 8 chars"
                className="w-full px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20 text-venflo-gray-900"
              />
            </div>
            <div>
              <label htmlFor={`${id}-cfm-pw`} className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft mb-1.5">
                Confirm New Password
              </label>
              <input
                id={`${id}-cfm-pw`}
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setPwError(''); }}
                placeholder="Re-enter new password"
                className="w-full px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20 text-venflo-gray-900"
              />
            </div>
          </div>

          {pwError && (
            <p role="alert" className="text-[12px] font-semibold text-venflo-red">
              {pwError}
            </p>
          )}

          <div className="flex justify-end border-t border-venflo-border pt-4">
            <button
              type="submit"
              disabled={savingPw}
              className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12.5px] font-bold hover:bg-venflo-blue-light transition-colors disabled:opacity-50"
            >
              {savingPw ? 'Updating…' : 'Update Password'}
            </button>
          </div>
        </form>
        )}
      </section>
    );
  }

  return (
    <section id="two-factor" className="bg-white text-venflo-text" aria-labelledby={`${id}-title`}>
      <header className="flex items-center justify-between gap-3 border-b border-venflo-border bg-venflo-blue-tint/70 px-6 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-white text-venflo-blue shadow-sm border border-venflo-border/60">
            <IconShield size={20} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id={`${id}-title`}
                className="text-[16px] font-bold text-venflo-blue-dark leading-tight"
                style={{ fontFamily: "'Space Grotesk', sans-serif" }}
              >
                Verify your identity
              </h2>
              <span className="rounded-full bg-white border border-venflo-border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-venflo-blue">
                Authenticator 2FA
              </span>
            </div>
            <p className="text-[11.5px] text-venflo-text-soft mt-0.5 truncate">
              For {destination}
            </p>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            aria-label="Cancel verification"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg p-1.5 text-venflo-text-soft hover:bg-white hover:text-venflo-gray-900 transition-colors disabled:opacity-50"
          >
            ✕
          </button>
        )}
      </header>

      <form onSubmit={verify} noValidate className="p-6 space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-venflo-border bg-venflo-blue-tint/45 px-3.5 py-3 text-[12px] leading-relaxed text-venflo-gray-700" role="status">
          <IconCheck size={16} className="mt-0.5 flex-shrink-0 text-venflo-blue" />
          <p className="m-0">
            Open your authenticator app (Google Authenticator, Authy, or Microsoft Authenticator) and enter the current 6-digit code.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor={codeId} className="text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
              Verification code
            </label>
            <span className="text-[11px] text-venflo-text-soft">Refreshes every 30s</span>
          </div>
          <input
            id={codeId}
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => { setCode(event.target.value.replace(/\D/g, '')); setError(''); }}
            aria-invalid={Boolean(error)}
            aria-describedby={`${id}-help${error ? ` ${errorId}` : ''}`}
            placeholder="000000"
            className={`w-full rounded-xl border px-4 py-3 text-center font-mono text-[24px] font-bold tracking-[0.4em] outline-none transition-colors ${
              error
                ? 'border-venflo-red bg-venflo-red-tint/50 text-venflo-red focus:border-venflo-red'
                : 'border-venflo-border bg-white text-venflo-blue-dark focus:border-venflo-blue focus:ring-4 focus:ring-venflo-blue/15'
            }`}
          />
          <p id={`${id}-help`} className="mt-1.5 text-[11px] text-venflo-text-soft">
            {challenge ? 'Enter the 6-digit verification code to finish signing in.' : 'Check your authenticator app for the current code.'}
          </p>
        </div>

        {error && (
          <div
            id={errorId}
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-venflo-red/30 bg-venflo-red-tint px-3.5 py-2.5 text-[12px] font-semibold text-venflo-red"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className="mt-0.5 flex-shrink-0" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
              <path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-venflo-border">
          {(showSignOut || onCancel) && (
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="rounded-lg border border-venflo-border px-4 py-2.5 text-[12.5px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors disabled:opacity-50"
            >
              {showSignOut ? 'Sign out' : 'Back to login'}
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            className="flex-1 sm:flex-initial rounded-lg bg-venflo-blue px-6 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light transition-colors disabled:opacity-50"
          >
            {busy ? 'Verifying…' : 'Verify and continue'}
          </button>
        </div>
      </form>
    </section>
  );
}
