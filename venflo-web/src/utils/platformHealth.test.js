import { describe, expect, it } from 'vitest';
import {
  HEALTH_STALE_MS,
  PLATFORM_HEALTH_CLIENT_TIMEOUT_MS,
  PLATFORM_HEALTH_SERVER_WORST_CASE_MS,
  countHealthyChecks,
  formatDuration,
  healthTone,
  isStale,
  overallLabel,
  summaryText,
} from './platformHealth';

describe('healthTone', () => {
  it('maps the three real statuses to the existing pill tones', () => {
    expect(healthTone('healthy')).toBe('green');
    expect(healthTone('degraded')).toBe('amber');
    expect(healthTone('unavailable')).toBe('red');
  });
});

describe('overallLabel', () => {
  it('renders the status words the backend defines', () => {
    expect(overallLabel('healthy')).toBe('Healthy');
    expect(overallLabel('degraded')).toBe('Degraded');
    expect(overallLabel('unavailable')).toBe('Unavailable');
    expect(overallLabel(undefined)).toBe('Unknown');
  });
});

describe('isStale', () => {
  const now = Date.parse('2026-10-01T12:00:00Z');

  it('is false inside the staleness window', () => {
    const checkedAt = new Date(now - HEALTH_STALE_MS + 1000).toISOString();
    expect(isStale({ checkedAt }, now)).toBe(false);
  });

  it('is true past the staleness window', () => {
    const checkedAt = new Date(now - HEALTH_STALE_MS - 1000).toISOString();
    expect(isStale({ checkedAt }, now)).toBe(true);
  });

  it('ignores missing or invalid timestamps', () => {
    expect(isStale(null, now)).toBe(false);
    expect(isStale({ checkedAt: 'not-a-date' }, now)).toBe(false);
  });
});

describe('formatDuration', () => {
  it('renders milliseconds and seconds', () => {
    expect(formatDuration(0.8)).toBe('1 ms');
    expect(formatDuration(153.2)).toBe('153 ms');
    expect(formatDuration(1250)).toBe('1.3 s');
    expect(formatDuration(null)).toBe('—');
  });
});

describe('timeout budget', () => {
  it('waits longer than the server worst case so slow probes are never aborted', () => {
    expect(PLATFORM_HEALTH_SERVER_WORST_CASE_MS).toBe(18000);
    expect(PLATFORM_HEALTH_CLIENT_TIMEOUT_MS).toBeGreaterThan(PLATFORM_HEALTH_SERVER_WORST_CASE_MS);
  });
});

describe('summary helpers', () => {
  const report = {
    status: 'degraded',
    checks: [
      { id: 'api', status: 'healthy' },
      { id: 'database', status: 'healthy' },
      { id: 'fire_code_rules', status: 'degraded' },
    ],
  };

  it('counts only healthy checks', () => {
    expect(countHealthyChecks(report)).toBe(2);
    expect(countHealthyChecks(null)).toBe(0);
  });

  it('renders the summary line from measured statuses', () => {
    expect(summaryText(report)).toBe('Degraded · 2 of 3 checks passed');
    expect(summaryText(null)).toBe('');
  });
});
