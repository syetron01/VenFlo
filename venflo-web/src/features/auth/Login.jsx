import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { loginUser, verify2FA, logout } from '../../store/authSlice';
import AdminTwoFactor from '../admin/AdminTwoFactor';
import {
  AuthShell, RejectStamp, TextField, PasswordField, Submit, useFieldIds,
} from './AuthKit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FACTS = [
  { term: 'Governing code', value: 'RA 9514 · RIRR 2019' },
  { term: 'Sheet', value: 'A-01 / ACCESS', sheet: true },
];

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);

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
    if (!submitted) return;
    setErrors(validate({ email, password, ...patch }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError('');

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
      setServerError(typeof err === 'string' ? err : 'We could not sign you in. Try again.');
    }
  };

  const complete2FA = async (code) => {
    try {
      await dispatch(verify2FA({ code })).unwrap();
      navigate('/admin', { replace: true });
    } catch (err) {
      throw typeof err === 'string' ? err : 'That code is incorrect or has expired.';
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
            onClick={() => setResetOpen((v) => !v)}
            aria-expanded={resetOpen}
          >
            Forgot password?
          </button>
        </div>

        {resetOpen && (
          <p className="au-reset">
            Self-service reset is not available in this build. Contact your VenFlo
            administrator to regain access.
          </p>
        )}

        <Submit busy={busy} busyLabel="Logging in…">Log in</Submit>
      </form>

      {is2FARequired && currentUser && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/45 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-[24px] bg-white shadow-[0_30px_80px_-24px_rgba(2,6,18,0.55)]">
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
    </AuthShell>
  );
}
