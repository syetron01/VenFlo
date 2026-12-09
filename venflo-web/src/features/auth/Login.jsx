import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { loginUser, verify2FA, logout } from '../../store/authSlice';
import { isFirebaseConfigured, firebaseResetPassword } from '../../config/firebase';
import AdminTwoFactor from '../admin/AdminTwoFactor';
import AccountBlockedModal from './AccountBlockedModal';
import {
  AuthShell, RejectStamp, SuccessStamp, TextField, PasswordField, Submit, useFieldIds,
} from './AuthKit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FACTS = [
  { term: 'Governing code', value: 'RA 9514 · RIRR 2019' },
  { term: 'Sheet', value: 'A-01 / ACCESS', sheet: true },
];

const DEMO_ACCOUNTS = [
  {
    label: 'Maria Santos',
    tag: 'Premium',
    email: 'planner@venflo.com',
    password: 'password123',
  },
  {
    label: 'Juan Dela Cruz',
    tag: 'Free',
    email: 'free@venflo.com',
    password: 'password123',
  },
  {
    label: 'System Admin',
    tag: 'Admin · 2FA',
    email: 'admin@venflo.com',
    password: '',
  },
];

export default function Login() {
  const location = useLocation();
  const registeredEmail = location.state?.registeredEmail || '';
  const [email, setEmail] = useState(registeredEmail);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const [registeredNotice, setRegisteredNotice] = useState(Boolean(registeredEmail));
  const [loginBlockedInfo, setLoginBlockedInfo] = useState(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetStatus, setResetStatus] = useState(null);

  useEffect(() => {
    if (registeredEmail) {
      setEmail(registeredEmail);
      setRegisteredNotice(true);
    }
  }, [registeredEmail]);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const busy = useSelector((state) => state.auth.status) === 'loading';
  const { currentUser, is2FARequired } = useSelector((state) => state.auth);
  const id = useFieldIds(['email', 'password']);

  const validate = (values) => {
    const next = {};
    if (!values.email.trim()) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(values.email.trim())) next.email = 'That is not a valid email address.';
    if (!values.password) next.password = 'Enter your password.';
    return next;
  };

  /* Re-validate on every keystroke only after a failed submit, so the form
     never scolds someone who is still typing their first character. */
  const revalidate = (patch) => {
    setServerError('');
    if (!submitted) return;
    setErrors(validate({ email, password, ...patch }));
  };

  const applyDemo = (account) => {
    setServerError('');
    setRegisteredNotice(false);
    setErrors({});
    setEmail(account.email);
    setPassword(account.password);
    if (!account.password) {
      document.getElementById(id.password)?.focus();
    }
  };

  const handlePasswordReset = async () => {
    const target = email.trim();
    if (!target || !EMAIL_RE.test(target)) {
      setResetStatus({ tone: 'err', text: 'Enter your email address above first.' });
      document.getElementById(id.email)?.focus();
      return;
    }
    setResetBusy(true);
    setResetStatus(null);
    try {
      await firebaseResetPassword(target);
      setResetStatus({
        tone: 'ok',
        text: `If an account exists for ${target}, a password reset link has been sent.`,
      });
    } catch (err) {
      setResetStatus({
        tone: 'err',
        text: err?.message || 'Could not send reset email.',
      });
    } finally {
      setResetBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError('');
    setRegisteredNotice(false);

    const found = validate({ email, password });
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(id[Object.keys(found)[0]])?.focus();
      return;
    }

    try {
      const result = await dispatch(loginUser({ email: email.trim(), password, remember })).unwrap();
      if (result.requires2fa) return;
      navigate(result.user.User_Type === 'admin' ? '/admin' : '/planner', { replace: true });
    } catch (err) {
      if (err && typeof err === 'object' && err.blockedInfo) {
        setLoginBlockedInfo(err.blockedInfo);
        return;
      }
      const message = typeof err === 'string'
        ? err
        : err?.message || 'We could not sign you in. Try again.';
      setServerError(message);
      if (/not a valid email/i.test(message)) {
        setErrors({ email: message });
        document.getElementById(id.email)?.focus();
      } else if (/incorrect email or password|wrong password|invalid credentials|too many sign-in/i.test(message)) {
        setErrors({ password: 'Check your password, or use Forgot password below.' });
        document.getElementById(id.password)?.focus();
      }
    }
  };

  const complete2FA = async (code) => {
    try {
      await dispatch(verify2FA({ code })).unwrap();
      navigate('/admin', { replace: true });
    } catch (err) {
      throw typeof err === 'string' ? err : err?.message || 'That code is incorrect or has expired.';
    }
  };

  const cancel2FA = () => { dispatch(logout()); };

  const accountEmail = currentUser?.User_Email || '';
  const maskedEmail = accountEmail.includes('@')
    ? `${accountEmail.slice(0, 2)}${'•'.repeat(Math.max(2, accountEmail.split('@')[0].length - 2))}@${accountEmail.split('@')[1]}`
    : 'the administrator email on file';

  return (
    <AuthShell
      eyebrow="Sign in"
      sheet="Access"
      title={<>Pick up where the <em>review</em> left off.</>}
      deck="Your floor plans, their open violations, and every simulation run are on the sheet exactly as you left them."
      facts={FACTS}
    >
      <form className="au-form" onSubmit={handleSubmit} noValidate>
        <div className="au-head au-rise au-rise-1">
          <h2>Log in</h2>
          <p>
            No account yet? <Link to="/register">Create an account</Link>
          </p>
        </div>

        {registeredNotice && !serverError && (
          <SuccessStamp title="Account created">
            Log in with your email and password to continue.
          </SuccessStamp>
        )}

        {serverError && (
          <RejectStamp title="Sign-in rejected">{serverError}</RejectStamp>
        )}

        <div className="au-block au-rise au-rise-2">
          <TextField
            id={id.email}
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            placeholder="you@company.com"
            value={email}
            error={errors.email}
            onChange={(e) => { setEmail(e.target.value); revalidate({ email: e.target.value }); }}
          />
          <PasswordField
            id={id.password}
            label="Password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            error={errors.password}
            onChange={(e) => { setPassword(e.target.value); revalidate({ password: e.target.value }); }}
          />
        </div>

        <div className="au-controls">
          <label className="au-check">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Keep me signed in on this device
          </label>
          <button
            type="button"
            className="au-link"
            onClick={() => { setResetOpen((v) => !v); setResetStatus(null); }}
            aria-expanded={resetOpen}
          >
            Forgot password?
          </button>
        </div>

        {resetOpen && (
          <div className="au-reset">
            {isFirebaseConfigured ? (
              <>
                <p>Send a Firebase password reset link to the email address entered above.</p>
                <div className="au-reset-actions">
                  <button
                    type="button"
                    className="au-reset-btn"
                    onClick={handlePasswordReset}
                    disabled={resetBusy}
                  >
                    {resetBusy ? 'Sending…' : 'Send reset email'}
                  </button>
                </div>
                {resetStatus && (
                  <p className={`au-note ${resetStatus.tone === 'ok' ? 'au-note--ok' : ''}`}>
                    {resetStatus.text}
                  </p>
                )}
              </>
            ) : (
              <p>
                Self-service password reset activates when Firebase Web configuration
                is set. For local dev accounts, contact your VenFlo administrator.
              </p>
            )}
          </div>
        )}

        <Submit busy={busy} busyLabel="Logging in…">Log in</Submit>

        <div className="au-demo" aria-label="Demo accounts">
          <span className="au-demo-label">Demo accounts</span>
          <div className="au-demo-list">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                className="au-demo-chip"
                onClick={() => applyDemo(acct)}
              >
                <span>{acct.label}</span>
                <span className="au-demo-tag">{acct.tag}</span>
              </button>
            ))}
          </div>
        </div>
      </form>

      {is2FARequired && currentUser && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4 backdrop-blur-sm"
          style={{ background: 'rgba(14,23,64,0.55)' }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Two-Factor Verification"
            className="w-full max-w-[440px] overflow-hidden rounded-[22px] bg-white shadow-[0_30px_80px_-24px_rgba(2,6,18,0.55)]"
          >
            <AdminTwoFactor
              challenge
              signIn
              destination={maskedEmail}
              onVerified={complete2FA}
              onCancel={cancel2FA}
              showSignOut={false}
            />
          </div>
        </div>
      )}
      <AccountBlockedModal
        blockedInfo={loginBlockedInfo}
        mode="login"
        onConfirm={() => setLoginBlockedInfo(null)}
      />
    </AuthShell>
  );
}
