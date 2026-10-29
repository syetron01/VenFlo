import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import RunReliability from './RunReliability';
import reducer, { fetchAnalyticsAsync } from '../../store/simulationSlice';

const evidence = {
  engine: 'jupedsim-1.4.2',
  reproducibility: { model_revision: 'venflo-sfm-7', input_sha256: 'abc123',
    config: { seed: 0, desired_speed_mps: 1.3, speed_std_mps: .15, personal_space_scale: 1,
      calibration_source: 'observations', calibration_notes: '<Measured event> & staff walking times' } },
  trials: { count: 3, complete_count: 2, representative_trial: 1, same_engine: true,
    records: [0, 1, 2].map((seed) => ({ index: seed + 1, seed, engine: 'jupedsim-1.4.2',
      quality: { status: seed === 2 ? 'invalid' : 'complete', warnings: seed === 2 ? ['One person could not be placed.'] : [] },
      metrics: { spawn_failed_count: seed === 2 ? 1 : 0, ejected_count: 0 }, input_sha256: `hash-${seed}` })),
    summary: { evacuation_elapsed_time: { min: 12, max: 18, mean: 15, n: 2 } } },
};

describe('Saved simulation evidence', () => {
  it('shows every outcome and qualifies the complete-trial range and recording', () => {
    render(<RunReliability analytics={evidence} />);
    expect(screen.getByText(/Seed 0 · Model/)).toHaveTextContent('jupedsim-1.4.2');
    expect(screen.getByText(/2 of 3 trials complete/)).toHaveTextContent('headline metrics show trial 1');
    const table = screen.getByRole('table');
    expect(within(table).getByText('invalid')).toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(screen.getByText(/Evacuation elapsed \(s\): 12–18/)).toHaveTextContent('n=2');
    expect(screen.getByText('<Measured event> & staff walking times')).toBeInTheDocument();
    expect(screen.getByText(/do not measure venue accuracy/)).toBeInTheDocument();
  });

  it('does not render ranges for mixed-solver or wholly incomplete trials', () => {
    render(<RunReliability analytics={{ ...evidence, trials: { ...evidence.trials, same_engine: false, summary: {} } }} />);
    expect(screen.getByText(/Pooled ranges are unavailable/)).toBeInTheDocument();
    expect(screen.queryByText('Ranges across complete trials')).toBeNull();
  });

  it('retains trial evidence after fetching a saved run through Redux', () => {
    const arrival = { requested: 201, admitted: 43, seated: 21, standing: 22, settling: 0, waiting_to_enter: 158 };
    const state = reducer(undefined, fetchAnalyticsAsync.fulfilled({ runId: 1,
      data: { ...evidence, arrival, reach_denominator: 201, reached_count: 43 } }, 'load', { runId: 1 }));
    expect(state.analytics[1].trials).toEqual(evidence.trials);
    expect(state.analytics[1].reproducibility).toEqual(evidence.reproducibility);
    expect(state.analytics[1].arrival).toEqual(arrival);
    expect(state.analytics[1].integrity.reachDenominator).toBe(201);
    expect(state.analytics[1].integrity.reachedCount).toBe(43);
  });
});
