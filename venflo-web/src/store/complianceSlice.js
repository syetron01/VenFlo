import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { complianceApi, kbApi } from '../api/endpoints';

const initialState = {
  fireCodeRules: [],   // hydrated by fetchRules
  // Keyed by Frcode_ID (integer) to match the API. The previous seed was keyed
  // by 'fr1'/'fr2' strings, so it could never match a real rule and the
  // rollback dialog always looked at the wrong record.
  ruleVersionHistory: {},
  violations: {},      // hydrated by fetchViolations, keyed by project id
  kbArticles: [],      // hydrated by fetchArticles
  guidelineStages: [], // hydrated by fetchGuidelines
  guidelineProjectId: null,
  occupancyFactors: [], // hydrated by fetchOccupancyFactors (derived from live rules)
  pendingRuleChanges: null, // { ruleId, newValue, oldValue }
  checkSummary: {}, // keyed by project id — latest engine run summary
  checkedLayout: {}, // keyed by project id — { key, at } of last completed check
  status: 'idle',
  error: null,
};

/* ---------- Normalizers: API shape → frontend shape ---------- */

function normalizeRule(apiRule) {
  return {
    ...apiRule,
    Frcode_CurrentValue: apiRule.Frcode_Value,
    Frcode_LastUpdated: apiRule.Frcode_UpdatedAt,
  };
}

function normalizeViolation(apiViolation) {
  return {
    ...apiViolation,
    CmpV_ID: apiViolation.Vltn_ID,
    CmpV_ProjID: apiViolation.Proj_ID,
    CmpV_FrcodeID: apiViolation.Frcode_ID,
    CmpV_X: apiViolation.Vltn_X,
    CmpV_Y: apiViolation.Vltn_Y,
    CmpV_Severity: apiViolation.Vltn_Severity,
    CmpV_Message: apiViolation.Vltn_Description,
    CmpV_Resolved: apiViolation.Vltn_ResolvedFlag,
    CmpV_Fingerprint: apiViolation.Vltn_Fingerprint ?? null,
    CmpV_Acknowledged: Boolean(apiViolation.Vltn_AcknowledgedFlag),
    CmpV_DetectedAt: apiViolation.Vltn_DetectedAt,
  };
}

function normalizeArticle(apiArticle) {
  return {
    id: apiArticle.FrcA_ID,
    // The rule this article explains. Lets a citation tagged only with a rule
    // id find its provision without guessing from titles.
    ruleId: apiArticle.Frcode_ID ?? null,
    chapter: apiArticle.FrcA_Chapter,
    section: apiArticle.FrcA_Section,
    title: apiArticle.FrcA_Title,
    plainText: apiArticle.FrcA_PlainText,
    compliance: apiArticle.FrcA_Compliance,
    ruleTag: apiArticle.FrcA_RuleTag,
    isPinned: apiArticle.FrcA_IsPinned,
    // `metric` is the join to a compliance-check result, so the library can
    // show the planner's own verdict beside the requirement. Null means the
    // article is narrative and the step is manual.
    metric: apiArticle.FrcA_Metric ?? null,
    why: apiArticle.FrcA_Why ?? null,
    howChecked: apiArticle.FrcA_HowChecked ?? null,
    verification: apiArticle.FrcA_Verification ?? 'reference',
    sourceUrl: apiArticle.FrcA_SourceUrl ?? null,
    order: apiArticle.FrcA_Order ?? 100,
    // Threshold in force right now, read off the linked rule rather than
    // retyped into the article body.
    threshold: apiArticle.FrcA_Threshold ?? null,
    thresholdUnit: apiArticle.FrcA_ThresholdUnit ?? null,
    thresholdOperator: apiArticle.FrcA_ThresholdOperator ?? null,
    ruleVersion: apiArticle.FrcA_RuleVersion ?? null,
  };
}

function normalizeGuidelineStage(apiStage) {
  return {
    id: apiStage.CmpG_ID,
    stage: apiStage.CmpG_Stage,
    description: apiStage.CmpG_Description,
    status: apiStage.CmpG_Status,
    items: (apiStage.items || []).map((item) => ({
      text: item.CmpI_Text,
      done: item.CmpI_Done,
      itemId: item.CmpI_ID,
      detail: item.CmpI_Detail ?? null,
      owner: item.CmpI_Owner ?? null,
      articleId: item.FrcA_ID ?? null,
      articleTitle: item.FrcA_Title ?? null,
    })),
  };
}

/* ---------- Async thunks (real API) ---------- */

