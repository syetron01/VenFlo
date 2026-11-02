import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { IconShield, IconLock, IconCheck, IconArrowRight } from '../../components/icons/Icons';
import './adminTwoFactor.css';

// Local Admin Profile extension: navy tokens, existing fonts and 12px surfaces.
// Operate mode; variance 3 / motion 2 / density 4. Never persist or dispatch auth.
import { ADMIN_DEMO_CODE } from '../../utils/adminDemo2FA';
export const PREVIEW_CODE = ADMIN_DEMO_CODE;
const SAMPLE_KEY = 'VENFLO-DEMO-NOT-ENROLLABLE';
const steps = ['Choose a method', 'Connect your device', 'Check a code'];

export default function AdminTwoFactor({ challenge = false, signIn = false, onVerified, onCancel }) {
  const [view, setView] = useState(challenge ? 'verify' : 'overview');
  const [method, setMethod] = useState('app');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [qr, setQr] = useState('');
  const [qrError, setQrError] = useState(false);
  const headingRef = useRef(null);
  const id = useId();
  const codeId = `${id}-code`, phoneId = `${id}-phone`, errorId = `${id}-error`;
  const step = view === 'method' ? 0 : view === 'device' ? 1 : 2;
  useEffect(() => {
    let active = true;
    QRCode.toDataURL('VenFlo UI preview only. Not an authentication enrollment code.',
      { width: 180, margin: 2, color: { dark: '#1A2B6D', light: '#FFFFFF' } })
      .then((url) => { if (active) setQr(url); }).catch(() => { if (active) setQrError(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (view !== 'overview') headingRef.current?.focus(); }, [view]);
  function move(next) { setError(''); setCode(''); setExpired(false); setCopyStatus(''); setView(next); }
  function reset() { setPhone(''); setMethod('app'); move(challenge ? 'verify' : 'overview'); }
  function nextFromDevice(event) {
    event.preventDefault();
    if (method === 'sms' && !/^\+[1-9]\d{7,14}$/.test(phone.replace(/[\s()-]/g, ''))) {
      setError('Enter a phone number with its country code, such as +63 917 555 0123.'); return;
    }
    move('verify');
  }
  function verify(event) {
    event.preventDefault();
    if (expired) { setError('This sample code has expired. Reset the preview code to try again.'); return; }
    if (!/^\d{6}$/.test(code)) { setError('Enter all six digits of the preview code.'); return; }
    if (code !== PREVIEW_CODE) { setError(`That code does not match. Use the preview code ${PREVIEW_CODE}.`); return; }
    if (signIn) { onVerified?.(code); return; }
    move('complete');
  }
  async function copyKey() {
    try { await navigator.clipboard.writeText(SAMPLE_KEY); setCopyStatus('Sample key copied.'); }
    catch { setCopyStatus('Copy is unavailable. Select the sample key and copy it manually.'); }
  }
  return <section id="two-factor" className="admin-two-factor" aria-labelledby={`${id}-title`}>
    <header className="atf-header"><div className="atf-title-row"><IconShield size={22} /><h2 id={`${id}-title`}>Two-factor authentication</h2></div><span className="atf-badge">{signIn ? 'Demo sign-in' : 'UI preview'}</span></header>
    <div className="atf-preview-note"><IconLock size={16} /><p>{signIn ? 'Firebase verification is not connected. This demo check controls navigation only and does not provide real two-factor account protection.' : 'Firebase verification is not connected. This preview does not enable two-factor authentication or protect sign-ins.'}</p></div>
    {view === 'overview' ? <div className="atf-overview">
      <div><p className="atf-state">Not connected</p><h3>Add a second check at sign-in</h3><p>Explore how an administrator will connect an authenticator app or a phone number.</p>
        <div className="atf-actions"><button className="atf-primary" onClick={() => move('method')}>Preview setup <IconArrowRight size={15} /></button><Link className="atf-link" to="/2fa">Preview sign-in challenge</Link></div></div>
      <aside className="atf-overview-aside"><p className="atf-aside-title">Your account, one extra check</p><p>The intended flow asks for a one-time code after your password. Setup and verification shown here use sample data.</p></aside>
    </div> : view === 'complete' ? <div className="atf-complete" role="status">
      <IconCheck size={28} /><h3 ref={headingRef} tabIndex={-1}>Preview complete</h3><p>You have reached the end of the {challenge ? 'sign-in' : 'setup'} preview.</p>
      <p className="atf-complete-note">Two-factor authentication is still not connected. Your account and sign-in status have not changed.</p>
      <div className="atf-actions"><button className="atf-primary" onClick={reset}>{challenge ? 'Try another code' : 'Back to security'}</button>{challenge && <Link className="atf-link" to="/admin/profile#two-factor">Return to Admin Profile</Link>}</div>
    </div> : <div className={`atf-workspace ${challenge ? 'atf-challenge' : ''}`}>
      {!challenge && <nav aria-label="Two-factor setup progress"><ol className="atf-steps">{steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={step === index ? 'is-current' : step > index ? 'is-done' : ''}>
        <span className="atf-step-marker" aria-hidden="true">{step > index ? <IconCheck size={13} /> : index + 1}</span><span>{label}</span></li>)}</ol><p className="atf-step-caption">Preview only. Nothing is saved to your account.</p></nav>}
      <div className="atf-content">
        {view === 'method' && <><h3 ref={headingRef} tabIndex={-1}>How would you like to verify?</h3><p>Choose the method you want to preview.</p>
          <fieldset className="atf-methods"><legend className="sr-only">Verification method</legend>
            <label className={method === 'app' ? 'is-selected' : ''}><input type="radio" name={`${id}-method`} value="app" checked={method === 'app'} onChange={() => setMethod('app')} /><span><strong>Authenticator app</strong><span>Use a time-based code from an app on your device.</span></span></label>
            <label className={method === 'sms' ? 'is-selected' : ''}><input type="radio" name={`${id}-method`} value="sms" checked={method === 'sms'} onChange={() => setMethod('sms')} /><span><strong>Text message</strong><span>Use a code sent to a phone number. No message is sent in this preview.</span></span></label>
          </fieldset><div className="atf-actions"><button className="atf-primary" onClick={() => move('device')}>Continue <IconArrowRight size={15} /></button><button className="atf-secondary" onClick={reset}>Cancel setup</button></div></>}
        {view === 'device' && <form onSubmit={nextFromDevice} noValidate>
          <h3 ref={headingRef} tabIndex={-1}>{method === 'app' ? 'Connect an authenticator app' : 'Add a phone number'}</h3>
          {method === 'app' ? <><p>In the connected flow, you will scan a QR code or enter a setup key in your authenticator app.</p>
            <div className="atf-enrollment"><div className="atf-qr">{qr ? <img src={qr} alt="Sample QR code. Not valid for authenticator enrollment." width="180" height="180" /> : <div className="atf-qr-placeholder">{qrError ? 'Sample QR unavailable' : 'Preparing sample QR…'}</div>}<span>Sample QR. Not enrollable.</span></div>
              <div className="atf-key"><p className="atf-aside-title">Sample setup key</p><code>{SAMPLE_KEY}</code><button type="button" className="atf-link" onClick={copyKey}>Copy sample key</button><p role="status">{copyStatus || 'This sample key cannot generate authentication codes.'}</p></div></div></>
            : <><p>Enter a number to preview the next screen. This number stays in this preview and is not submitted.</p><label className="atf-label" htmlFor={phoneId}>Phone number with country code</label><input id={phoneId} className="atf-input" type="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setError(''); }} placeholder="+63 917 555 0123" aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} /></>}
          {error && <p role="alert" id={errorId} className="atf-error">{error}</p>}
          <div className="atf-actions"><button className="atf-primary" type="submit">{method === 'app' ? 'Continue to code' : 'Preview text-message code'}</button><button type="button" className="atf-secondary" onClick={() => move('method')}>Back</button><button type="button" className="atf-link" onClick={reset}>Cancel setup</button></div>
        </form>}
        {view === 'verify' && <form onSubmit={verify} noValidate>
          <h3 ref={headingRef} tabIndex={-1}>{challenge ? 'Verify your sign-in' : 'Check your verification code'}</h3>
          <p>{signIn ? 'Complete this demo verification check to continue to the admin workspace.' : challenge ? 'Preview the extra check an administrator will see after entering their password.' : method === 'app' ? 'The connected flow will ask for the current six-digit code from your authenticator app.' : `The connected flow will send a code to a number ending in ${phone.replace(/\D/g, '').slice(-4)}.`}</p>
          <div className="atf-demo-code"><span>Use this preview code</span><code>{PREVIEW_CODE}</code></div>
          <label htmlFor={codeId} className="atf-label">Six-digit verification code</label>
          <input id={codeId} className="atf-input atf-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError(''); }} aria-invalid={Boolean(error)} aria-describedby={`${id}-code-help${error ? ` ${errorId}` : ''}`} placeholder="000000" />
          <p id={`${id}-code-help`} className="atf-field-help">Sample code only. No code was sent to a device.</p>
          {error && <p id={errorId} role="alert" className="atf-error">{error}</p>}
          {expired && !error && <p role="status" className="atf-error">Sample code expired. Reset it to continue.</p>}
          <div className="atf-actions"><button className="atf-primary" type="submit">{signIn ? 'Continue to admin' : 'Check preview code'}</button>{expired ? <button type="button" className="atf-secondary" onClick={() => { setExpired(false); setError(''); setCode(''); }}>Reset preview code</button> : <button type="button" className="atf-link" onClick={() => { setExpired(true); setError(''); }}>Preview an expired code</button>}</div>
          <div className="atf-back-row">{signIn ? <button type="button" className="atf-link" onClick={onCancel}>Sign out</button> : challenge ? <Link className="atf-link" to="/admin/profile#two-factor">Back to Admin Profile</Link> : <><button type="button" className="atf-link" onClick={() => move('device')}>Back to device setup</button><button type="button" className="atf-link" onClick={reset}>Cancel setup</button></>}</div>
        </form>}
      </div>
    </div>}
  </section>;
}
