import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { reportsApi } from '../api/endpoints';
import type { ReportCreate, ReportOut } from '../api/types';

interface ReportsState {
  reportsByProject: Record<number, ReportOut[]>;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
  generating: boolean;
  generateError: string | null;
}

const initialState: ReportsState = {
  reportsByProject: {},
  status: 'idle',
  error: null,
  generating: false,
  generateError: null,
};

export const fetchReports = createAsyncThunk('reports/fetchReports', async (projId: number, { rejectWithValue }) => {
  try {
    const reports = await reportsApi.list(projId);
    return { projId, reports };
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

/** Premium, synchronous: freezes a new report and prepends it to the history. */
export const generateReport = createAsyncThunk(
  'reports/generateReport',
  async (params: { projectId: number; body: ReportCreate }, { rejectWithValue }) => {
    try {
      const report = await reportsApi.generate(params.projectId, params.body);
      return { projectId: params.projectId, report };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

const reportsSlice = createSlice({
  name: 'reports',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchReports.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchReports.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.reportsByProject[action.payload.projId] = action.payload.reports;
      })
      .addCase(fetchReports.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load generated reports';
      })
      .addCase(generateReport.pending, (state) => {
        state.generating = true;
        state.generateError = null;
      })
      .addCase(generateReport.fulfilled, (state, action) => {
        const { projectId, report } = action.payload;
        state.generating = false;
        const current = state.reportsByProject[projectId] || [];
        state.reportsByProject[projectId] = [report, ...current];
        state.status = 'succeeded';
      })
      .addCase(generateReport.rejected, (state, action) => {
        state.generating = false;
        state.generateError = (action.payload as string) || 'Could not generate the report';
      });
  },
});

export default reportsSlice.reducer;
