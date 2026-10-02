import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { reportsApi } from '../api/endpoints';

const initialState = {
  byProject: {},   // { [projectId]: { items, status, error } }
  generating: false,
  generateError: null,
};

export const fetchReportsAsync = createAsyncThunk(
  'reports/fetchReportsAsync',
  async (projId, { rejectWithValue }) => {
    try {
      return { projId, items: await reportsApi.list(projId) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const generateReportAsync = createAsyncThunk(
  'reports/generateReportAsync',
  async ({ projId, body }, { rejectWithValue }) => {
    try {
      return { projId, report: await reportsApi.generate(projId, body) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const reportsSlice = createSlice({
  name: 'reports',
  initialState,
  reducers: {
    clearReports(state, action) {
      delete state.byProject[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchReportsAsync.pending, (state, action) => {
        const key = action.meta.arg;
        state.byProject[key] = {
          ...(state.byProject[key] || { items: [] }),
          status: 'loading',
          error: null,
        };
      })
      .addCase(fetchReportsAsync.fulfilled, (state, action) => {
        const { projId, items } = action.payload;
        state.byProject[projId] = { items, status: 'succeeded', error: null };
      })
      .addCase(fetchReportsAsync.rejected, (state, action) => {
        const key = action.meta.arg;
        state.byProject[key] = {
          ...(state.byProject[key] || { items: [] }),
          status: 'failed',
          error: action.payload || 'Could not load reports.',
        };
      })
      .addCase(generateReportAsync.pending, (state) => {
        state.generating = true;
        state.generateError = null;
      })
      .addCase(generateReportAsync.fulfilled, (state, action) => {
        const { projId, report } = action.payload;
        const current = state.byProject[projId] || { items: [], status: 'succeeded', error: null };
        state.generating = false;
        state.byProject[projId] = {
          ...current,
          items: [report, ...current.items],
          status: 'succeeded',
          error: null,
        };
      })
      .addCase(generateReportAsync.rejected, (state, action) => {
        state.generating = false;
        state.generateError = action.payload || 'Could not generate the report.';
      });
  },
});

export const { clearReports } = reportsSlice.actions;
export default reportsSlice.reducer;
