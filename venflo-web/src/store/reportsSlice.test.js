import { describe, expect, it, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import reportsReducer, {
  clearReports,
  fetchReportsAsync,
  generateReportAsync,
} from './reportsSlice';
import { reportsApi } from '../api/endpoints';

vi.mock('../api/endpoints', () => ({
  reportsApi: {
    list: vi.fn(),
    generate: vi.fn(),
    download: vi.fn(),
  },
}));

const REPORT = {
  Rprt_ID: 5,
  Proj_ID: 2,
  Rprt_Type: 'Project Statistics',
  Rprt_Format: 'CSV',
  Rprt_FileURL: '/reports/5/download',
  Rprt_GeneratedAt: '2026-05-01T10:00:00Z',
  Rprt_SourceVersion: 3,
  Rprt_SourceRun: null,
  Rprt_Meta: { version_count: 3 },
};

function makeStore() {
  return configureStore({ reducer: { reports: reportsReducer } });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('reports slice', () => {
  it('fetch stores history per project', async () => {
    reportsApi.list.mockResolvedValue([REPORT]);
    const store = makeStore();

    await store.dispatch(fetchReportsAsync(2)).unwrap();

    expect(store.getState().reports.byProject[2].items).toEqual([REPORT]);
    expect(store.getState().reports.byProject[2].status).toBe('succeeded');
  });

  it('fetch failure keeps the error for retry UI', async () => {
    reportsApi.list.mockRejectedValue(new Error('Project not found'));
    const store = makeStore();

    await store.dispatch(fetchReportsAsync(2)).unwrap().catch(() => {});

    const entry = store.getState().reports.byProject[2];
    expect(entry.status).toBe('failed');
    expect(entry.error).toMatch(/Project not found/);
  });

  it('generation prepends the frozen report returned by the server', async () => {
    reportsApi.generate.mockResolvedValue(REPORT);
    const store = makeStore();

    await store.dispatch(generateReportAsync({
      projId: 2,
      body: { Rprt_Type: 'Project Statistics', Rprt_Format: 'CSV' },
    })).unwrap();

    const state = store.getState().reports;
    expect(state.generating).toBe(false);
    expect(state.byProject[2].items[0].Rprt_ID).toBe(5);
    expect(reportsApi.generate).toHaveBeenCalledWith(2, {
      Rprt_Type: 'Project Statistics',
      Rprt_Format: 'CSV',
    });
  });

  it('generation failure surfaces the server message', async () => {
    reportsApi.generate.mockRejectedValue(new Error('Premium subscription required.'));
    const store = makeStore();

    await store.dispatch(generateReportAsync({
      projId: 2,
      body: { Rprt_Type: 'Flow Analytics', Rprt_Format: 'PDF' },
    })).unwrap().catch(() => {});

    const state = store.getState().reports;
    expect(state.generating).toBe(false);
    expect(state.generateError).toMatch(/Premium/);
  });

  it('clearReports forgets one project only', async () => {
    reportsApi.list.mockResolvedValue([REPORT]);
    const store = makeStore();
    await store.dispatch(fetchReportsAsync(2)).unwrap();
    await store.dispatch(fetchReportsAsync(3)).unwrap();

    store.dispatch(clearReports(2));

    expect(store.getState().reports.byProject[2]).toBeUndefined();
    expect(store.getState().reports.byProject[3].items).toEqual([REPORT]);
  });
});
