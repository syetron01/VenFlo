import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import Reports from './Reports';
import authReducer from '../../store/authSlice';
import projectReducer from '../../store/projectSlice';
import assetReducer from '../../store/assetSlice';
import reportsReducer from '../../store/reportsSlice';
import {
  reportsApi,
  projectApi,
} from '../../api/endpoints';

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    reportsApi: { list: vi.fn(), generate: vi.fn(), download: vi.fn() },
    projectApi: { ...actual.projectApi, stats: vi.fn() },
  };
});

const PROJECT = {
  Proj_ID: 2,
  Proj_Name: 'Gala Night',
  Proj_VenueName: 'Grand Ballroom',
  Proj_EventDate: null,
  Proj_Occupancy: 320,
  Proj_OccupancyClass: 'A-1',
  Proj_Version: 3,
  Proj_Status: 'active',
  Proj_CustomDimensions: { width: 20, height: 15 },
  Proj_ComplianceScore: 85,
  Proj_LastCheckedAt: null,
};

const REPORT_ROW = {
  Rprt_ID: 5,
  Proj_ID: 2,
  Rprt_Type: 'Project Statistics',
  Rprt_Format: 'PDF',
  Rprt_FileURL: '/reports/5/download',
  Rprt_GeneratedAt: '2026-05-01T10:00:00Z',
  Rprt_SourceVersion: 3,
  Rprt_SourceRun: null,
  Rprt_Meta: { version_count: 3 },
};

function makeState({ tier = 'premium', reports } = {}) {
  return {
    auth: { currentUser: { User_ID: 7, User_Tier: tier }, isAuthenticated: true, status: 'succeeded' },
    projects: {
      projects: [PROJECT],
      projectStats: {},
      placements: { 2: [] },
      status: 'succeeded',
      error: null,
    },
    assets: { assets: [], venueTypes: [], status: 'succeeded' },
    reports: reports || {
      byProject: { 2: { items: [], status: 'succeeded', error: null } },
      generating: false,
      generateError: null,
    },
  };
}

function renderReports(state) {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      projects: projectReducer,
      assets: assetReducer,
      reports: reportsReducer,
    },
    preloadedState: state,
  });
  return {
    store,
    ...render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/projects/2/reports']}>
          <Routes>
            <Route path="/planner/projects/:id/reports" element={<Reports />} />
            <Route path="/planner/projects/:id/simulation" element={<div>Simulation page</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    ),
  };
}

const VERSION_ROWS = [
  { ProjV_ID: 1, ProjV_Version: 1, ProjV_SafetyCompliance: null, ProjV_Changes: 'Initial version created', ProjV_CreatedAt: null },
  { ProjV_ID: 2, ProjV_Version: 3, ProjV_SafetyCompliance: 85, ProjV_Changes: 'Moved stage', ProjV_CreatedAt: '2026-04-02T00:00:00Z' },
];

beforeEach(() => {
  vi.clearAllMocks();
  projectApi.stats.mockResolvedValue(VERSION_ROWS);
  reportsApi.list.mockResolvedValue([]);
  reportsApi.generate.mockResolvedValue(REPORT_ROW);
  reportsApi.download.mockResolvedValue('report.pdf');
});

describe('Reports page', () => {
  it('shows measured and unmeasured versions honestly and omits undefined scores', async () => {
    renderReports(makeState());

    expect(await screen.findByText('v1')).toBeInTheDocument();
    expect(screen.getAllByText('v3').length).toBeGreaterThan(0);
    expect(screen.getByText('Not measured')).toBeInTheDocument();
    expect(screen.getByText('85%')).toBeInTheDocument();
    expect(screen.getByText(/Layout accuracy and optimization scores are not shown/)).toBeInTheDocument();
  });

  it('locks statistics exports for free users', async () => {
    renderReports(makeState({ tier: 'free' }));
    await screen.findByText('v1');

    const buttons = screen.getAllByRole('button', { name: /Export PDF/ });
    expect(buttons).toHaveLength(1);
    buttons.forEach((button) => expect(button).toBeDisabled());
    expect(buttons[0].getAttribute('title')).toMatch(/Premium/);
  });

  it('generates and downloads through the frozen report id', async () => {
    renderReports(makeState());
    await screen.findByText('v1');

    fireEvent.click(screen.getAllByRole('button', { name: /Export PDF/ })[0]);

    await waitFor(() => {
      expect(reportsApi.generate).toHaveBeenCalledWith(2, {
        Rprt_Type: 'Project Statistics',
        Rprt_Format: 'PDF',
      });
    });
    await waitFor(() => {
      expect(reportsApi.download).toHaveBeenCalledWith(5, expect.stringContaining('project-statistics'));
    });
  });

  it('re-downloads a history row from storage without regenerating', async () => {
    reportsApi.list.mockResolvedValue([REPORT_ROW]);
    renderReports(makeState({
      reports: {
        byProject: { 2: { items: [REPORT_ROW], status: 'succeeded', error: null } },
        generating: false,
        generateError: null,
      },
    }));

    fireEvent.click(await screen.findByRole('button', { name: 'Download' }));

    await waitFor(() => expect(reportsApi.download).toHaveBeenCalledWith(5, expect.any(String)));
    expect(reportsApi.generate).not.toHaveBeenCalled();
  });

  it('offers retry when the history fails to load', async () => {
    reportsApi.list.mockRejectedValueOnce(new Error('Project not found'));
    renderReports(makeState());

    expect(await screen.findByText('Could not load generated reports')).toBeInTheDocument();
    reportsApi.list.mockResolvedValueOnce([REPORT_ROW]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Project Statistics')).toBeInTheDocument();
  });

  it('shows only the project statistics, not compliance audit or heat map tabs', async () => {
    renderReports(makeState());

    expect(await screen.findByText('v1')).toBeInTheDocument();
    expect(screen.getByText('Project & Venue')).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab', { name: /Compliance Audit/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Heat Map/ })).toBeNull();
    expect(screen.getByText('Compliance-Score Trend')).toBeInTheDocument();
  });
});
