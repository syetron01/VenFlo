import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import CrowdChart from './CrowdChart';
import RunLimitations from './RunLimitations';
import RunStatsCards from './RunStatsCards';
import ZoneBars from './ZoneBars';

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
    expect(screen.getByText('Run an Event Close simulation to compute the evacuation time.')).toBeInTheDocument();
    expect(screen.queryByText('PASS')).toBeNull();
  });

  it('renders the evacuation verdict when RSET and ASET exist', () => {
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
    expect(screen.getByText('PASS')).toBeInTheDocument();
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
});
