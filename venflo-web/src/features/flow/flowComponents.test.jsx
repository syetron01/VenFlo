import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import CrowdChart from './CrowdChart';
import RunLimitations from './RunLimitations';
import RunStatsCards from './RunStatsCards';
import ZoneBars from './ZoneBars';
import { heatColorRgba } from './heat';

describe('CrowdChart', () => {
  it('shows an honest empty state without time-series data', () => {
    render(<CrowdChart perMinute={[]} />);
    expect(screen.getByText('No time-series data for this run.')).toBeInTheDocument();
  });

  it('renders an svg when data exists', () => {
    const { container } = render(
      <CrowdChart perMinute={[{ t: 0, active: 10 }, { t: 60, active: 5 }]} />
    );
    expect(container.querySelector('svg')).toBeTruthy();
  });
});

describe('RunStatsCards', () => {
  it('keeps outside arrivals in the denominator and shows each arrival state', () => {
    render(<RunStatsCards report={{ Far_CrowdReachPercent: 21.39 }} agentCount={43}
      simulation={{ arrival: { requested: 201, admitted: 43, seated: 21, standing: 22,
        settling: 0, waiting_to_enter: 158 },
        integrity: { participantCount: 43, reachDenominator: 201, reachedCount: 43 } }} />);
    expect(screen.getByText('43 of 201 requested people')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Arrival outcome' })).toHaveTextContent('Waiting to enter158');
    expect(screen.getByText('Standing at destination')).toBeInTheDocument();
    expect(screen.queryByText('43 of 43 participants')).toBeNull();
  });
  it('never fabricates a passing evacuation from missing metrics', () => {
    render(
      <RunStatsCards report={{
        Far_AvgTimeToZone: null,
        Far_CrowdReachPercent: null,
        Far_MaxCrowdCount: null,
        Far_NearestExitDist: null,
        Far_Rset: null,
        Far_Aset: null,
      }} />
    );
    expect(screen.getByText(/Full RSET and ASET are not measured/)).toBeInTheDocument();
    expect(screen.queryByText('PASS')).toBeNull();
  });

  it('does not issue a safety pass from historical placeholder metrics', () => {
    render(
      <RunStatsCards report={{
        Far_Rset: 90,
        Far_Aset: 180,
        Far_CrowdReachPercent: 80,
        Far_MaxCrowdCount: 30,
        Far_NearestExitDist: 5,
        Far_AvgTimeToZone: 40,
      }} agentCount={100} />
    );
    expect(screen.queryByText('PASS')).toBeNull();
    expect(screen.queryByText('AT RISK')).toBeNull();
    expect(screen.getByText(/Full RSET and ASET are not measured/)).toBeInTheDocument();
  });

  it('shows an incomplete evacuation and its integrity warnings', () => {
    render(<RunStatsCards report={{Far_CrowdReachPercent: 100}} agentCount={100}
      simulation={{evacuationComplete: false, notEvacuatedCount: 40,
        integrity: {participantCount: 60}, quality: {status: 'incomplete',
          warnings: ['40 occupants stayed inside.']}, engine: 'jupedsim-1.4.2'}} />);
    expect(screen.getByText('60 of 60 participants')).toBeInTheDocument();
    expect(screen.getByText(/40 occupants not confirmed outside/)).toBeInTheDocument();
    expect(screen.getByText('40 occupants stayed inside.')).toBeInTheDocument();
    expect(screen.queryByText('PASS')).toBeNull();
  });
});

describe('RunLimitations', () => {
  it('reports integrity caveats and the ASET placeholder model', () => {
    render(
      <RunLimitations analytics={{
        phase: 'Lunch Break',
        integrity: { ejectedCount: 2, spawnFailedCount: 0, unseatedCount: 0, seatedStaticCount: 0 },
        report: { Far_Aset: 180 },
      }} />
    );
    expect(screen.getByText(/lost to the geometry/)).toBeInTheDocument();
    expect(screen.getByText(/ASET uses a placeholder/)).toBeInTheDocument();
  });

  it('renders nothing without analytics', () => {
    const { container } = render(<RunLimitations analytics={null} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('ZoneBars', () => {
  it('renders server crowd-time shares plus the circulation residual', () => {
    render(
      <ZoneBars
        zoneShares={{
          food: { share_pct: 50, peak_count: 12, peak_t: 30, source: 'asset' },
          registration: { share_pct: 30, peak_count: 8, peak_t: 10, source: 'asset' },
        }}
        circulationSharePct={20}
        agentCount={100}
        perMinute={[{ t: 10, active: 40, zones: { food: 20, registration: 8 } }]}
      />
    );
    expect(screen.getByText('Walking Crowd-Time by Area')).toBeInTheDocument();
    expect(screen.getByText('Food Area')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('Registration')).toBeInTheDocument();
    expect(screen.getByText('30%')).toBeInTheDocument();
    expect(screen.getByText('Circulation / in transit')).toBeInTheDocument();
    expect(screen.getByText('20%')).toBeInTheDocument();
    expect(screen.getByText(/same basis as the heat map/)).toBeInTheDocument();
  });

  it('marks an area using the engine default position and hides unused zones', () => {
    render(
      <ZoneBars
        zoneShares={{
          registration: {
            share_pct: 70,
            peak_count: 9,
            peak_t: 15,
            source: 'fallback',
            default_position: true,
          },
          food: { share_pct: 10, peak_count: 2, peak_t: 20, source: 'none' },
        }}
        circulationSharePct={30}
        agentCount={80}
      />
    );
    expect(screen.getByText('Registration')).toBeInTheDocument();
    expect(screen.getByText('default position')).toBeInTheDocument();
    expect(screen.queryByText('Food Area')).toBeNull();
  });

  it('uses walking crowd-time for legacy runs instead of per-zone peaks', () => {
    render(
      <ZoneBars
        agentCount={60}
        phase="Arrival & Settling"
        perMinute={[
          { t: 10, active: 60, zones: { food: 60, stage: 0 } },
          { t: 70, active: 60, zones: { food: 0, stage: 60 } },
        ]}
      />
    );
    // Both areas held half the walking crowd-time. The old peak formula would
    // have shown 100% for each one.
    expect(screen.getAllByText('50%')).toHaveLength(2);
    expect(screen.getByText(/Approximate — this legacy run/)).toBeInTheDocument();
  });

  it('shows an honest empty state without walking crowd data', () => {
    render(<ZoneBars agentCount={100} />);
    expect(screen.getByText('No walking crowd was recorded for this run.')).toBeInTheDocument();
  });
});

describe('heatColorRgba', () => {
  it('returns transparent for zero density and smooth RGBA stops across the ramp', () => {
    expect(heatColorRgba(0)).toEqual([0, 0, 0, 0]);
    const mid = heatColorRgba(0.5);
    expect(mid[3]).toBeGreaterThan(0);
    const peak = heatColorRgba(1);
    expect(peak.slice(0, 3)).toEqual([211, 59, 59]);
    expect(peak[3]).toBeGreaterThan(mid[3]);
  });
});
