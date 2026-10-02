/**
 * Presentation copy for the platform health UI.
 *
 * Status words and sentences explain the real checks in plain language.
 * Failure copy describes what work may be affected and where to look; it never
 * asserts a measurement the backend did not make.
 */

const CHECK_TITLES = {
  api: 'API',
  database: 'Database',
  fire_code_rules: 'Fire Code Rules',
};

const HEALTHY_WORDS = {
  api: 'Reachable',
  database: 'Connected',
  fire_code_rules: 'Ready',
};

const HEALTHY_SENTENCES = {
  api: 'The API is responding to requests.',
  database: 'The API can read from the platform database.',
};

export function checkTitle(check) {
  return CHECK_TITLES[check.id] || check.label;
}

export function checkStatusWord(check) {
  if (check.status === 'healthy') return HEALTHY_WORDS[check.id] || 'Healthy';
  if (check.status === 'degraded') return 'Degraded';
  if (check.status === 'unavailable') return 'Unavailable';
  return 'Unknown';
}

export function checkSentence(check) {
  if (check.status !== 'healthy') return check.message;
  if (check.id === 'fire_code_rules') {
    const count = check.details?.activeRuleCount;
    if (typeof count === 'number') {
      return `${count} active ${count === 1 ? 'rule' : 'rules'} loaded for compliance checks.`;
    }
    return check.message;
  }
  return HEALTHY_SENTENCES[check.id] || check.message;
}

const IMPACTS = {
  api: {
    copy: 'Admin and planner requests may fail or slow down until the API responds.',
    to: '/admin/logs',
    linkLabel: 'Check System Logs',
  },
  database: {
    copy: 'Projects, layouts, and compliance checks cannot load until the database responds.',
    to: '/admin/logs',
    linkLabel: 'Check System Logs',
  },
  fire_code_rules: {
    copy: 'Compliance checks may run without the current rule set.',
    to: '/admin/fire-code-rules',
    linkLabel: 'Review Fire Code Rules',
  },
};

/** Affected-work copy + investigation link for a failing check, else null. */
export function checkImpact(check) {
  if (check.status === 'healthy') return null;
  return IMPACTS[check.id] || null;
}
