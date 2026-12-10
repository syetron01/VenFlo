const EMAIL_ALLOWED_CHAR_RE = /[^A-Za-z0-9._+\-@]/g;
const LOCAL_PART_RE = /^[A-Za-z0-9._+-]+$/;
const DOMAIN_LABEL_RE = /^[A-Za-z0-9-]+$/;
const TLD_RE = /^[A-Za-z]{2,}$/;

/**
 * Strip whitespace and disallowed email characters while typing or pasting.
 */
export function sanitizeEmailInput(raw: string): string {
  return String(raw ?? '').replace(EMAIL_ALLOWED_CHAR_RE, '');
}

/**
 * Return an error message if `raw` is not a valid email address, or null if valid.
 */
export function getEmailValidationError(raw: string): string | null {
  const email = String(raw ?? '').trim();
  if (!email) return 'Enter your email address.';
  if (/\s/.test(email) || email.length > 254) {
    return 'That is not a valid email address.';
  }

  const parts = email.split('@');
  if (parts.length !== 2) {
    return 'That is not a valid email address.';
  }

  const [local, domain] = parts;
  if (
    !local ||
    local.length > 64 ||
    !LOCAL_PART_RE.test(local) ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..')
  ) {
    return 'That is not a valid email address.';
  }

  if (!domain || domain.length > 253 || !domain.includes('.')) {
    return 'That is not a valid email address.';
  }

  const labels = domain.split('.');
  for (const label of labels) {
    if (
      !label ||
      label.length > 63 ||
      !DOMAIN_LABEL_RE.test(label) ||
      label.startsWith('-') ||
      label.endsWith('-')
    ) {
      return 'That is not a valid email address.';
    }
  }

  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld)) {
    return 'That is not a valid email address.';
  }

  return null;
}

export function isValidEmail(raw: string): boolean {
  return getEmailValidationError(raw) === null;
}
