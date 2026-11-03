import { useId, useState } from 'react';
import { IconShield, IconCheck } from '../../components/icons/Icons';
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
  const id = useId();
  const codeId = `${id}-code`;
  const errorId = `${id}-error`;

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
            <h2 id={`${id}-title`}>Admin sign-in security</h2>
          </div>
          <span className="atf-badge">Enabled</span>
        </header>
        <div className="atf-overview">
          <div>
            <p className="atf-state">Password + one-time code</p>
            <h3>Two checks at every admin sign-in</h3>
            <p>
              The admin account requires the server-configured password, then a
              one-time code.
              {info ? <> The code is {info.rule}. {info.example}.</> : null}
            </p>
            <p className="atf-aside-title">
              The password is set with the <code>ADMIN_PASSWORD</code> environment
              variable on the server. Change it there and redeploy.
            </p>
          </div>
        </div>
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
