import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { loginUser } from '../../store/authSlice';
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
      if (result.requires2fa) {
        navigate('/2fa', { replace: true });
        return;
      }
      navigate(result.user.User_Type === 'admin' ? '/admin' : '/planner', { replace: true });
    } catch (err) {
      setServerError(typeof err === 'string' ? err : 'We could not sign you in. Try again.');
    }
  };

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
            No account yet? <Link to="/register">Start a floor plan</Link>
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
    </AuthShell>
  );
}
