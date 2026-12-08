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
  it('renders the configured distribution', () => {
    render(<ZoneBars zoneDist={{ food: 60, booth: 20, exit: 20 }} agentCount={100} />);
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByText('Food Area')).toBeInTheDocument();
    expect(screen.getByText('Exhibition Booths')).toBeInTheDocument();
    expect(screen.getByText('Exit')).toBeInTheDocument();
  });

  it('renders no zone rows when the run has no distribution', () => {
    render(<ZoneBars zoneDist={{}} agentCount={100} />);
    expect(screen.queryByText('Food Area')).toBeNull();
  });

  it('hides unplaced fallback zones like Comfort Room and Food Area when zoneAssets is provided', () => {
    render(
      <ZoneBars
        zoneDist={{}}
        agentCount={100}
        perMinute={[{ t: 10, zones: { comfort: 79, food: 9, stage: 10, registration: 28, exit: 74 } }]}
        zoneAssets={{ comfort: [], food: [], stage: [], booth: [], registration: [[7.5, 14.7]] }}
        zoneSources={{ comfort: 'none', food: 'none', stage: 'none', booth: 'none', registration: 'asset' }}
        zoneAnchors={{ exits: [[10, 15], [15, 0]] }}
      />
    );
    expect(screen.getByText('Registration')).toBeInTheDocument();
    expect(screen.getByText('28%')).toBeInTheDocument();
    expect(screen.getByText('Exit')).toBeInTheDocument();
    expect(screen.getByText('74%')).toBeInTheDocument();
    expect(screen.queryByText('Comfort Room')).toBeNull();
    expect(screen.queryByText('Food Area')).toBeNull();
    expect(screen.queryByText('Stage')).toBeNull();
  });

  it('shows 0% for placed assets with no observed traffic', () => {
    render(
      <ZoneBars
        zoneDist={{}}
        agentCount={100}
        perMinute={[{ t: 10, zones: { registration: 40, exit: 50, stage: 0 } }]}
        zoneAssets={{ comfort: [], food: [], stage: [[1.5, 7.5]], booth: [], registration: [[7.5, 14.7]] }}
        zoneSources={{ comfort: 'none', food: 'none', stage: 'none', booth: 'none', registration: 'asset' }}
        zoneAnchors={{ exits: [[10, 15]] }}
      />
    );
    expect(screen.getByText('Stage')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.queryByText('Food Area')).toBeNull();
    expect(screen.queryByText('Comfort Room')).toBeNull();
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
