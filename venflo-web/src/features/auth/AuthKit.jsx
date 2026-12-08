/**
 * Auth kit — the shared pieces of the sign-in / sign-up sheet.
 *
 * The landing page draws VenFlo as an architectural sheet; these components
 * carry that language into the auth flow. A field is a title-block cell: a
 * mono caption, the value written onto the sheet, and — when the value is
 * wrong — a redline note attached to the cell that earned it, in the same
 * color the plan review uses for a violation.
 *
 * See Auth.css for the tokens. Everything is scoped under `.au`.
 */

import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import logoUrl from '../../assets/logo.png';
import './Auth.css';

const LANDING_THEME_KEY = 'venflo-landing-theme';

function readLandingTheme() {
  if (typeof window === 'undefined') return 'dark';
  try {
    return window.localStorage.getItem(LANDING_THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/* ---------- Page frame ---------- */

/**
 * The two-panel sheet. Below 1040px the left panel collapses to a brand bar
 * so the form is the first thing on screen.
 */
export function AuthShell({ sheet, eyebrow, title, deck, facts = [], children }) {
  const [theme] = useState(readLandingTheme);

  return (
    <div className={`au${theme === 'light' ? ' au-light' : ''}`} data-theme={theme}>
      <header className="au-top">
        <Link to="/" className="au-brand" aria-label="VenFlo — back to home">
          <span className="au-brand-mark" aria-hidden="true">
            <img src={logoUrl} alt="" className="brand-logo-img" />
          </span>
          <span className="au-wordmark">VenFlo</span>
        </Link>
        <span className="au-tag au-top-tag">{eyebrow}</span>
      </header>

      <main className="au-main">
        <div className="au-layout">
          <section className="au-sheet au-rise au-rise-1">
            <div className="au-sheet-body">
              <span className="au-eyebrow au-tag">{sheet}</span>
              <h1 className="au-h1">{title}</h1>
              <p className="au-deck">{deck}</p>
            </div>

            <dl className="au-sheet-foot">
              {facts.map((f) => (
                <div key={f.term} className={`au-field${f.sheet ? ' au-field--sheet' : ''}`}>
                  <dt>{f.term}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <div className="au-plate au-rise au-rise-2">{children}</div>
        </div>
      </main>
    </div>
  );
}

/* ---------- Form-level rejection ---------- */

/**
 * A failed submit, stamped the way a returned plan is: this is a review
 * finding, not an apology.
 */
export function RejectStamp({ title, children }) {
  return (
    <div className="au-stamp" role="alert">
      <span className="au-stamp-mark" aria-hidden="true">!</span>
      <span>
        <span className="au-stamp-title">{title}</span>
        <span className="au-stamp-note">{children}</span>
      </span>
    </div>
  );
}

export function SuccessStamp({ title, children }) {
  return (
    <div className="au-stamp au-stamp--ok" role="status">
      <span className="au-stamp-mark" aria-hidden="true">✓</span>
      <span>
        <span className="au-stamp-title">{title}</span>
        <span className="au-stamp-note">{children}</span>
      </span>
    </div>
  );
}

/* ---------- Cells ---------- */

/**
 * One title-block cell. `error` both paints the redline and wires
 * aria-invalid / aria-describedby onto the control it wraps.
 */
export function Cell({ id, label, optional, error, hint, half, children, after }) {
  const noteId = `${id}-note`;
  return (
    <div className={`au-cell${half ? ' au-cell--half' : ''}${error ? ' au-cell--invalid' : ''}`}>
      <label className="au-cell-label" htmlFor={id}>
        {label}
        {optional && <span> — optional</span>}
      </label>
      <div className="au-cell-row">{children}</div>
      {after}
      {error && <span className="au-note" id={noteId}>{error}</span>}
      {!error && hint && <span className="au-note au-note--quiet" id={noteId}>{hint}</span>}
    </div>
  );
}

export function TextField({ id, label, optional, error, hint, half, ...input }) {
  return (
    <Cell id={id} label={label} optional={optional} error={error} hint={hint} half={half}>
      <input
        id={id}
        className="au-input"
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        {...input}
      />
    </Cell>
  );
}

/**
 * A password cell with a reveal toggle and a Caps Lock warning.
 *
 * Caps Lock is the single most common reason a correct password is typed
 * wrong, and the browser gives no sign of it inside a masked field.
 */
export function PasswordField({ id, label, error, hint, half, below, ...input }) {
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);

  const trackCaps = (e) => {
    if (typeof e.getModifierState === 'function') setCaps(e.getModifierState('CapsLock'));
  };

  return (
    <Cell
      id={id}
      label={label}
      error={error}
      hint={hint}
      half={half}
      after={
        <>
          {caps && !error && <span className="au-note">Caps Lock is on.</span>}
          {below}
        </>
      }
    >
      <input
        id={id}
        className="au-input"
        type={shown ? 'text' : 'password'}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        onKeyUp={trackCaps}
        onKeyDown={trackCaps}
        onBlur={() => setCaps(false)}
        {...input}
      />
      <button
        type="button"
        className="au-reveal"
        onClick={() => setShown((s) => !s)}
        aria-pressed={shown}
        aria-controls={id}
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    </Cell>
  );
}

/* ---------- Password strength ---------- */

const STRENGTH = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];

/** Score 0–4, plus the one thing worth changing next. */
export function scorePassword(pw) {
  if (!pw) return { score: 0, label: '', hint: '' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  let hint = '';
  if (pw.length < 8) hint = 'Use 8 characters or more';
  else if (!/\d/.test(pw)) hint = 'Add a number';
  else if (!/[^A-Za-z0-9]/.test(pw)) hint = 'Add a symbol';
  else if (pw.length < 12) hint = '12 characters is stronger';

  return { score, label: STRENGTH[score], hint };
}

export function StrengthMeter({ password }) {
  const { score, label, hint } = scorePassword(password);
  if (!password) return null;
  const weak = score <= 1;
  return (
    <div className="au-meter">
      <div className="au-meter-bars" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i < score ? (weak ? 'weak' : 'on') : ''} />
        ))}
      </div>
      {/* No live region: this fires on every keystroke, and the authoritative
          message is the submit-time error on the field itself. */}
      <span className="au-meter-read">
        {label}
        {hint && ` — ${hint}`}
      </span>
    </div>
  );
}

/* ---------- Submit ---------- */

export function Submit({ busy, busyLabel, children }) {
  return (
    <button type="submit" className="au-submit" disabled={busy} aria-busy={busy || undefined}>
      {busy && <span className="au-spin" aria-hidden="true" />}
      {busy ? busyLabel : children}
    </button>
  );
}

/** Stable ids for a form's fields without hard-coding globals. */
export function useFieldIds(names) {
  const base = useId();
  return names.reduce((acc, n) => ({ ...acc, [n]: `${base}${n}` }), {});
}
