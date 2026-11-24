import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import VersionHistoryModal from './VersionHistoryModal';
import SaveVersionModal from './SaveVersionModal';
import { projectApi } from '../../api/endpoints';
import authReducer from '../../store/authSlice';
import projectReducer from '../../store/projectSlice';

vi.mock('../../api/endpoints', () => ({
  projectApi: {
    list: vi.fn(),
    stats: vi.fn(),
    previewVersions: vi.fn(),
    createVersion: vi.fn(),
    restoreVersion: vi.fn(),
    exportVersions: vi.fn(),
  },
}));

const makeStore = () =>
  configureStore({
    reducer: { auth: authReducer, projects: projectReducer },
    preloadedState: {
      auth: { currentUser: { User_ID: 1, User_Tier: 'premium' } },
      projects: {
        projects: [{ Proj_ID: 7, Proj_Name: 'Grand Ballroom', Proj_Version: 3 }],
        currentProject: { Proj_ID: 7, Proj_Name: 'Grand Ballroom', Proj_Version: 3 },
        projectStats: {},
        placements: {},
        assets: [],
        venueTypes: [],
        loading: false,
        error: null,
      },
    },
  });

const sampleVersions = [
  { ProjV_ID: 1, ProjV_Version: 1, ProjV_SafetyCompliance: null, ProjV_Changes: 'Project created', ProjV_CreatedAt: '2026-10-01T10:00:00Z' },
  { ProjV_ID: 2, ProjV_Version: 2, ProjV_SafetyCompliance: 92, ProjV_Changes: 'Added 4 tables', ProjV_CreatedAt: '2026-10-02T10:00:00Z' },
  { ProjV_ID: 3, ProjV_Version: 3, ProjV_SafetyCompliance: 78, ProjV_Changes: 'Moved stage', ProjV_CreatedAt: '2026-10-03T10:00:00Z' },
];

describe('VersionHistoryModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectApi.stats.mockResolvedValue(sampleVersions);
    projectApi.list.mockResolvedValue([{ Proj_ID: 7, Proj_Name: 'Grand Ballroom', Proj_Version: 4 }]);
  });

  it('marks the latest version as Current and restores an earlier version after confirmation', async () => {
    const onRestored = vi.fn();
    projectApi.restoreVersion.mockResolvedValue({
      ProjV_ID: 4,
      ProjV_Version: 4,
      ProjV_SafetyCompliance: 92,
      ProjV_Changes: 'Restored from v2',
      ProjV_CreatedAt: '2026-10-04T10:00:00Z',
    });

    const store = makeStore();
    render(
      <Provider store={store}>
        <VersionHistoryModal
          project={{ Proj_ID: 7, Proj_Name: 'Grand Ballroom', Proj_Version: 3 }}
          onClose={vi.fn()}
          onRestored={onRestored}
        />
      </Provider>,
    );

    expect(await screen.findByText('Current')).toBeVisible();
    const restoreButtons = screen.getAllByRole('button', { name: 'Restore' });
    expect(restoreButtons).toHaveLength(2); // v1 and v2; v3 is Current

    fireEvent.click(restoreButtons[1]); // Restore v2
    expect(screen.getByRole('region', { name: 'Confirm restore' })).toHaveTextContent(/Restore v2\?/);

    fireEvent.click(screen.getByRole('button', { name: 'Restore v2' }));

    await waitFor(() => expect(projectApi.restoreVersion).toHaveBeenCalledWith(7, 2));
    await waitFor(() =>
      expect(onRestored).toHaveBeenCalledWith(
        expect.objectContaining({ ProjV_Version: 4 }),
        2,
      ),
    );
    expect(store.getState().projects.currentProject.Proj_Version).toBe(4);
  });

  it('surfaces an alert when restoring fails', async () => {
    projectApi.restoreVersion.mockRejectedValue(new Error('Snapshot unavailable'));
    const store = makeStore();
    render(
      <Provider store={store}>
        <VersionHistoryModal
          project={{ Proj_ID: 7, Proj_Name: 'Grand Ballroom', Proj_Version: 3 }}
          onClose={vi.fn()}
        />
      </Provider>,
    );

    await screen.findByText('Current');
    fireEvent.click(screen.getAllByRole('button', { name: 'Restore' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Restore v1' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Snapshot unavailable');
  });
});

describe('SaveVersionModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectApi.previewVersions.mockResolvedValue({
      version: 4,
      has_layout: true,
      changes: ['moved 1 asset'],
      metrics: { safety_score: 90, occupancy: 120 },
    });
  });

  it('keeps the Save Version title/CTA and explains auto-save vs version history', async () => {
    render(
      <SaveVersionModal
        projectId={7}
        projectName="Grand Ballroom"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Save Version' })).toBeVisible();
    expect(screen.getByText(/auto-saves continuously/i)).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Save Version' })).toBeEnabled();
  });
});
