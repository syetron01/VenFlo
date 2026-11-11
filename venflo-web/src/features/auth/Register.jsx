import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { registerUser } from '../../store/authSlice';
import {
  AuthShell, RejectStamp, TextField, PasswordField, StrengthMeter, Submit, useFieldIds,
} from './AuthKit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

const FACTS = [
  { term: 'Governing code', value: 'RA 9514 · RIRR 2019' },
  { term: 'Sheet', value: 'A-02 / ENROLMENT', sheet: true },
];

const LEGAL = {
  terms: {
    title: 'Terms of Service',
    updated: 'Effective July 2026',
    intro: 'These terms govern your use of VenFlo, a spatial optimization and fire-code compliance platform for event floor planning.',
    sections: [
      {
        heading: '1. Your account',
        body: 'You are responsible for the accuracy of the information you provide and for keeping your login credentials secure. You must be at least 18 years old or have authority to act on behalf of your organization.',
      },
      {
        heading: '2. Acceptable use',
        body: 'VenFlo is provided for planning MICE events in enclosed indoor venues. You may not use the platform to submit false compliance records, bypass safety requirements, or interfere with other users.',
      },
      {
        heading: '3. Compliance is decision support',
        body: 'VenFlo checks layouts against RA 9514 and its 2019 RIRR using a rule-based engine. Its results are preliminary and do not replace review by a licensed fire safety practitioner or the Bureau of Fire Protection.',
      },
      {
        heading: '4. Your content',
        body: 'You retain ownership of the venue photos, floor plans, and project data you upload. You grant VenFlo the limited licence needed to store, process, and display that content so the service can operate.',
      },
      {
        heading: '5. Service availability',
        body: 'This is a capstone prototype. Features may change, and the service is provided without warranties of uninterrupted availability or fitness for a particular regulatory submission.',
      },
      {
        heading: '6. Changes',
        body: 'We may update these terms as the platform evolves. Continued use after an update means you accept the revised terms.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: 'Effective July 2026',
    intro: 'This policy explains what VenFlo collects, why it collects it, and the choices you have over your information.',
    sections: [
      {
        heading: '1. Information we collect',
        body: 'Account details such as your name, email address, and organization; project data including floor plans, venue photos, and asset placements; and technical logs such as sign-in activity and device information.',
      },
      {
        heading: '2. How we use it',
        body: 'To operate your account, generate and validate layouts, run crowd simulations, send compliance notifications, and maintain the security and audit trail of the platform.',
      },
      {
        heading: '3. Photos and venue data',
        body: 'Venue photos are processed to reconstruct a scaled floor plan. They are stored only for the projects you create and are not sold or used for advertising.',
      },
      {
        heading: '4. Sharing',
        body: 'We do not sell personal information. Data may be shared with service providers that host storage and authentication, or where required by law or a valid regulatory request.',
      },
      {
        heading: '5. Retention and security',
        body: 'Project data is retained while your account is active, unless you delete it. We use access controls and encryption in transit to protect your information, but no system can be completely secure.',
      },
      {
        heading: '6. Your choices',
        body: 'You can update your profile, change your password, revoke active sessions, and delete projects from your account settings. For other requests, contact your VenFlo administrator.',
      },
    ],
  },
};

function LegalModal({ doc, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const data = LEGAL[doc];
  if (!data) return null;

  return (
    <div
      className="au-modal"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="au-modal-card" role="dialog" aria-modal="true" aria-labelledby="au-legal-title">
        <div className="au-modal-head">
          <div>
            <p className="au-modal-eyebrow">VenFlo · Legal</p>
            <h2 id="au-legal-title">{data.title}</h2>
            <p className="au-modal-updated">{data.updated}</p>
          </div>
          <button type="button" className="au-modal-close" onClick={onClose} aria-label={`Close ${data.title}`}>
            &times;
          </button>
        </div>
        <div className="au-modal-body">
          <p className="au-modal-intro">{data.intro}</p>
          {data.sections.map((section) => (
            <section key={section.heading}>
              <h3>{section.heading}</h3>
              <p>{section.body}</p>
            </section>
          ))}
        </div>
        <div className="au-modal-foot">
          <button type="button" className="au-modal-dismiss" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default function Register() {
  const [values, setValues] = useState({
    firstName: '', lastName: '', email: '', password: '', confirm: '',
  });
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const [legalDoc, setLegalDoc] = useState(null);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const busy = useSelector((state) => state.auth.status) === 'loading';
  const id = useFieldIds(['firstName', 'lastName', 'email', 'password', 'confirm', 'terms']);

  const validate = (v, consent) => {
    const next = {};
    if (!v.firstName.trim()) next.firstName = 'Required.';
    if (!v.lastName.trim()) next.lastName = 'Required.';
    if (!v.email.trim()) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(v.email.trim())) next.email = 'That is not a valid email address.';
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
    const next = { ...values, [key]: e.target.value };
    setValues(next);
    setServerError('');
    if (submitted) setErrors(validate(next, agreed));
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
      await dispatch(registerUser({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim(),
        password: values.password,
      })).unwrap();
      navigate('/planner');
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
            id={id.email}
            label="Work email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={values.email}
            error={errors.email}
            onChange={set('email')}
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
                Terms of Service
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
