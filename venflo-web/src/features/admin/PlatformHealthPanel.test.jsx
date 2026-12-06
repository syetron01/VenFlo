import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import PlatformHealthPanel from './PlatformHealthPanel';

const NOT_MEASURED = [
  { id: 'uptime', label: 'System Uptime', reason: 'No availability history is recorded.' },
  { id: 'api_latency', label: 'API Latency', reason: 'No latency metrics are aggregated.' },
  { id: 'queued_jobs', label: 'Queued Jobs', reason: 'There is no background job queue.' },
  { id: 'rule_category_health', label: 'Rule Category Health', reason: 'No per-category probe exists.' },
];

const HEALTHY_CHECKS = [
  {
    id: 'api',
    label: 'API Availability',
    status: 'healthy',
    durationMs: 0.8,
    message: 'Requests are being served; event loop responded in 0.8 ms.',
    details: { provider: 'DigitalOcean' },
  },
  {
    id: 'frontend',
    label: 'Frontend Availability',
    status: 'healthy',
    durationMs: 18.0,
    message: 'Vercel frontend is online (HTTP 200).',
    details: { provider: 'Vercel' },
  },
  {
    id: 'database',
    label: 'Database Connectivity',
    status: 'healthy',
    durationMs: 7.2,
    message: 'Read-only ping (SELECT 1) succeeded.',
    details: { provider: 'Supabase' },
  },
  {
    id: 'fire_code_rules',
    label: 'Fire Code Rule Loading',
    status: 'healthy',
    durationMs: 5.1,
    message: '8 active rules loaded across 4 categories.',
    details: { activeRuleCount: 8, categoryCount: 2, categories: { Egress: 2, Occupancy: 6 } },
  },
];

function makeReport(overrides = {}) {
  return {
    status: 'healthy',
    checkedAt: new Date().toISOString(),
    checks: HEALTHY_CHECKS,
    notMeasured: NOT_MEASURED,
    ...overrides,
  };
}

function renderPanel(props = {}) {
  const store = configureStore({
    reducer: { auth: (state = { currentUser: null }) => state },
  });
  return render(
    <Provider store={store}>
      <PlatformHealthPanel {...props} />
    </Provider>
  );
}

describe('PlatformHealthPanel — diagnostics detail', () => {
  it('shows every check with its duration, details, and a Run diagnostics action', () => {
    const onRefresh = vi.fn();
    renderPanel({ report: makeReport(), status: 'succeeded', error: null, onRefresh });

    expect(screen.getByRole('button', { name: /run diagnostics/i })).toBeInTheDocument();
    expect(screen.getByText('API Availability')).toBeInTheDocument();
    expect(screen.getByText('Frontend Availability')).toBeInTheDocument();
    expect(screen.getByText('Database Connectivity')).toBeInTheDocument();
    expect(screen.getByText('Fire Code Rule Loading')).toBeInTheDocument();
    expect(screen.getByText('DigitalOcean')).toBeInTheDocument();
    expect(screen.getByText('Vercel')).toBeInTheDocument();
    expect(screen.getByText('Supabase')).toBeInTheDocument();
    expect(screen.getByText('1 ms')).toBeInTheDocument();
    expect(screen.getByText('7 ms')).toBeInTheDocument();
    expect(screen.getByText(/Egress: 2/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /run diagnostics/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('lists unmeasured figures under Additional monitoring with reasons', () => {
    renderPanel({ report: makeReport(), status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText('Additional monitoring')).toBeInTheDocument();
    expect(screen.getByText('System Uptime')).toBeInTheDocument();
    expect(screen.getByText('API Latency')).toBeInTheDocument();
    expect(screen.getByText('Queued Jobs')).toBeInTheDocument();
    expect(screen.getByText('Rule Category Health')).toBeInTheDocument();
    expect(screen.getByText(/no availability history is recorded/i)).toBeInTheDocument();
    expect(screen.getAllByText(/not measured/i).length).toBeGreaterThan(0);
  });
});

describe('PlatformHealthPanel — async states', () => {
  it('shows a loading state and disables the action before the first report', () => {
    renderPanel({ report: null, status: 'loading', error: null, onRefresh: vi.fn() });

    expect(screen.getByText(/checking platform health/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /running/i })).toBeDisabled();
  });

  it('shows a failure with a Retry action when there is no report', () => {
    const onRefresh = vi.fn();
    renderPanel({ report: null, status: 'failed', error: 'Request failed with status 500', onRefresh });

    expect(screen.getByText(/could not load platform health/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the last result and warns when a refresh fails', () => {
    renderPanel({
      report: makeReport(),
      status: 'failed',
      error: 'Health check timed out. The server did not respond in time.',
      onRefresh: vi.fn(),
    });

    expect(screen.getByText(/last refresh failed/i)).toBeInTheDocument();
    expect(screen.getByText('Healthy')).toBeInTheDocument();
  });

  it('marks a report older than the staleness window', () => {
    const stale = makeReport({ checkedAt: new Date(Date.now() - 10 * 60 * 1000).toISOString() });
    renderPanel({ report: stale, status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText(/stale data/i)).toBeInTheDocument();
  });
});
