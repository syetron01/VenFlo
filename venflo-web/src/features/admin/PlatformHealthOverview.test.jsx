import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import PlatformHealthOverview from './PlatformHealthOverview';

const CHECKS = [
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
    durationMs: 24.5,
    message: 'Vercel frontend is online (HTTP 200).',
    details: { provider: 'Vercel', configured: true, httpStatus: 200 },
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
    details: {
      activeRuleCount: 8,
      categoryCount: 4,
      categories: { Egress: 2, Occupancy: 3 },
      lastVerifiedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    },
  },
];

function makeReport(overrides = {}) {
  return {
    status: 'healthy',
    checkedAt: new Date().toISOString(),
    checks: CHECKS,
    notMeasured: [
      { id: 'uptime', label: 'System Uptime', reason: 'No availability history is recorded.' },
      { id: 'api_latency', label: 'API Latency', reason: 'No latency metrics are aggregated.' },
    ],
    ...overrides,
  };
}

function renderOverview(props = {}) {
  const store = configureStore({
    reducer: { auth: (state = { currentUser: null }) => state },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <PlatformHealthOverview {...props} />
      </MemoryRouter>
    </Provider>
  );
}

describe('PlatformHealthOverview — healthy', () => {
  it('shows the plain-language summary and one sentence per check', () => {
    renderOverview({ report: makeReport(), status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText('Healthy · 4 of 4 checks passed')).toBeInTheDocument();
    expect(screen.getByText(/last checked/i)).toBeInTheDocument();

    expect(screen.getByText('Backend')).toBeInTheDocument();
    expect(screen.getByText('Frontend')).toBeInTheDocument();
    expect(screen.getByText('Database')).toBeInTheDocument();
    expect(screen.getByText('Fire Code Rules')).toBeInTheDocument();
    expect(screen.getByText('DigitalOcean')).toBeInTheDocument();
    expect(screen.getByText('Vercel')).toBeInTheDocument();
    expect(screen.getByText('Supabase')).toBeInTheDocument();
    expect(screen.getByText('Reachable')).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('8 active rules loaded for compliance checks.')).toBeInTheDocument();
    expect(screen.getByText('BFP · RA 9514 (2019 RIRR)')).toBeInTheDocument();
    expect(screen.getByText('Verified 2h ago')).toBeInTheDocument();
    expect(screen.queryByText(/Source: bfp\.gov\.ph/i)).not.toBeInTheDocument();
    expect(screen.queryByText('5 ms')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /open bfp ra 9514 rirr 2019 pdf/i })
    ).toHaveAttribute('href', 'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/');

    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      fireEvent.click(screen.getByText('8 active rules loaded for compliance checks.'));
      expect(openSpy).toHaveBeenCalledWith(
        'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
        '_blank',
        'noopener,noreferrer'
      );
    } finally {
      openSpy.mockRestore();
    }
  });

  it('does not render the Additional monitoring list on the dashboard', () => {
    renderOverview({ report: makeReport(), status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.queryByText(/not measured/i)).not.toBeInTheDocument();
    expect(screen.queryByText('System Uptime')).not.toBeInTheDocument();
  });

  it('runs a refresh when the button is clicked', () => {
    const onRefresh = vi.fn();
    renderOverview({ report: makeReport(), status: 'succeeded', error: null, onRefresh });

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('PlatformHealthOverview — failing checks', () => {
  const degradedReport = makeReport({
    status: 'degraded',
    checks: [
      CHECKS[0],
      CHECKS[1],
      CHECKS[2],
      { ...CHECKS[3], status: 'degraded', message: 'No active Fire Code rules are loaded; compliance checks cannot run.' },
    ],
  });

  it('explains affected work and links to Fire Code Rules when the rule check degrades', () => {
    renderOverview({ report: degradedReport, status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText('Degraded · 3 of 4 checks passed')).toBeInTheDocument();
    expect(screen.getByText('Degraded')).toBeInTheDocument();
    expect(screen.getByText(/compliance checks may run without the current rule set/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /review fire code rules/i })).toHaveAttribute('href', '/admin/fire-code-rules');
  });

  it('shows Unverified when Fire Code verification is past its review interval', () => {
    const dueReport = makeReport({
      status: 'degraded',
      checks: [
        CHECKS[0],
        CHECKS[1],
        CHECKS[2],
        {
          ...CHECKS[3],
          status: 'degraded',
          message: 'Not verified against BFP in over 90 days — review Fire Code Rules.',
          details: { ...CHECKS[3].details, verificationStatus: 'review_due' },
        },
      ],
    });
    renderOverview({ report: dueReport, status: 'succeeded', error: null, onRefresh: vi.fn() });
    expect(screen.getByText('Unverified')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /review fire code rules/i })).toHaveAttribute('href', '/admin/fire-code-rules');
  });

  it('explains affected work and links to System Logs when the database is unavailable', () => {
    const report = makeReport({
      status: 'unavailable',
      checks: [
        CHECKS[0],
        CHECKS[1],
        { ...CHECKS[2], status: 'unavailable', message: 'Probe did not complete within 6 seconds.' },
        { ...CHECKS[3], status: 'unavailable', message: 'Skipped because the database probe did not succeed.' },
      ],
    });
    renderOverview({ report, status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText('Unavailable · 2 of 4 checks passed')).toBeInTheDocument();
    expect(screen.getByText(/projects, layouts, and compliance checks cannot load/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /check system logs/i })).toHaveAttribute('href', '/admin/logs');
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(2);
  });
});

describe('PlatformHealthOverview — loading and error states', () => {
  it('shows a loading state before the first report', () => {
    renderOverview({ report: null, status: 'loading', error: null, onRefresh: vi.fn() });

    expect(screen.getByText(/checking platform health/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /checking/i })).toBeDisabled();
  });

  it('shows a first-load failure with a Retry action', () => {
    const onRefresh = vi.fn();
    renderOverview({ report: null, status: 'failed', error: 'Request failed with status 500', onRefresh });

    expect(screen.getByText(/could not load platform health/i)).toBeInTheDocument();
    expect(screen.getByText('Request failed with status 500')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('never presents a failed refresh as a current healthy result', () => {
    renderOverview({
      report: makeReport(),
      status: 'failed',
      error: 'Health check timed out. The server did not respond in time.',
      onRefresh: vi.fn(),
    });

    expect(screen.getByText(/refresh failed — showing last result/i)).toBeInTheDocument();
    expect(screen.getByText(/last successful check/i)).toBeInTheDocument();
    expect(screen.getByText(/last refresh failed/i)).toBeInTheDocument();
    // The healthy summary only exists inside the "last result" sentence, not as
    // a standalone current status line.
    expect(screen.queryByText('Healthy · 4 of 4 checks passed')).not.toBeInTheDocument();
    // The last known cards stay visible.
    expect(screen.getByText('Backend')).toBeInTheDocument();
  });

  it('flags stale data with its age', () => {
    const stale = makeReport({ checkedAt: new Date(Date.now() - 10 * 60 * 1000).toISOString() });
    renderOverview({ report: stale, status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText(/stale data/i)).toBeInTheDocument();
    expect(screen.getByText(/over 5 minutes old/i)).toBeInTheDocument();
  });
});
