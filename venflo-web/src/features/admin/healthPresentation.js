/**
 * Presentation copy for the platform health UI.
 *
 * Status words and sentences explain the real checks in plain language.
 * Failure copy describes what work may be affected and where to look; it never
 * asserts a measurement the backend did not make.
 */

const CHECK_TITLES = {
  api: 'Backend',
  frontend: 'Frontend',
  database: 'Database',
  fire_code_rules: 'Fire Code Rules',
};

const HEALTHY_WORDS = {
  api: 'Reachable',
  frontend: 'Online',
  database: 'Connected',
  fire_code_rules: 'Ready',
};

const HEALTHY_SENTENCES = {
  api: 'The backend API is responding to requests.',
  frontend: 'The web frontend is online and serving requests.',
  database: 'The backend can read from the platform database.',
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
  if (check.id === 'frontend' && check.details?.configured === false) {
    return check.message;
  }
  if (check.id === 'fire_code_rules') {
    const count = check.details?.activeRuleCount;
    if (typeof count === 'number') {
      return `${count} active ${count === 1 ? 'rule' : 'rules'} loaded for compliance checks.`;
    }
    return check.message;
  }
  return HEALTHY_SENTENCES[check.id] || check.message;
}

const DEFAULT_PROVIDERS = {
  api: 'DigitalOcean',
  frontend: 'Vercel',
  database: 'Supabase',
  fire_code_rules: 'RA 9514',
};

export function checkProvider(check) {
  const provider = check.details?.provider || DEFAULT_PROVIDERS[check.id];
  if (!provider) return null;
  const region = check.details?.region;
  return region ? `${provider} · ${region}` : provider;
}

const DEFAULT_SERVICE_URLS = {
  api: 'https://cloud.digitalocean.com/droplets',
  frontend: 'https://vercel.com/dashboard',
  database: 'https://supabase.com/dashboard',
  fire_code_rules: '/admin/fire-code-rules',
};

export function checkServiceLink(check) {
  const href = check.details?.serviceUrl || DEFAULT_SERVICE_URLS[check.id] || null;
  if (!href) return null;
  const provider = check.details?.provider || DEFAULT_PROVIDERS[check.id] || checkTitle(check);
  const label = check.id === 'fire_code_rules'
    ? 'Open Fire Code Rules in a new tab'
    : `Open ${provider} in a new tab`;
  return { href, label };
}

export function checkProviderNotice(check) {
  const ps = check.details?.providerStatus;
  if (!ps || !ps.indicator || ps.indicator === 'none') return null;
  return {
    indicator: ps.indicator,
    description: ps.description || 'Provider incident reported',
  };
}

const IMPACTS = {
  api: {
    copy: 'Admin and planner requests may fail or slow down until the backend responds.',
    to: '/admin/logs',
    linkLabel: 'Check System Logs',
  },
  frontend: {
    copy: 'Planners and admins may be unable to load the web app until the frontend responds.',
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