export const fetchRules = createAsyncThunk(
  'compliance/fetchRules',
  async (_, { rejectWithValue }) => {
    try {
      const rules = await complianceApi.listRules();
      return rules.map(normalizeRule);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchViolations = createAsyncThunk(
  'compliance/fetchViolations',
  async (projId, { rejectWithValue }) => {
    try {
      const violations = await complianceApi.listViolations(projId);
      return { projId, violations: violations.map(normalizeViolation) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const resolveViolationAsync = createAsyncThunk(
  'compliance/resolveViolationAsync',
  async (violationId, { rejectWithValue }) => {
    try {
      return await complianceApi.resolveViolation(violationId);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const acknowledgeViolationAsync = createAsyncThunk(
  'compliance/acknowledgeViolationAsync',
  async ({ violationId, acknowledged = true }, { rejectWithValue }) => {
    try {
      return await complianceApi.acknowledgeViolation(violationId, acknowledged);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const runCheckAsync = createAsyncThunk(
  'compliance/runCheckAsync',
  async (projId, { rejectWithValue }) => {
    try {
      const data = await complianceApi.runCheck(projId);
      return {
        projId,
        violations: (data.violations || []).map(normalizeViolation),
        summary: data.summary || null,
      };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const nlpQueryAsync = createAsyncThunk(
  'compliance/nlpQueryAsync',
  async ({ projId, query, history = [] }, { rejectWithValue }) => {
    try {
      const data = await complianceApi.nlpQuery(projId, query, history);
      return {
        query,
        response: data.response,
        answerSource: data.answer_source || 'rules',
        citations: data.citations || [],
        checkedMeasurements: data.checked_measurements || [],
        followUps: data.follow_ups || [],
      };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchArticles = createAsyncThunk(
  'compliance/fetchArticles',
  async (_, { rejectWithValue }) => {
    try {
      const articles = await kbApi.listArticles();
      return articles.map(normalizeArticle);
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const togglePinAsync = createAsyncThunk(
  'compliance/togglePinAsync',
  async (articleId, { rejectWithValue }) => {
    try {
      const article = await kbApi.togglePin(articleId);
      return { articleId, isPinned: article.FrcA_IsPinned };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchOccupancyFactors = createAsyncThunk(
  'compliance/fetchOccupancyFactors',
  async (_, { rejectWithValue }) => {
    try {
      return await kbApi.listOccupancyFactors();
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchGuidelines = createAsyncThunk(
  'compliance/fetchGuidelines',
  async (projId = null, { rejectWithValue }) => {
    try {
      const stages = await kbApi.listGuidelines(projId);
      return { projId: projId ?? null, stages: stages.map(normalizeGuidelineStage) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const toggleGuidelineItemAsync = createAsyncThunk(
  'compliance/toggleGuidelineItemAsync',
  async ({ stageId, itemId, projId = null }, { rejectWithValue }) => {
    try {
      const item = await kbApi.toggleGuidelineItem(stageId, itemId, projId);
      return { stageId, itemId, projId: projId ?? null, done: item.CmpI_Done };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const complianceSlice = createSlice({
  name: 'compliance',
  initialState,
  reducers: {
    setCheckedLayout(state, action) {
      const { projId, key, at } = action.payload;
      state.checkedLayout ||= {};
      state.checkedLayout[projId] = { key, at };
    },
    setCheckSummary(state, action) {
      const { projId, summary } = action.payload;
      if (summary) {
        state.checkSummary[projId] = summary;
      }
    },
    // Fire Code Rules
    stageRuleChange(state, action) {
      const { ruleId, newValue } = action.payload;
      const rule = state.fireCodeRules.find((r) => r.Frcode_ID === ruleId);
      if (rule) {
        state.pendingRuleChanges = { ruleId, newValue, oldValue: rule.Frcode_CurrentValue };
      }
    },
    commitRuleChange(state) {
      if (state.pendingRuleChanges) {
        const { ruleId, newValue } = state.pendingRuleChanges;
        const rule = state.fireCodeRules.find((r) => r.Frcode_ID === ruleId);
        if (rule) {
          rule.Frcode_CurrentValue = newValue;
          rule.Frcode_Version += 1;
          rule.Frcode_LastUpdated = new Date().toISOString();
          if (!state.ruleVersionHistory[ruleId]) state.ruleVersionHistory[ruleId] = [];
          state.ruleVersionHistory[ruleId].push({
            version: rule.Frcode_Version,
            value: newValue,
            updatedAt: new Date().toISOString(),
            updatedBy: 'u3',
          });
        }
        state.pendingRuleChanges = null;
      }
    },
    rollbackRule(state, action) {
      const { ruleId } = action.payload;
      const history = state.ruleVersionHistory[ruleId];
      if (history && history.length > 1) {
        history.pop();
        const prev = history[history.length - 1];
        const rule = state.fireCodeRules.find((r) => r.Frcode_ID === ruleId);
        if (rule) {
          rule.Frcode_CurrentValue = prev.value;
          rule.Frcode_Version = prev.version;
          rule.Frcode_LastUpdated = new Date().toISOString();
        }
      }
    },
    discardRuleChange(state) {
      state.pendingRuleChanges = null;
    },
    // Violations
    resolveViolation(state, action) {
      const { projectId, violationId } = action.payload;
      const list = state.violations[projectId];
      if (list) {
        const v = list.find((v) => v.CmpV_ID === violationId);
        if (v) v.CmpV_Resolved = true;
      }
    },
    // KB Articles
    togglePinArticle(state, action) {
      const article = state.kbArticles.find((a) => a.id === action.payload);
      if (article) article.isPinned = !article.isPinned;
    },
    // Guideline Stages
    toggleGuidelineItem(state, action) {
      const { stageId, itemIndex } = action.payload;
      const stage = state.guidelineStages.find((s) => s.id === stageId);
      if (stage && stage.items[itemIndex]) {
        stage.items[itemIndex].done = !stage.items[itemIndex].done;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      // fetchRules
      .addCase(fetchRules.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchRules.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.fireCodeRules = action.payload;
      })
      .addCase(fetchRules.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load fire code rules';
      })
      // fetchViolations
      .addCase(fetchViolations.fulfilled, (state, action) => {
        state.violations[action.payload.projId] = action.payload.violations;
      })
      // resolveViolationAsync
      .addCase(resolveViolationAsync.fulfilled, (state, action) => {
        const v = action.payload;
        const list = state.violations[v.Proj_ID];
        if (list) {
          const item = list.find((x) => x.CmpV_ID === v.Vltn_ID);
          if (item) item.CmpV_Resolved = true;
        }
        if (v.Proj_SafetyScore !== undefined && state.checkSummary[v.Proj_ID]) {
          state.checkSummary[v.Proj_ID].score = v.Proj_SafetyScore;
        }
      })
      // acknowledgeViolationAsync
      .addCase(acknowledgeViolationAsync.fulfilled, (state, action) => {
        const v = action.payload;
        const list = state.violations[v.Proj_ID];
        if (list) {
          const item = list.find((x) => x.CmpV_ID === v.Vltn_ID);
          if (item) {
            item.CmpV_Acknowledged = Boolean(v.Vltn_AcknowledgedFlag);
            if (v.Vltn_Fingerprint !== undefined) item.CmpV_Fingerprint = v.Vltn_Fingerprint;
          }
        }
      })
      // runCheckAsync
      .addCase(runCheckAsync.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(runCheckAsync.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.violations[action.payload.projId] = action.payload.violations;
        if (action.payload.summary) {
          state.checkSummary[action.payload.projId] = action.payload.summary;
        }
      })
      .addCase(runCheckAsync.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to run compliance check';
      })
      // fetchArticles
      .addCase(fetchArticles.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchArticles.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.kbArticles = action.payload;
      })
      .addCase(fetchArticles.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load KB articles';
      })
      // togglePinAsync
      .addCase(togglePinAsync.fulfilled, (state, action) => {
        const { articleId, isPinned } = action.payload;
        const article = state.kbArticles.find((a) => a.id === articleId);
        if (article) article.isPinned = isPinned;
      })
      // fetchOccupancyFactors
      .addCase(fetchOccupancyFactors.fulfilled, (state, action) => {
        state.occupancyFactors = action.payload;
      })
      // fetchGuidelines
      .addCase(fetchGuidelines.fulfilled, (state, action) => {
        state.guidelineStages = action.payload.stages;
        state.guidelineProjectId = action.payload.projId;
      })
      .addCase(fetchGuidelines.rejected, (state, action) => {
        state.error = action.payload || 'Failed to load compliance guidelines';
      })
      // toggleGuidelineItemAsync
      .addCase(toggleGuidelineItemAsync.fulfilled, (state, action) => {
        const { stageId, itemId, done } = action.payload;
        const stage = state.guidelineStages.find((s) => s.id === stageId);
        if (stage) {
          const item = stage.items.find((i) => i.itemId === itemId);
          if (item) item.done = done;
          // Mirror the server's rollup so the stage chip moves with the tick
          // instead of waiting for the next full fetch.
          const total = stage.items.length;
          const doneCount = stage.items.filter((i) => i.done).length;
          stage.status = total === 0 ? 'todo' : doneCount === total ? 'complete' : doneCount ? 'progress' : 'todo';
        }
      });
  },
});

export const {
  setCheckedLayout, setCheckSummary,
  stageRuleChange, commitRuleChange, rollbackRule, discardRuleChange,
  resolveViolation, togglePinArticle, toggleGuidelineItem,
} = complianceSlice.actions;

export default complianceSlice.reducer;
