import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import Simulation from './Simulation';
import authReducer from '../../store/authSlice';
import projectReducer, { fetchProjects } from '../../store/projectSlice';
import assetReducer from '../../store/assetSlice';
import simulationReducer from '../../store/simulationSlice';
import { canvasApi, simulationApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    canvasApi: { ...actual.canvasApi, listPlacements: vi.fn() },
    notificationApi: { ...actual.notificationApi, list: vi.fn().mockResolvedValue([]) },
    simulationApi: { ...actual.simulationApi, capabilities: vi.fn(), list: vi.fn(), create: vi.fn(),
      getAnalytics: vi.fn(), remove: vi.fn(), latestJob: vi.fn(), job: vi.fn(), jobResult: vi.fn(), cancelJob: vi.fn() },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  canvasApi.listPlacements.mockResolvedValue([]);
  simulationApi.list.mockResolvedValue([]);
  simulationApi.latestJob.mockResolvedValue(null);
  sessionStorage.clear();
  simulationApi.capabilities.mockResolvedValue({
    scenarios: [{ name: 'Arrival & Settling', keys: [] }],
  });
});

function renderSimulation(simulationState = {}, initialProjects = [{ Proj_ID: 14, Proj_Name: 'Test Venue',
  Proj_CustomDimensions: { width: 20, height: 15 } }]) {
  const store = configureStore({
    reducer: { auth: authReducer, projects: projectReducer, assets: assetReducer, simulation: simulationReducer },
    preloadedState: {
      auth: { currentUser: { User_ID: 1, User_Tier: 'premium' }, isAuthenticated: true },
      projects: { projects: initialProjects, placements: { 14: [] } },
      assets: { assets: [], venueTypes: [] },
      simulation: { runs: { 14: [] }, analytics: {}, capabilities: {}, currentRunId: null, status: 'idle', ...simulationState },
    },
  });
  render(<Provider store={store}>
    <MemoryRouter initialEntries={['/planner/projects/14/simulation']}>
      <Routes><Route path="/planner/projects/:id/simulation" element={<Simulation />} /></Routes>
    </MemoryRouter>
  </Provider>);
  return store;
}

