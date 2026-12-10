import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { complianceApi } from '../api/endpoints';
import type { ComplianceCheckSummary, FireCodeRuleOut, ViolationOut } from '../api/types';
import { updateProject } from './projectSlice';

interface ComplianceState {
  violationsByProject: Record<number, ViolationOut[]>;
  lastCheckByProject: Record<number, ComplianceCheckSummary>;
  /** Rules are fetched once and cached — every screen resolves Frcode_ID against this. */
  rules: FireCodeRuleOut[];
  rulesStatus: 'idle' | 'loading' | 'succeeded' | 'failed';
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: ComplianceState = {
  violationsByProject: {},
  lastCheckByProject: {},
  rules: [],
  rulesStatus: 'idle',
  status: 'idle',
  error: null,
};

export const fetchViolations = createAsyncThunk(
  'compliance/fetchViolations',
  async (projId: number, { rejectWithValue }) => {
    try {
      const violations = await complianceApi.listViolations(projId);
      return { projId, violations };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const runCheck = createAsyncThunk('compliance/runCheck', async (projId: number, { rejectWithValue }) => {
  try {
    const result = await complianceApi.runCheck(projId);
    return { projId, ...result };
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const fetchRules = createAsyncThunk(
  'compliance/fetchRules',
  async (opts: { force?: boolean } | undefined, { getState, rejectWithValue }) => {
    const state = getState() as { compliance: ComplianceState };
    if (!opts?.force && state.compliance.rules.length > 0) return state.compliance.rules;
    try {
      return await complianceApi.listRules();
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const resolveViolationAsync = createAsyncThunk(
  'compliance/resolveViolationAsync',
  async (violationId: number, { rejectWithValue }) => {
    try {
      return await complianceApi.resolveViolation(violationId);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const acknowledgeViolationAsync = createAsyncThunk(
  'compliance/acknowledgeViolationAsync',
  async ({ violationId, acknowledged = true }: { violationId: number; acknowledged?: boolean }, { rejectWithValue }) => {
    try {
      return await complianceApi.acknowledgeViolation(violationId, acknowledged);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

const complianceSlice = createSlice({
  name: 'compliance',
  initialState,
  reducers: {
    /** Used after auto-resolve apply/undo, where the server returns a fresh summary. */
    setCheckSummary(state, action: PayloadAction<{ projId: number; summary: ComplianceCheckSummary }>) {
      state.lastCheckByProject[action.payload.projId] = action.payload.summary;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(updateProject.fulfilled, (state, action) => {
        delete state.lastCheckByProject[action.payload.Proj_ID];
      })
      .addCase(fetchViolations.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchViolations.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.violationsByProject[action.payload.projId] = action.payload.violations;
      })
      .addCase(fetchViolations.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || 'Failed to load violations';
      })
      .addCase(runCheck.fulfilled, (state, action) => {
        state.violationsByProject[action.payload.projId] = action.payload.violations;
        state.lastCheckByProject[action.payload.projId] = action.payload.summary;
      })
      .addCase(resolveViolationAsync.fulfilled, (state, action: PayloadAction<ViolationOut>) => {
        const list = state.violationsByProject[action.payload.Proj_ID];
        if (!list) return;
        const index = list.findIndex((v) => v.Vltn_ID === action.payload.Vltn_ID);
        if (index !== -1) list[index] = action.payload;
      })
      .addCase(acknowledgeViolationAsync.fulfilled, (state, action: PayloadAction<ViolationOut>) => {
        const list = state.violationsByProject[action.payload.Proj_ID];
        if (!list) return;
        const index = list.findIndex((v) => v.Vltn_ID === action.payload.Vltn_ID);
        if (index !== -1) list[index] = action.payload;
      })
      .addCase(fetchRules.fulfilled, (state, action: PayloadAction<FireCodeRuleOut[]>) => {
        state.rulesStatus = 'succeeded';
        state.rules = action.payload;
      })
      .addCase(fetchRules.pending, (state) => {
        state.rulesStatus = 'loading';
      })
      .addCase(fetchRules.rejected, (state) => {
        state.rulesStatus = 'failed';
      });
  },
});

export const { setCheckSummary } = complianceSlice.actions;
export default complianceSlice.reducer;
