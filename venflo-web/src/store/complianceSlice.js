import { createSlice } from '@reduxjs/toolkit';
import { mockFireCodeRules, mockViolations_p1, mockFireCodeArticles, mockComplianceChecklist } from '../data/mockData';

const initialState = {
  fireCodeRules: [...mockFireCodeRules],
  ruleVersionHistory: {
    fr1: [
      { version: 1, value: 0.81, updatedAt: '2026-06-20T08:00:00Z', updatedBy: 'u3' },
      { version: 2, value: 0.91, updatedAt: '2026-07-15T10:00:00Z', updatedBy: 'u3' },
    ],
    fr2: [
      { version: 1, value: 1.07, updatedAt: '2026-06-20T08:00:00Z', updatedBy: 'u3' },
      { version: 2, value: 1.2, updatedAt: '2026-07-15T10:00:00Z', updatedBy: 'u3' },
    ],
  },
  violations: { p1: [...mockViolations_p1] },
  kbArticles: [...mockFireCodeArticles],
  complianceChecklist: [...mockComplianceChecklist],
  pendingRuleChanges: null, // { ruleId, newValue, oldValue }
  nlpQueryHistory: [],
};

const complianceSlice = createSlice({
  name: 'compliance',
  initialState,
  reducers: {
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
    // Checklist
    toggleChecklistStage(state, action) {
      const stage = state.complianceChecklist[action.payload];
      if (stage) stage.completed = !stage.completed;
    },
    // NLP Query
    addNlpQuery(state, action) {
      const { query, response } = action.payload;
      state.nlpQueryHistory.push({ query, response, timestamp: new Date().toISOString() });
    },
  },
});

export const {
  stageRuleChange, commitRuleChange, rollbackRule, discardRuleChange,
  resolveViolation, togglePinArticle, toggleChecklistStage, addNlpQuery,
} = complianceSlice.actions;

export default complianceSlice.reducer;