async function enterArrivalSetup() {
  const people = await screen.findByLabelText('People in this run');
  fireEvent.change(people, { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText('Arrival period (minutes)'), { target: { value: '5' } });
}

describe('Simulation calibration', () => {
  it('defaults to Arrival & Settling and passes settled positions into Evacuation', async () => {
    simulationApi.capabilities.mockResolvedValue({
      occupancy: 2,
      scenarios: [{ name: 'Arrival & Settling', keys: [] }, { name: 'Evacuation', keys: [] }],
    });
    simulationApi.create.mockResolvedValue({
      run: { Sim_ID: 301, Sim_EventPhase: 'Arrival & Settling' },
      phase: 'Arrival & Settling',
      metrics: { agent_count: 2 },
      timesteps: { frames: [[4, 5, 8, 9]], frame_times: [1], dt: .1, stride: 10 },
    });
    renderSimulation();
    const population = await screen.findByLabelText('People in this run');
    await waitFor(() => expect(population).toHaveValue(2));
    expect(screen.getByLabelText('Scenario')).toHaveValue('Arrival & Settling');
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    await waitFor(() => expect(simulationApi.create).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'Evacuation' } });
    expect(screen.getByTestId('simulation-crowd-count')).toHaveTextContent('2 settled from Arrival & Settling');
    expect(screen.getByText(/Using 2 placed positions from Arrival & Settling/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Pre-movement delay (seconds)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    await waitFor(() => expect(simulationApi.create).toHaveBeenLastCalledWith(14, expect.objectContaining({
      Sim_EventPhase: 'Evacuation', Sim_Occupancy: 2, Sim_PreMovementDelayS: 30,
      Sim_InitialPositions: [[4, 5], [8, 9]],
    })));
    // Switching back to Arrival & Settling restores its prepared run without re-running.
    fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'Arrival & Settling' } });
    expect(screen.getByTitle('Play')).toBeEnabled();
  });

  it('sends the chosen trial settings and observation source with a run', async () => {
    simulationApi.create.mockResolvedValue({ run: { Sim_ID: 201 },
      timesteps: { frames: [[1, 1], [2, 2]], dt: .1, stride: 10 } });
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByText('Advanced calibration'));
    fireEvent.change(screen.getByLabelText('Random seed'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Repeat trials'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Walking speed variation (m/s)'), { target: { value: '.2' } });
    fireEvent.change(screen.getByLabelText('Personal-space response'), { target: { value: '1.4' } });
    fireEvent.change(screen.getByLabelText('Input basis'), { target: { value: 'observations' } });
    expect(screen.getByRole('button', { name: 'Run Simulation' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Observation source and notes/), { target: { value: 'Drill: 20 walking samples' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    await waitFor(() => expect(simulationApi.create).toHaveBeenCalledWith(14, expect.objectContaining({
      Sim_Seed: 0, Sim_TrialCount: 3, Sim_SpeedStdMps: .2, Sim_PersonalSpaceScale: 1.4,
      Sim_CalibrationSource: 'observations', Sim_CalibrationNotes: 'Drill: 20 walking samples',
    })));
  });

  it('blocks empty and out-of-range calibration inputs without sending a request', async () => {
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.change(screen.getByLabelText('Random seed'), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Run Simulation' })).toBeDisabled();
    expect(screen.getByText(/Set a whole seed/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Random seed'), { target: { value: '42' } });
    fireEvent.change(screen.getByLabelText('Walking speed variation (m/s)'), { target: { value: '.6' } });
    expect(screen.getByRole('button', { name: 'Run Simulation' })).toBeDisabled();
    expect(simulationApi.create).not.toHaveBeenCalled();
  });
});

describe('Background simulation jobs', () => {
  const runningJob = { id: 'job-123', project_id: 14, status: 'running', stage: 'simulating',
    scenario: 'Arrival & Settling', population: 10, diagnostics: [{ stage: 'geometry', elapsed_s: 0.1 }],
    progress: { simulated_seconds: 12, horizon_seconds: 300, active_agents: 3,
      pending_agents: 7, exited_agents: 0 } };
  const recording = { run: { Sim_ID: 200, Sim_EventPhase: 'Arrival & Settling' },
    phase: 'Arrival & Settling', metrics: { agent_count: 10 },
    timesteps: { frames: [[1, 1], [2, 2]], prepared_frame: [1, 1], frame_times: [0, 1], dt: 0.1, stride: 10 },
    execution: { job_id: 'job-123', calculation_seconds: 20, diagnostics: [{ stage: 'packing', elapsed_s: 4 }] } };

  it('uses simulated time for playback length and seek position', async () => {
    simulationApi.create.mockResolvedValue({ ...recording,
      reproducibility: { config: { arrival_window_s: 300 } },
      timesteps: { frames: [[1, 1], [2, 2], [2, 2]], prepared_frame: [1, 1],
        frame_times: [0.1, 2, 9], dt: 0.1, stride: 1 } });
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    const slider = await screen.findByLabelText('Playback position');
    await waitFor(() => expect(slider).toBeEnabled());
    expect(slider).toHaveAttribute('max', '2');
    fireEvent.change(slider, { target: { value: '1.5' } });
    expect(slider).toHaveValue('1.5');
    fireEvent.click(screen.getByTitle('Play'));
    await waitFor(() => expect(Number(slider.value)).toBeGreaterThan(1.5));
    fireEvent.click(screen.getByTitle('Pause'));
    expect(screen.getByText(/Arrivals were scheduled across 05:00/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Arrival period (minutes)'), { target: { value: '8' } });
    expect(screen.getByText('Arrival period changed. Run Simulation again to update this playback.')).toBeInTheDocument();
  });

  it('shows real progress and delivers the completed recording to paused playback', async () => {
    simulationApi.create.mockResolvedValue(runningJob);
    simulationApi.job.mockResolvedValue({ ...runningJob, status: 'completed', stage: 'completed', run_id: 200 });
    simulationApi.jobResult.mockResolvedValue(recording);
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    expect(await screen.findByText('Simulating movement')).toBeInTheDocument();
    expect(screen.getByText('3 moving · 7 waiting · 0 exited')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '4');
    await waitFor(() => expect(screen.getByTitle('Play')).toBeEnabled(), { timeout: 4000 });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByLabelText('Playback position')).toHaveValue('0');
    expect(simulationApi.create).toHaveBeenCalledTimes(1);
    expect(simulationApi.jobResult).toHaveBeenCalledWith(14, 'job-123');
    const report = JSON.parse(window.VenFloSimulationDebug.report());
    expect(report.events.some((event) => event.event === 'job.diagnostics')).toBe(true);
    expect(report.events.some((event) => event.event === 'recording.execution' && event.job_id === 'job-123')).toBe(true);
  });

  it('requests worker cancellation and releases loading once the server confirms it', async () => {
    simulationApi.create.mockResolvedValue(runningJob);
    simulationApi.cancelJob.mockResolvedValue({ ...runningJob, status: 'cancelling' });
    simulationApi.job.mockResolvedValue({ ...runningJob, status: 'cancelled' });
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel simulation' }));
    expect(await screen.findByRole('button', { name: 'Cancelling…' })).toBeDisabled();
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent('Simulation cancelled.');
    expect(simulationApi.cancelJob).toHaveBeenCalledWith(14, 'job-123');
    expect(simulationApi.jobResult).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Run Simulation' })).toBeEnabled();
    expect(screen.getByTitle('Play')).toBeDisabled();
  });

  it('allows stopping a running simulation from the setup panel so the user can switch scenarios', async () => {
    simulationApi.create.mockResolvedValue(runningJob);
    simulationApi.cancelJob.mockResolvedValue({ ...runningJob, status: 'cancelling' });
    simulationApi.job.mockResolvedValue({ ...runningJob, status: 'cancelled' });
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    const scenarioSelect = screen.getByLabelText('Scenario');
    await waitFor(() => expect(scenarioSelect).toBeDisabled());
    fireEvent.click(await screen.findByRole('button', { name: 'Stop simulation' }));
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent('Simulation cancelled.');
    expect(simulationApi.cancelJob).toHaveBeenCalledWith(14, 'job-123');
    expect(scenarioSelect).toBeEnabled();
  });

  it('reconnects to a running job after mounting without starting another calculation', async () => {
    simulationApi.latestJob.mockResolvedValue(runningJob);
    simulationApi.job.mockResolvedValue({ ...runningJob, status: 'completed', stage: 'completed', run_id: 200 });
    simulationApi.jobResult.mockResolvedValue(recording);
    renderSimulation();
    await waitFor(() => expect(screen.getByTitle('Play')).toBeEnabled(), { timeout: 3000 });
    expect(simulationApi.create).not.toHaveBeenCalled();
    expect(simulationApi.jobResult).toHaveBeenCalledWith(14, 'job-123');
  });

  it('keeps the last backend stage visible in a timeout report and allows a fresh run', async () => {
    simulationApi.create.mockResolvedValue(runningJob);
    simulationApi.job.mockResolvedValue({ ...runningJob, status: 'timed_out', stage: 'packing',
      error: 'Calculation exceeded 600 seconds during packing. The worker was stopped.' });
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent('during packing');
    expect(screen.getByRole('button', { name: 'Run Simulation' })).toBeEnabled();
    const report = JSON.parse(window.VenFloSimulationDebug.report());
    expect(report.events.some((event) => event.event === 'job.progress' && event.status === 'timed_out')).toBe(true);
  });
});

describe('Simulation errors', () => {
  const issue = {code: 'blocked_entrance', title: 'Entrance unavailable',
    message: 'Fire Extinguisher Station blocks entrance d1. Attendees cannot enter for this scenario.',
    action: 'Move the blocking placement clear of d1.', door_id: 'd1', asset_ids: [134]};
  const blocked = {scenarios: [{name: 'Arrival & Settling', keys: [],
    readiness: {ready: false, blockers: [issue], warnings: [], usable_exit_count: 1}}]};

  it('begins observing the canvas when a project arrives after the page mounts', async () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class { observe = observe; disconnect = disconnect; });
    const store = renderSimulation({}, []);
    expect(screen.getByText('Project not found.')).toBeInTheDocument();
    act(() => store.dispatch(fetchProjects.fulfilled([{Proj_ID: 14, Proj_Name: 'Delayed project',
      Proj_CustomDimensions: {width: 20, height: 15}}], 'test')));
    await waitFor(() => expect(observe).toHaveBeenCalledWith(screen.getByLabelText('Simulation canvas')));
    vi.unstubAllGlobals();
  });

  it('starts empty, prepares behind a loading overlay, and waits for Play', async () => {
    let complete;
    simulationApi.create.mockImplementation(() => new Promise((resolve) => { complete = resolve; }));
    renderSimulation({runs: {14: [{Sim_ID: 90}]}, currentRunId: 90, status: 'loading',
      analytics: {90: {timesteps: {frames: [[9, 9]], dt: 0.1, stride: 5}}}});
    await enterArrivalSetup();
    fireEvent.change(screen.getByLabelText('People in this run'), {target: {value: '2'}});
    expect(screen.getByTestId('simulation-crowd-count')).toHaveTextContent('0 in room');
    expect(screen.getByTitle('Play')).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Run Simulation'})).toBeEnabled();
    fireEvent.click(screen.getByRole('button', {name: 'Run Simulation'}));
    expect(screen.getByText('Preparing simulation')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', {name: 'Simulation preparation progress'})).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByLabelText('Simulation canvas')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('simulation-crowd-count')).toHaveTextContent('0 in room');
    expect(screen.getByTitle('Play')).toBeDisabled();
    await act(async () => complete({run: {Sim_ID: 91, Sim_EventPhase: 'Arrival & Settling'},
      phase: 'Arrival & Settling', metrics: {agent_count: 2},
      timesteps: {prepared_frame: [1, 1, 2, 2], frames: [[3, 3], [4, 4]],
        frame_times: [0.1, 0.2], dt: 0.1, stride: 1, preview_kind: 'arrival-staging'}}));
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByTestId('simulation-crowd-count')).toHaveTextContent('2 people prepared');
    expect(screen.getByTitle('Play')).toBeEnabled();
    expect(screen.getByLabelText('Playback position')).toHaveValue('0');
    fireEvent.click(screen.getByTitle('Play'));
    await waitFor(() => expect(screen.getByTestId('simulation-crowd-count')).toHaveTextContent('1 in room'));
    fireEvent.click(screen.getByTitle('Reset'));
    expect(screen.getByTestId('simulation-crowd-count')).toHaveTextContent('2 people prepared');
    fireEvent.click(screen.getByRole('button', {name: 'Clear Active Crowd'}));
    expect(screen.getByTestId('simulation-crowd-count')).toHaveTextContent('0 in room');
    expect(screen.getByTitle('Play')).toBeDisabled();
  });

  it('releases loading and explains when a simulation request times out', async () => {
    simulationApi.create.mockRejectedValue(new DOMException('Timed out', 'TimeoutError'));
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', {name: 'Run Simulation'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Reload this page to reconnect');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', {name: 'Run Simulation'})).toBeEnabled();
  });

  it('reports invalid playback coordinates instead of starting a broken recording', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    simulationApi.create.mockResolvedValue({run: {Sim_ID: 124}, phase: 'Arrival & Settling',
      metrics: {agent_count: 1}, timesteps: {frames: [[1]], dt: 0.1, stride: 1}});
    renderSimulation();
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', {name: 'Run Simulation'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid playback coordinates');
    expect(screen.getByTitle('Play')).toBeDisabled();
    expect(JSON.parse(window.VenFloSimulationDebug.report()).events.some(
      (event) => event.event === 'recording.invalid-data')).toBe(true);
    errors.mockRestore();
  });

  it('explains active and footprint-only effects of placed assets', async () => {
    simulationApi.capabilities.mockResolvedValue({
      scenarios: [{name: 'Arrival & Settling', keys: []}],
      asset_effects: [
        {id: 10, name: 'Check-in counter', role: 'queue', activity_scenarios: ['Arrival & Settling'],
          activity_effect: 'Arriving people use the nearest check-in queue; one person is served every 10 seconds.'},
        {id: 11, name: 'Display booth', role: 'dwell', activity_scenarios: [],
          activity_effect: 'No visitor destination or seats are added.'},
      ],
    });
    renderSimulation();
    const summary = await screen.findByText('Placed asset effects · 1 relevant / 2 placed');
    fireEvent.click(summary);
    expect(screen.getByText(/nearest check-in queue/)).toBeInTheDocument();
    expect(screen.getByText('Footprint only in this scenario.')).toBeInTheDocument();
  });

  it('explains a blocked layout and points to Violation Check before a run', async () => {
    simulationApi.capabilities.mockResolvedValue(blocked);
    renderSimulation();
    expect(await screen.findByRole('alert')).toHaveTextContent('Simulation is blocked by layout issues. Review them in Violation Check.');
    expect(screen.getByRole('button', {name: 'Run Simulation'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button', {name: 'Run Simulation'}));
    expect(simulationApi.create).not.toHaveBeenCalled();
    expect(screen.getByRole('link', {name: 'Violation Check'})).toHaveAttribute('href', '/planner/projects/14/compliance');
  });

  it('allows a scenario with a warning and points to Violation Check for the details', async () => {
    simulationApi.capabilities.mockResolvedValue({scenarios: [{name: 'Evacuation', keys: [],
      readiness: {ready: true, blockers: [], warnings: [{...issue, code: 'blocked_exit', title: 'Exit unavailable',
        message: 'Fire Extinguisher Station blocks door d1. Attendees will use the other usable exits.'}], usable_exit_count: 1}}]});
    renderSimulation();
    expect(await screen.findByRole('status')).toHaveTextContent('Layout warnings were found. Review them in Violation Check.');
    fireEvent.change(screen.getByLabelText('People in this run'), { target: { value: '10' } });
    expect(screen.getByRole('button', {name: 'Run Simulation'})).toBeEnabled();
    expect(screen.getByRole('link', {name: 'Violation Check'})).toHaveAttribute('href', '/planner/projects/14/compliance');
  });

  it('rechecks after the user edits the layout and enables running when it is clear', async () => {
    simulationApi.capabilities.mockResolvedValueOnce(blocked).mockResolvedValue({scenarios: [{
      name: 'Arrival & Settling', keys: [], readiness: {ready: true, blockers: [], warnings: [], usable_exit_count: 2}}]});
    renderSimulation();
    expect(await screen.findByRole('alert')).toHaveTextContent('Simulation is blocked by layout issues. Review them in Violation Check.');
    await enterArrivalSetup();
    fireEvent.click(screen.getByRole('button', {name: 'Check again'}));
    await waitFor(() => expect(screen.getByRole('button', {name: 'Run Simulation'})).toBeEnabled());
    expect(screen.getByText('No blocking layout issues found for this scenario.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(simulationApi.create).not.toHaveBeenCalled();
  });

  it('shows the server layout rejection and a link to fix the plan', async () => {
    const detail = 'Entrance d1 is obstructed. Clear the entrance before simulating arrivals.';
    simulationApi.create.mockRejectedValue(Object.assign(new Error(detail), { status: 422 }));
    const store = renderSimulation();
    await enterArrivalSetup();
    const button = screen.getByRole('button', { name: 'Run Simulation' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(detail);
    expect(simulationApi.create).toHaveBeenCalledWith(14, expect.objectContaining({
      Sim_Occupancy: 10, Sim_ArrivalWindowS: 300, Sim_DesiredSpeedMps: 1.3,
      Sim_ZoneDistribution: {}, Sim_SpawnPoints: [],
    }));
    expect(screen.getByRole('link', { name: 'Review floor plan' })).toHaveAttribute('href', '/planner/projects/14/editor');
    expect(screen.queryByText(/is the backend running/)).toBeNull();
    expect(store.getState().simulation.status).toBe('failed');
  });

  it('keeps the API error detail after Redux unwraps the rejected request', async () => {
    simulationApi.create.mockRejectedValue(Object.assign(new Error('Activity anchors must lie inside the venue dimensions'), { status: 422 }));
    renderSimulation();
    await enterArrivalSetup();
    const button = screen.getByRole('button', { name: 'Run Simulation' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Activity anchors must lie inside the venue dimensions');
  });

  it('prompts for confirmation before rerunning after a simulation has already run', async () => {
    simulationApi.create.mockResolvedValue({
      run: { Sim_ID: 401, Sim_EventPhase: 'Arrival & Settling' },
      phase: 'Arrival & Settling',
      metrics: { agent_count: 10 },
      timesteps: { prepared_frame: [1, 1], frames: [[2, 2]], frame_times: [0.2], dt: 0.1, stride: 2 },
    });
    renderSimulation();
    await enterArrivalSetup();
    const runButton = screen.getByRole('button', { name: 'Run Simulation' });
    fireEvent.click(runButton);
    await waitFor(() => expect(simulationApi.create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTitle('Play')).toBeEnabled());

    fireEvent.click(runButton);
    expect(screen.getByRole('dialog')).toHaveTextContent('Run simulation again?');
    expect(simulationApi.create).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(simulationApi.create).toHaveBeenCalledTimes(1);

    fireEvent.click(runButton);
    fireEvent.click(screen.getByRole('button', { name: 'Run Again' }));
    await waitFor(() => expect(simulationApi.create).toHaveBeenCalledTimes(2));
  });

  it('reruns directly without confirmation when the layout changed since the run', async () => {
    simulationApi.capabilities.mockResolvedValue({
      occupancy: 20,
      scenarios: [{ name: 'Arrival & Settling', keys: [] }],
    });
    simulationApi.list.mockResolvedValue([
      { Sim_ID: 402, Sim_EventPhase: 'Arrival & Settling', Sim_RunAt: '2026-12-06T03:00:00Z', has_analytics: true },
    ]);
    simulationApi.getAnalytics.mockResolvedValue({
      phase: 'Arrival & Settling',
      stale: true,
      agent_count: 10,
      requested_occupancy: 10,
      reproducibility: { config: { arrival_window_s: 300, desired_speed_mps: 1.3 } },
      timesteps: null,
    });
    simulationApi.create.mockResolvedValue({
      run: { Sim_ID: 403, Sim_EventPhase: 'Arrival & Settling' },
      phase: 'Arrival & Settling',
      metrics: { agent_count: 10 },
      timesteps: { prepared_frame: [1, 1], frames: [[2, 2]], frame_times: [0.2], dt: 0.1, stride: 2 },
    });

    renderSimulation();
    await enterArrivalSetup();
    // The saved run restores but is flagged stale: the layout changed after it ran.
    expect(await screen.findByText('Layout changed. Run a new simulation to update playback.')).toBeInTheDocument();

    // The stale banner already asks for a new run, so skip "Run simulation again?".
    fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
    await waitFor(() => expect(simulationApi.create).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('auto-restores the latest saved run on open and supports viewing and re-running from Run History', async () => {
    simulationApi.capabilities.mockResolvedValue({
      occupancy: 20,
      scenarios: [{ name: 'Arrival & Settling', keys: [] }, { name: 'Evacuation', keys: [] }],
    });
    simulationApi.list.mockResolvedValue([
      { Sim_ID: 502, Sim_EventPhase: 'Arrival & Settling', Sim_RunAt: '2026-12-06T03:00:00Z', has_analytics: true },
      { Sim_ID: 501, Sim_EventPhase: 'Evacuation', Sim_RunAt: '2026-12-06T02:00:00Z', has_analytics: true },
    ]);
    simulationApi.getAnalytics.mockImplementation((runId) => Promise.resolve(
      runId === 502
        ? {
          phase: 'Arrival & Settling',
          stale: false,
          agent_count: 2,
          requested_occupancy: 2,
          reproducibility: { config: { arrival_window_s: 300, desired_speed_mps: 1.3 } },
          timesteps: { prepared_frame: [1, 1, 2, 2], frames: [[4, 5, 8, 9]], frame_times: [1], dt: 0.1, stride: 2 },
        }
        : {
          phase: 'Evacuation',
          stale: false,
          agent_count: 15,
          requested_occupancy: 15,
          reproducibility: { config: { pre_movement_delay_s: 45, desired_speed_mps: 1.5 } },
          timesteps: { prepared_frame: [3, 3], frames: [[6, 6]], frame_times: [1], dt: 0.1, stride: 2 },
        }
    ));
    simulationApi.create.mockResolvedValue({
      run: { Sim_ID: 503, Sim_EventPhase: 'Evacuation' },
      phase: 'Evacuation',
      metrics: { agent_count: 15 },
      timesteps: { prepared_frame: [3, 3], frames: [[6, 6]], frame_times: [1], dt: 0.1, stride: 2 },
    });

    renderSimulation();
    // Auto-restores run 502 (latest Arrival & Settling) on mount without running again.
    await waitFor(() => expect(simulationApi.getAnalytics).toHaveBeenCalledWith(502, { includeTimesteps: true }));
    await waitFor(() => expect(screen.getByTitle('Play')).toBeEnabled());
    expect(simulationApi.create).not.toHaveBeenCalled();

    // Open Run History drawer and load the earlier Evacuation run (501).
    fireEvent.click(screen.getByRole('button', { name: /Run History/ }));
    expect(screen.getByRole('dialog', { name: 'Run History' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View / Play' }));
    await waitFor(() => expect(simulationApi.getAnalytics).toHaveBeenCalledWith(501, { includeTimesteps: true }));
    expect(screen.queryByRole('dialog', { name: 'Run History' })).toBeNull();
    expect(screen.getByLabelText('Scenario')).toHaveValue('Evacuation');

    // Re-open Run History and click Re-run on Evacuation run (501): restores its settings and asks to confirm.
    fireEvent.click(screen.getByRole('button', { name: /Run History/ }));
    const rerunButtons = screen.getAllByRole('button', { name: 'Re-run' });
    fireEvent.click(rerunButtons[1]);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Run simulation again?'));
    expect(screen.getByLabelText('People in this run')).toHaveValue(15);
    expect(screen.getByLabelText('Pre-movement delay (seconds)')).toHaveValue(45);
    fireEvent.click(screen.getByRole('button', { name: 'Run Again' }));
    await waitFor(() => expect(simulationApi.create).toHaveBeenCalledWith(14, expect.objectContaining({
      Sim_EventPhase: 'Evacuation', Sim_Occupancy: 15, Sim_PreMovementDelayS: 45, Sim_DesiredSpeedMps: 1.5,
    })));
  });

  it('deletes a saved run from Run History after confirmation', async () => {
    simulationApi.capabilities.mockResolvedValue({
      occupancy: 20,
      scenarios: [{ name: 'Arrival & Settling', keys: [] }, { name: 'Evacuation', keys: [] }],
    });
    simulationApi.list.mockResolvedValue([
      { Sim_ID: 601, Sim_EventPhase: 'Arrival & Settling', Sim_RunAt: '2026-12-06T03:00:00Z', has_analytics: true },
    ]);
    simulationApi.getAnalytics.mockResolvedValue({
      phase: 'Arrival & Settling',
      stale: false,
      agent_count: 2,
      requested_occupancy: 2,
      timesteps: { prepared_frame: [1, 1], frames: [[4, 5]], frame_times: [1], dt: 0.1, stride: 2 },
    });
    simulationApi.remove.mockResolvedValue();

    renderSimulation();
    await waitFor(() => expect(screen.getByTitle('Play')).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: /Run History/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Arrival & Settling run' }));
    expect(screen.getByText('Delete this saved run?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(simulationApi.remove).toHaveBeenCalledWith(601));
    await waitFor(() => expect(screen.getByText(/No saved simulation runs match this filter/)).toBeInTheDocument());
    expect(screen.getByTitle('Play')).toBeDisabled();
  });

  it('keeps playback enabled when viewing a stale saved run from Run History', async () => {
    simulationApi.capabilities.mockResolvedValue({
      occupancy: 20,
      scenarios: [{ name: 'Arrival & Settling', keys: [] }, { name: 'Evacuation', keys: [] }],
    });
    simulationApi.list.mockResolvedValue([
      { Sim_ID: 702, Sim_EventPhase: 'Arrival & Settling', Sim_RunAt: '2026-12-06T03:00:00Z', has_analytics: true },
      { Sim_ID: 701, Sim_EventPhase: 'Evacuation', Sim_RunAt: '2026-12-06T02:00:00Z', has_analytics: true },
    ]);
    simulationApi.getAnalytics.mockImplementation((runId) => Promise.resolve(
      runId === 702
        ? {
          phase: 'Arrival & Settling',
          stale: false,
          agent_count: 2,
          requested_occupancy: 2,
          timesteps: { prepared_frame: [1, 1], frames: [[4, 5]], frame_times: [1], dt: 0.1, stride: 2 },
        }
        : {
          phase: 'Evacuation',
          stale: true,
          agent_count: 10,
          requested_occupancy: 10,
          timesteps: { prepared_frame: [3, 3], frames: [[6, 6]], frame_times: [1.5], dt: 0.1, stride: 2 },
        }
    ));

    renderSimulation();
    await waitFor(() => expect(screen.getByTitle('Play')).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: /Run History/ }));
    fireEvent.click(screen.getByRole('button', { name: 'View / Play' }));

    await waitFor(() => expect(simulationApi.getAnalytics).toHaveBeenCalledWith(701, { includeTimesteps: true }));
    expect(screen.queryByRole('dialog', { name: 'Run History' })).toBeNull();
    expect(screen.getByText('Layout changed. Run a new simulation to update playback.')).toBeInTheDocument();
    expect(screen.getByTitle('Play')).toBeEnabled();
  });
});
