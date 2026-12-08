import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import FlowAnalytics from './FlowAnalytics';
import authReducer from '../../store/authSlice';
import projectReducer from '../../store/projectSlice';
import assetReducer from '../../store/assetSlice';
import simulationReducer, { createRunAsync } from '../../store/simulationSlice';
import { canvasApi, simulationApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    canvasApi: { ...actual.canvasApi, listPlacements: vi.fn() },
    simulationApi: { ...actual.simulationApi, list: vi.fn(), getAnalytics: vi.fn(), remove: vi.fn() },
  };
});

vi.mock('../flow/FlowSnapshotCanvas', () => ({
  default: ({ preview, placements, heatmap, layout }) => (
    <div
      data-testid="venue-snapshot"
      data-preview={preview ? 'true' : 'false'}
      data-placement-count={placements.length}
      data-has-heatmap={heatmap ? 'true' : 'false'}
      data-has-layout={layout ? 'true' : 'false'}
      data-heatmap-max={heatmap?.max ?? ''}
    />
  ),
}));

const project = {
  Proj_ID: 2,
  Proj_Name: 'Gala Night',
  Proj_VenueName: 'Grand Ballroom',
  Proj_CustomDimensions: { width: 20, height: 15 },
};

function renderHeatMap() {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      projects: projectReducer,
      assets: assetReducer,
      simulation: simulationReducer,
    },
    preloadedState: {
      auth: { currentUser: { User_ID: 7, User_Tier: 'premium' } },
      projects: { projects: [project], placements: { 2: [] } },
      assets: { assets: [], venueTypes: [] },
      simulation: { runs: {}, analytics: {}, status: 'idle' },
    },
  });
  return {
    store,
    ...render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/planner/projects/2/heatmap']}>
        <Routes>
          <Route path="/planner/projects/:id/heatmap" element={<FlowAnalytics />} />
          <Route path="/planner/projects/:id/simulation" element={<><div>Simulation page</div><Link to="/planner/projects/2/heatmap">Return to Heat Map</Link></>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  canvasApi.listPlacements.mockResolvedValue([]);
  simulationApi.list.mockResolvedValue([]);
  simulationApi.getAnalytics.mockResolvedValue({});
});

