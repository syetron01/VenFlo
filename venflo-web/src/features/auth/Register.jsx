import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { registerUser } from '../../store/authSlice';
import LegalModal, { useLegalDocuments } from '../../components/LegalModal';
import {
  AuthShell, RejectStamp, TextField, PasswordField, StrengthMeter, Submit, useFieldIds,
} from './AuthKit';
import { getEmailValidationError, sanitizeEmailInput } from '../../utils/emailValidation';

const MIDDLE_INITIAL_RE = /^[A-Za-z]{1,2}\.?$/;
const SUFFIX_RE = /^[A-Za-z0-9.\- ]{1,10}$/;
const MIN_PASSWORD = 8;

function formatMiddleInitial(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  const letters = cleaned.replace(/\.+$/, '').toUpperCase();
  return letters ? `${letters}.` : '';
}

const FACTS = [
  { term: 'Governing code', value: 'RA 9514 · RIRR 2019' },
  { term: 'Sheet', value: 'A-02 / ENROLMENT', sheet: true },
];

export default function Register() {
  const [values, setValues] = useState({
    firstName: '', middleInitial: '', lastName: '', suffix: '', email: '', password: '', confirm: '',
  });
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [serverError, setServerError] = useState('');
  const [legalDoc, setLegalDoc] = useState(null);
  const { termsVersion } = useLegalDocuments();

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const busy = useSelector((state) => state.auth.status) === 'loading';
  const id = useFieldIds(['firstName', 'lastName', 'middleInitial', 'suffix', 'email', 'password', 'confirm', 'terms']);

  const validate = (v, consent) => {
    const next = {};
    if (!v.firstName.trim()) next.firstName = 'Required.';
    if (!v.lastName.trim()) next.lastName = 'Required.';
    const mi = v.middleInitial.trim();
    if (mi && !MIDDLE_INITIAL_RE.test(mi)) next.middleInitial = 'Use 1–2 letters (e.g. A.).';
    const suf = v.suffix.trim();
    if (suf && !SUFFIX_RE.test(suf)) next.suffix = 'Use letters or numerals (e.g. Jr., III).';
    const emailError = getEmailValidationError(v.email);
    if (emailError) next.email = emailError;
    if (!v.password) next.password = 'Choose a password.';
    else if (v.password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    if (!v.confirm) next.confirm = 'Type the password again.';
    else if (v.confirm !== v.password) next.confirm = 'The two passwords do not match.';
    if (!consent) next.terms = 'Agree to the terms to create an account.';
    return next;
  };

  /* Errors appear only after a failed submit, then track every keystroke —
     so a half-typed email is never marked wrong, and a fixed one clears
     the moment it is fixed. */
  const set = (key) => (e) => {
    const rawValue = e.target.value;
    const value = key === 'email' ? sanitizeEmailInput(rawValue) : rawValue;
    const next = { ...values, [key]: value };
    setValues(next);
    setServerError('');
    if (submitted) {
      setErrors(validate(next, agreed));
    } else if (key === 'email' && emailTouched) {
      setErrors((prev) => ({ ...prev, email: getEmailValidationError(value) || undefined }));
    }
  };

  const handleEmailBlur = () => {
    setEmailTouched(true);
    setErrors((prev) => ({ ...prev, email: getEmailValidationError(values.email) || undefined }));
  };

  const setConsent = (e) => {
    setAgreed(e.target.checked);
    if (submitted) setErrors(validate(values, e.target.checked));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError('');

    const found = validate(values, agreed);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(id[Object.keys(found)[0]])?.focus();
      return;
    }

    try {
      const formattedMi = formatMiddleInitial(values.middleInitial);
      const firstNameWithMi = formattedMi
        ? `${values.firstName.trim()} ${formattedMi}`
        : values.firstName.trim();
      const trimmedSuffix = values.suffix.trim();
      const lastNameWithSuffix = trimmedSuffix
        ? `${values.lastName.trim()} ${trimmedSuffix}`
        : values.lastName.trim();
      await dispatch(registerUser({
        firstName: firstNameWithMi,
        lastName: lastNameWithSuffix,
        email: values.email.trim(),
        password: values.password,
        termsVersion,
      })).unwrap();
      navigate('/login', {
        replace: true,
        state: { registeredEmail: values.email.trim() },
      });
    } catch (err) {
      const message = typeof err === 'string' ? err : err?.message || 'We could not create the account. Try again.';
      setServerError(message);
      if (/already exists|already registered/i.test(message)) {
        setErrors((prev) => ({ ...prev, email: message }));
        document.getElementById(id.email)?.focus();
      }
    }
  };

  const matches = values.confirm && values.confirm === values.password;

  return (
    <AuthShell
      eyebrow="Create account"
      sheet="Enrolment"
      title={<>Draw the room. VenFlo <em>measures</em> it.</>}
      deck="Place tables, booths, and stages on a scaled plan. Every move is re-checked against the seven fire-code rules the engine enforces, and each flag lands on the spot that caused it."
      facts={FACTS}
    >
      <form className="au-form" onSubmit={handleSubmit} noValidate>
        <div className="au-head au-rise au-rise-1">
          <h2>Create your account</h2>
          <p>
            Already registered? <Link to="/login">Log in</Link>
          </p>
        </div>

        {serverError && (
          <RejectStamp title="Registration rejected">{serverError}</RejectStamp>
        )}

        <div className="au-block au-rise au-rise-2">
          <TextField
            id={id.firstName}
            label="First name"
            half
            autoComplete="given-name"
            autoFocus
            value={values.firstName}
            error={errors.firstName}
            onChange={set('firstName')}
          />
          <TextField
            id={id.lastName}
            label="Last name"
            half
            autoComplete="family-name"
            value={values.lastName}
            error={errors.lastName}
            onChange={set('lastName')}
          />
          <TextField
            id={id.middleInitial}
            label="M.I"
            aria-label="Middle initial"
            optional
            half
            autoComplete="additional-name"
            maxLength={3}
            placeholder="e.g. A."
            value={values.middleInitial}
            error={errors.middleInitial}
            onChange={set('middleInitial')}
          />
          <TextField
            id={id.suffix}
            label="Suffix"
            optional
            half
            autoComplete="honorific-suffix"
            maxLength={10}
            placeholder="e.g. Jr., III"
            value={values.suffix}
            error={errors.suffix}
            onChange={set('suffix')}
          />
          <TextField
            id={id.email}
            label="Work email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={values.email}
            error={errors.email}
            onChange={set('email')}
            onBlur={handleEmailBlur}
          />
          <PasswordField
            id={id.password}
            label="Password"
            autoComplete="new-password"
            placeholder={`${MIN_PASSWORD} characters or more`}
            value={values.password}
            error={errors.password}
            onChange={set('password')}
            below={<StrengthMeter password={values.password} />}
          />
          <PasswordField
            id={id.confirm}
            label="Confirm password"
            autoComplete="new-password"
            value={values.confirm}
            error={errors.confirm}
            onChange={set('confirm')}
            below={matches && <span className="au-note au-note--ok">Both entries match.</span>}
          />
        </div>

        <div className="au-consent">
          <div className="au-check">
            {/* The checkbox is a sibling of the text, not its parent — nesting
                the links inside a <label> made clicking "Terms" toggle consent. */}
            <input
              id={id.terms}
              type="checkbox"
              checked={agreed}
              onChange={setConsent}
              aria-invalid={errors.terms ? 'true' : undefined}
              aria-describedby={errors.terms ? `${id.terms}-note` : undefined}
            />
            <label htmlFor={id.terms}>
              I agree to the{' '}
              <a href="#terms" onClick={(e) => { e.preventDefault(); setLegalDoc('terms'); }}>
                Terms &amp; Conditions
              </a>{' '}
              and{' '}
              <a href="#privacy" onClick={(e) => { e.preventDefault(); setLegalDoc('privacy'); }}>
                Privacy Policy
              </a>
              .
            </label>
          </div>
          {errors.terms && (
            <span className="au-note" id={`${id.terms}-note`}>{errors.terms}</span>
          )}
        </div>

        <Submit busy={busy} busyLabel="Creating account…">Create account</Submit>
      </form>

      {legalDoc && <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </AuthShell>
  );
}
