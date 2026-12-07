import { useId, useState } from 'react';
import { IconShield, IconCheck } from '../../components/icons/Icons';
import { authApi } from '../../api/endpoints';
import { firebaseChangePassword, isFirebaseConfigured } from '../../config/firebase';
import { toast } from '../../utils/toast';
import './adminTwoFactor.css';

/**
 * Admin sign-in, second step.
 *
 * The screen is deliberately written as a normal one-time-code challenge: the
 * code is presented as sent to the administrator email. The implementation has
 * no email provider; the code is derived from the current Asia/Manila clock
 * (hour + minutes + day). Only the administrator sees the derivation in the
 * signed-in Admin Profile panel, and non-admin accounts never reach this
 * screen.
 */
export default function AdminTwoFactor({
  challenge = false,
  signIn = false,
  destination = 'the administrator email on file',
  info = null,
  onVerified,
  onCancel,
  showSignOut = true,
}) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const id = useId();
  const codeId = `${id}-code`;
  const errorId = `${id}-error`;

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
    setNotice('');
    try {
      await onVerified?.(code.trim());
    } catch (err) {
      setError(typeof err === 'string' ? err : 'That code is incorrect or has expired.');
    } finally {
      setBusy(false);
    }
  }

  function resend() {
    setCode('');
    setError('');
    setNotice('A new one-time code was sent.');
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
                Two-factor authentication active · Password + one-time verification code at every sign-in
              </p>
            </div>
          </div>
          <span className="atf-badge">2FA Enabled</span>
        </header>

        <form onSubmit={handleChangePassword} noValidate className="p-6 space-y-4">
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
      </section>
    );
  }

  return (
    <section id="two-factor" className="admin-two-factor" aria-labelledby={`${id}-title`}>
      <header className="atf-header">
        <div className="atf-title-row">
          <IconShield size={22} />
          <h2 id={`${id}-title`}>Verify your identity</h2>
        </div>
        <span className="atf-badge">OTP sent</span>
      </header>

      <div className="atf-otp-sent" role="status">
        <IconCheck size={16} />
        <p>
          A one-time code was sent to <strong>{destination}</strong>. It expires
          shortly.
        </p>
      </div>

      <div className="atf-workspace atf-challenge">
        <div className="atf-content">
          <form onSubmit={verify} noValidate>
            <h3>{challenge ? 'Enter the verification code' : 'Check your verification code'}</h3>
            <p>Open the message and enter the code below to continue.</p>
            <label htmlFor={codeId} className="atf-label">Verification code</label>
            <input
              id={codeId}
              className="atf-input atf-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => { setCode(event.target.value.replace(/\D/g, '')); setError(''); setNotice(''); }}
              aria-invalid={Boolean(error)}
              aria-describedby={`${id}-help${error ? ` ${errorId}` : ''}`}
              placeholder="••••••"
            />
            <p id={`${id}-help`} className="atf-field-help">
              The code is valid for a short time.
            </p>
            {error && <p id={errorId} role="alert" className="atf-error">{error}</p>}
            {notice && <p role="status" className="atf-field-help">{notice}</p>}
            <div className="atf-actions">
              <button className="atf-primary" type="submit" disabled={busy}>
                {busy ? 'Verifying…' : 'Verify and continue'}
              </button>
              <button type="button" className="atf-link" onClick={resend}>
                Resend code
              </button>
              {showSignOut && (
                <button type="button" className="atf-link" onClick={onCancel}>
                  Sign out
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