describe('Heat Map before a simulation run', () => {
  it('shows only the blurred venue snapshot and a Simulation link when no run exists', async () => {
    renderHeatMap();

    const link = await screen.findByRole('link', { name: 'Go to Simulation →' });
    expect(link).toHaveAttribute('href', '/planner/projects/2/simulation');
    expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-preview', 'true');
    expect(screen.getByTestId('venue-snapshot').parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('venue-snapshot').parentElement).toHaveClass('blur-[3px]');
    expect(screen.queryByText('Simulation Run')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export PDF' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stats' })).not.toBeInTheDocument();

    fireEvent.click(link);
    expect(screen.getByText('Simulation page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Return to Heat Map' }));
    expect(screen.getByRole('link', { name: 'Go to Simulation →' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(simulationApi.list).toHaveBeenCalledTimes(1);
    expect(canvasApi.listPlacements).not.toHaveBeenCalled();
  });

  it('waits for the run lookup before declaring that no run exists', async () => {
    let finishLookup;
    simulationApi.list.mockReturnValue(new Promise((resolve) => { finishLookup = resolve; }));
    renderHeatMap();

    expect(screen.getByRole('status')).toHaveTextContent('Checking simulation runs…');
    expect(screen.queryByRole('link', { name: 'Go to Simulation →' })).not.toBeInTheDocument();

    finishLookup([]);
    expect(await screen.findByRole('link', { name: 'Go to Simulation →' })).toBeInTheDocument();
  });

  it('offers Retry when the run lookup fails', async () => {
    simulationApi.list.mockRejectedValueOnce(new Error('Network unavailable'));
    renderHeatMap();

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Go to Simulation →' })).toBeInTheDocument();
    expect(simulationApi.list).toHaveBeenCalledTimes(2);
  });

  it('shows the normal Heat Map controls when a run exists', async () => {
    simulationApi.list.mockResolvedValue([{ Sim_ID: 9, Sim_EventPhase: 'Evacuation', Sim_RunAt: '2026-05-01T10:00:00Z' }]);
    renderHeatMap();

    expect(await screen.findByText('Simulation Run')).toBeInTheDocument();
    expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-preview', 'false');
    expect(screen.getByRole('button', { name: 'Export PDF' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to Simulation →' })).not.toBeInTheDocument();

    await waitFor(() => expect(simulationApi.getAnalytics).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('link', { name: /Back to Simulation/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Return to Heat Map' }));
    expect(screen.getByText('Simulation Run')).toBeInTheDocument();
    expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-preview', 'false');
    expect(simulationApi.list).toHaveBeenCalledTimes(1);
    expect(simulationApi.getAnalytics).toHaveBeenCalledTimes(1);
  });

  it('shows a newly completed run without reloading the run list', async () => {
    const { store } = renderHeatMap();
    fireEvent.click(await screen.findByRole('link', { name: 'Go to Simulation →' }));

    store.dispatch(createRunAsync.fulfilled({
      projId: 2,
      data: {
        run: { Sim_ID: 10, Sim_EventPhase: 'Evacuation', Sim_RunAt: '2026-05-01T10:00:00Z' },
        analytics: { Far_ID: 12, Sim_ID: 10 },
      },
    }, 'new-run', { projId: 2 }));
    fireEvent.click(screen.getByRole('link', { name: 'Return to Heat Map' }));

    expect(screen.getByText('Simulation Run')).toBeInTheDocument();
    expect(simulationApi.list).toHaveBeenCalledTimes(1);
  });

  it('deletes the selected simulation run from Heat Map after confirmation', async () => {
    simulationApi.list.mockResolvedValue([
      { Sim_ID: 9, Sim_EventPhase: 'Evacuation', Sim_RunAt: '2026-05-01T10:00:00Z' },
    ]);
    simulationApi.remove.mockResolvedValue();
    renderHeatMap();

    fireEvent.click(await screen.findByRole('button', { name: 'Delete selected run' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Delete saved run?');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(simulationApi.remove).toHaveBeenCalledWith(9));
    expect(await screen.findByRole('link', { name: 'Go to Simulation →' })).toBeInTheDocument();
  });

  it('renders frozen heatmap snapshots for past runs even when marked stale', async () => {
    simulationApi.list.mockResolvedValue([
      { Sim_ID: 9, Sim_EventPhase: 'Evacuation', Sim_RunAt: '2026-05-02T10:00:00Z' },
      { Sim_ID: 8, Sim_EventPhase: 'Arrival & Settling', Sim_RunAt: '2026-05-01T10:00:00Z' },
    ]);
    simulationApi.getAnalytics.mockImplementation((runId) => Promise.resolve({
      Far_ID: runId,
      Sim_ID: runId,
      stale: runId === 8,
      layout: { geometry: { width: 20, height: 15, doors: [], windows: [] }, placements: [] },
      heatmap: { gx: 20, gy: 15, cell: 1, max: runId === 8 ? 3.5 : 1.2, grid: [1] },
      per_minute: [],
    }));

    renderHeatMap();

    const select = await screen.findByRole('combobox');
    await waitFor(() => expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-heatmap-max', '1.2'));

    fireEvent.change(select, { target: { value: '8' } });
    await waitFor(() => expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-has-heatmap', 'true'));
    expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-has-layout', 'true');
    expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-heatmap-max', '3.5');
  });

  it('shows a loading animation while a past run heat map is fetched', async () => {
    simulationApi.list.mockResolvedValue([
      { Sim_ID: 9, Sim_EventPhase: 'Evacuation', Sim_RunAt: '2026-05-02T10:00:00Z' },
      { Sim_ID: 8, Sim_EventPhase: 'Arrival & Settling', Sim_RunAt: '2026-05-01T10:00:00Z' },
    ]);
    let resolvePast;
    simulationApi.getAnalytics.mockImplementation((runId) => runId === 8
      ? new Promise((resolve) => { resolvePast = resolve; })
      : Promise.resolve({
        Far_ID: 9,
        Sim_ID: 9,
        stale: false,
        layout: { geometry: { width: 20, height: 15, doors: [], windows: [] }, placements: [] },
        heatmap: { gx: 20, gy: 15, cell: 1, max: 1.2, grid: [1] },
        per_minute: [],
      }));

    renderHeatMap();

    const select = await screen.findByRole('combobox');
    await waitFor(() => expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-heatmap-max', '1.2'));
    expect(screen.queryByText('Loading heat map…')).toBeNull();

    fireEvent.change(select, { target: { value: '8' } });

    expect(await screen.findByText('Loading heat map…')).toBeInTheDocument();
    expect(screen.getByText('Fetching the saved results for this run.')).toBeInTheDocument();
    expect(screen.getByText('Loading analytics…')).toBeInTheDocument();

    resolvePast({
      Far_ID: 8,
      Sim_ID: 8,
      stale: false,
      layout: { geometry: { width: 20, height: 15, doors: [], windows: [] }, placements: [] },
      heatmap: { gx: 20, gy: 15, cell: 1, max: 3.5, grid: [1] },
      per_minute: [],
    });

    await waitFor(() => expect(screen.queryByText('Loading heat map…')).toBeNull());
    expect(screen.queryByText('Loading analytics…')).toBeNull();
    expect(screen.getByTestId('venue-snapshot')).toHaveAttribute('data-heatmap-max', '3.5');
  });
});
