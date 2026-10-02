/**
 * Pure helpers for the admin platform-health panel.
 *
 * No React, no store — the display states are derived from the report the
 * backend measured. Unmeasured figures (uptime, latency, queued jobs,
 * rule-category health) never influence these values.
 */

export const HEALTH_STALE_MS = 5 * 60 * 1000;

// The server's probes can take up to 18 s in total (2 s API + 8 s database +
// 8 s rules — backend/app/platform_health.py DEFAULT_TIMEOUTS). The client
// waits longer so a slow-but-successful run is never aborted mid-probe.
export const PLATFORM_HEALTH_SERVER_WORST_CASE_MS = 18 * 1000;
export const PLATFORM_HEALTH_CLIENT_TIMEOUT_MS = 20 * 1000;

const TONES = {
  healthy: 'green',
  degraded: 'amber',
  unavailable: 'red',
};

export function healthTone(status) {
  return TONES[status] || 'amber';
}

export function overallLabel(status) {
  if (status === 'healthy') return 'Healthy';
  if (status === 'degraded') return 'Degraded';
  if (status === 'unavailable') return 'Unavailable';
  return 'Unknown';
}

export function totalChecks(report) {
  return report?.checks?.length ?? 0;
}

export function countHealthyChecks(report) {
  return report?.checks?.filter((check) => check.status === 'healthy').length ?? 0;
}

/** "Healthy · 3 of 3 checks passed" — derived only from measured check statuses. */
export function summaryText(report) {
  if (!report) return '';
  return `${overallLabel(report.status)} · ${countHealthyChecks(report)} of ${totalChecks(report)} checks passed`;
}

/** True when the last successful report is older than HEALTH_STALE_MS. */
export function isStale(report, now = Date.now()) {
  if (!report?.checkedAt) return false;
  const checked = Date.parse(report.checkedAt);
  if (Number.isNaN(checked)) return false;
  return now - checked > HEALTH_STALE_MS;
}

export function formatDuration(ms) {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}
