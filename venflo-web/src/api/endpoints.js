/**
 * API endpoints — grouped by domain.
 * All functions return parsed JSON; errors throw with server detail.
 */

import { apiFetch, apiDownload, apiFetchProgress } from './client';
import { PLATFORM_HEALTH_CLIENT_TIMEOUT_MS } from '../utils/platformHealth';

// ================================================================
// AUTH
// ================================================================
export const authApi = {
  devLogin: (email, password) =>
    apiFetch('/auth/dev-login', { method: 'POST', body: { email, password } }),

  verify2FA: ({ challengeToken, code }) =>
    apiFetch('/auth/2fa/verify', {
      method: 'POST',
      body: { challenge_token: challengeToken, code },
    }),

  twoFactorInfo: () => apiFetch('/auth/2fa/info'),

  twoFactorStatus: () => apiFetch('/auth/2fa/status'),

  setup2FA: () => apiFetch('/auth/2fa/setup', { method: 'POST' }),

  confirm2FA: (code) => apiFetch('/auth/2fa/confirm', { method: 'POST', body: { code } }),

  disable2FA: (code) => apiFetch('/auth/2fa/disable', { method: 'POST', body: { code } }),

  changeAdminPassword: (data) =>
    apiFetch('/auth/admin/change-password', { method: 'POST', body: data }),

  config: () => apiFetch('/auth/config'),

  login: ({ idToken, firebaseUid } = {}) =>
    apiFetch('/auth/login', {
      method: 'POST',
      body: { id_token: idToken ?? null, firebase_uid: firebaseUid ?? null },
    }),

  blockStatus: (email) =>
    apiFetch('/auth/block-status', { method: 'POST', body: { email } }),



  register: ({ firstName, lastName, email, firebase_uid, idToken, termsVersion }) =>
    apiFetch('/auth/register', {
      method: 'POST',
      body: {
        firebase_uid: firebase_uid ?? null,
        id_token: idToken ?? null,
        first_name: firstName,
        last_name: lastName,
        email,
        terms_version: termsVersion ?? null,
      },
    }),

  getMe: () => apiFetch('/auth/me'),

  updateProfile: (data) => apiFetch('/auth/me', { method: 'PUT', body: data }),

  updatePreferences: (data) => apiFetch('/auth/me/preferences', { method: 'PUT', body: data }),

  // Dev-only self-service upgrade; the backend refuses it when ENV=production
  // because there is no billing step behind it yet.
  upgradeTier: () => apiFetch('/auth/me/upgrade-tier', { method: 'POST' }),

  listSessions: () => apiFetch('/auth/me/sessions'),

  revokeSessions: () => apiFetch('/auth/me/sessions', { method: 'DELETE' }),
};

// ================================================================
// PROJECTS
// ================================================================
export const projectApi = {
  list: (params = {}) => {
    const q = new URLSearchParams();
    if (params.status) q.set('status', params.status);
    if (params.search) q.set('search', params.search);
    if (params.page) q.set('page', params.page);
    if (params.limit) q.set('limit', params.limit);
    const qs = q.toString();
    return apiFetch(`/projects${qs ? `?${qs}` : ''}`);
  },

  get: (id) => apiFetch(`/projects/${id}`),

  create: (data) => apiFetch('/projects', { method: 'POST', body: data }),

  update: (id, data) => apiFetch(`/projects/${id}`, { method: 'PUT', body: data }),

  remove: (id) => apiFetch(`/projects/${id}`, { method: 'DELETE' }),

  duplicate: (id) => apiFetch(`/projects/${id}/duplicate`, { method: 'POST' }),

  stats: (id) => apiFetch(`/projects/${id}/stats`),

  // Version history (Module 2). Preview powers the save dialog.
  previewVersions: (id) => apiFetch(`/projects/${id}/versions/preview`),

  restoreVersion: (id, versionNum) =>
    apiFetch(`/projects/${id}/versions/${versionNum}/restore`, { method: 'POST' }),

  createVersion: (id, note) =>
    apiFetch(`/projects/${id}/versions`, { method: 'POST', body: { note: note || null } }),
};

// ================================================================
// CANVAS (assets, venue types, placements)
// ================================================================
export const canvasApi = {
  previewStructure: (id, body) => apiFetch(`/canvas/projects/${id}/structure/preview`, { method: 'POST', body }),
  previewVenueStructure: (body) => apiFetch('/canvas/venue-types/structure/preview', { method: 'POST', body }),
  prepareArtwork: (payload) => apiFetch('/canvas/artwork', { method: 'POST', body: payload }),

  listAssets: (category) =>
    apiFetch(`/canvas/assets${category ? `?category=${encodeURIComponent(category)}` : ''}`),

  createAsset: (data) => apiFetch('/canvas/assets', { method: 'POST', body: data }),

  updateAsset: (id, data) => apiFetch(`/canvas/assets/${id}`, { method: 'PUT', body: data }),

  deleteAsset: (id) => apiFetch(`/canvas/assets/${id}`, { method: 'DELETE' }),

  listVenueTypes: () => apiFetch('/canvas/venue-types'),

  createVenueType: (data) => apiFetch('/canvas/venue-types', { method: 'POST', body: data }),

  duplicateVenueType: (id) => apiFetch(`/canvas/venue-types/${id}/duplicate`, { method: 'POST' }),

  updateVenueType: (id, data) => apiFetch(`/canvas/venue-types/${id}`, { method: 'PUT', body: data }),

  deleteVenueType: (id) => apiFetch(`/canvas/venue-types/${id}`, { method: 'DELETE' }),

  listPlacements: (projId) => apiFetch(`/canvas/projects/${projId}/placements`),

  addPlacement: (projId, data) =>
    apiFetch(`/canvas/projects/${projId}/placements`, { method: 'POST', body: data }),

  addPlacementsBatch: (projId, placements) =>
    apiFetch(`/canvas/projects/${projId}/placements/batch`, { method: 'POST', body: { placements } }),

  updatePlacement: (projId, placementId, data) =>
    apiFetch(`/canvas/projects/${projId}/placements/${placementId}`, { method: 'PUT', body: data }),

  removePlacement: (projId, placementId) =>
    apiFetch(`/canvas/projects/${projId}/placements/${placementId}`, { method: 'DELETE' }),

  removePlacementsBatch: (projId, placementIds) =>
    apiFetch(`/canvas/projects/${projId}/placements/batch-delete`, { method: 'POST', body: { placement_ids: placementIds } }),

  clearPlacements: (projId) => apiFetch(`/canvas/projects/${projId}/placements`, { method: 'DELETE' }),

  // Default arranges what is on the canvas; `generate` asks the solver to
  // synthesise a layout from the headcount instead (Dashboard create flow).
  // `preview=true` returns proposed moves without saving to DB.
  // `apply=true` commits the previewed positions after verifying fingerprint.
  autoArrange: (projId, { generate = false, preview = false, apply = false, body = null } = {}) => {
    const params = new URLSearchParams();
    if (generate) params.append('generate', 'true');
    if (preview) params.append('preview', 'true');
    if (apply) params.append('apply', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    // apiFetch serialises `body`; stringifying here sent a JSON string, which
    // FastAPI rejected against `body: dict` ("Input should be a valid dictionary").
    return apiFetch(`/canvas/projects/${projId}/auto-arrange${qs}`, {
      method: 'POST',
      body: body ?? undefined,
    });
  },
};

// ================================================================
// COMPLIANCE
// ================================================================
export const complianceApi = {
  listRules: (activeOnly = true) =>
    apiFetch(activeOnly ? '/compliance/rules' : '/compliance/rules?active_only=false'),

  // Occupancy classifications with their live load factors. Served by the API
  // rather than hardcoded, so the list can never offer a classification the
  // rule engine has no factor for.
  listOccupancyClasses: () => apiFetch('/compliance/occupancy-classes'),

  listViolations: (projId) => apiFetch(`/compliance/projects/${projId}/violations`),

  resolveViolation: (violationId) =>
    apiFetch(`/compliance/violations/${violationId}/resolve`, { method: 'PATCH' }),

  acknowledgeViolation: (violationId, acknowledged = true) =>
    apiFetch(`/compliance/violations/${violationId}/acknowledge`, {
      method: 'PATCH',
      body: { acknowledged },
    }),

  runCheck: (projId) => apiFetch(`/compliance/projects/${projId}/check`, { method: 'POST' }),

  // Auto-resolve is a three-step contract on purpose: preview writes nothing,
  // apply recomputes the plan server-side, and undo reverses it exactly.
  // `include` selects which planned actions to score / apply. Omitted on the
  // first call so the server decides the default (layout changes only).
  previewAutoResolve: (projId, include) =>
    apiFetch(`/compliance/projects/${projId}/auto-resolve/preview`, {
      method: 'POST', body: include ? { include } : {},
    }),

  applyAutoResolve: (projId, include) =>
    apiFetch(`/compliance/projects/${projId}/auto-resolve/apply`, {
      method: 'POST', body: { include },
    }),

  undoAutoResolve: (projId, undo) =>
    apiFetch(`/compliance/projects/${projId}/auto-resolve/undo`, { method: 'POST', body: { undo } }),

  nlpQuery: (projId, query, history = []) =>
    apiFetch(`/compliance/projects/${projId}/nlp-query`, {
      method: 'POST',
      body: { query, history },
    }),

  // Streams a PDF attachment — must not go through apiFetch (JSON).
  exportAudit: (projId) => apiDownload(`/compliance/projects/${projId}/audit`, 'Preliminary-RA9514-Report.pdf'),
};

// ================================================================
// AI VENUE CAPTURE (4-corner photo → 2D floor plan)
// ================================================================
export const captureApi = {
  listReferences: () => apiFetch('/capture/references'),

  get: (projId) => apiFetch(`/capture/projects/${projId}`),

  reset: (projId) => apiFetch(`/capture/projects/${projId}/session`, { method: 'POST' }),

  // Gemini finds a known-size object (door, table) in the uploaded photos and
  // OpenCV measures its pixel span; the planner confirms the real length.
  detectReference: (projId, onProgress) =>
    apiFetchProgress(`/capture/projects/${projId}/calibration/detect`, onProgress),

  // For venues with nothing of known size in shot: the model estimates one
  // reference length and says what standard it is judging against.
  estimateReference: (projId, onProgress) =>
    apiFetchProgress(`/capture/projects/${projId}/calibration/estimate`, onProgress),

  setCalibration: (projId, body) =>
    apiFetch(`/capture/projects/${projId}/calibration`, { method: 'PUT', body }),

  // apiFetch passes FormData through untouched and leaves Content-Type to the
  // browser, so multipart works without a second client.
  uploadPhoto: (projId, corner, file, method) => {
    const form = new FormData();
    form.append('file', file);
    if (method) form.append('method', method);
    return apiFetch(`/capture/projects/${projId}/photos/${corner}`, {
      method: 'POST', body: form,
    });
  },

  deletePhoto: (projId, corner) =>
    apiFetch(`/capture/projects/${projId}/photos/${corner}`, { method: 'DELETE' }),

  // Manual twin of segmentation: the planner traces the wall's corners when
  // the model is unreachable. Polygon is [y, x] normalised 0-1000; pass null
  // to clear a trace.
  traceWall: (projId, corner, polygon, measurement, confirmed) =>
    apiFetch(`/capture/projects/${projId}/walls/${corner}`, {
      method: 'PUT',
      body: confirmed === undefined
        ? { polygon, measurement }
        : { polygon, measurement, confirmed },
    }),

  detectWalls: (projId, onProgress) =>
    apiFetchProgress(`/capture/projects/${projId}/walls/detect`, onProgress),

  saveWalls: (projId, walls) =>
    apiFetch(`/capture/projects/${projId}/walls`, {
      method: 'PUT', body: { walls },
    }),

  generate: (projId, onProgress, dimensions) =>
    apiFetchProgress(`/capture/projects/${projId}/generate`, onProgress, dimensions),

  apply: (projId) => apiFetch(`/capture/projects/${projId}/apply`, { method: 'POST' }),
  chooseSource: (projId, kind, discard = false) => apiFetch(`/capture/projects/${projId}/source`, {
    method: 'PUT', body: { kind, discard },
  }),
};

export const blueprintApi = {
  upload: (id, file, revision, sourceKind = 'auto') => {
    const body = new FormData();
    body.append('file', file); body.append('revision', String(revision)); body.append('source_kind', sourceKind);
    return apiFetch(`/capture/projects/${id}/blueprint/image`, { method: 'POST', body });
  },
  prepare: (id, body) => apiFetch(`/capture/projects/${id}/blueprint/prepare`, { method: 'PUT', body }),
  analyze: (id, revision) => apiFetch(`/capture/projects/${id}/blueprint/analyze`, { method: 'POST', body: { revision } }),
  save: (id, body) => apiFetch(`/capture/projects/${id}/blueprint/draft`, { method: 'PUT', body }),
  generate: (id, revision) => apiFetch(`/capture/projects/${id}/blueprint/generate`, { method: 'POST', body: { revision } }),
  apply: (id, revision, approve = true, reviewConfirmed = true, applyAssets = true) => apiFetch(`/capture/projects/${id}/blueprint/apply`, { method: 'POST', body: { revision, approve, review_confirmed: reviewConfirmed, apply_assets: applyAssets } }),
};

// ================================================================
// LAYOUT ASSISTANT (chat over the heuristic constraint solver)
// ================================================================
export const assistantApi = {
  // Geometry, current layout, engine verdict and starter prompts for the panel.
  // `screen` is the workflow screen the planner is looking at. It never changes
  // what the assistant is allowed to do — only which starter prompts come back.
  context: (projId, screen) => apiFetch(
    `/assistant/projects/${projId}/context${screen ? `?screen=${encodeURIComponent(screen)}` : ''}`),

  // `focus` is the point the planner clicked on the plan, in metres — the only
  // coordinate the assistant ever receives, and it comes from the planner.
  // `previous` is the last turn's parsed command, so "add two more" knows what
  // "more" means; the server keeps no session of its own.
  chat: (projId, {
    message, history = [], focus = null, previous = null, screen = null,
    preview = false, approve, proposal_id, layout_fingerprint, selected_placement_id,
  }) => {
    const body = { message, history, focus, previous, screen, preview };
    if (approve !== undefined) body.approve = approve;
    if (proposal_id !== undefined) body.proposal_id = proposal_id;
    if (layout_fingerprint !== undefined) body.layout_fingerprint = layout_fingerprint;
    if (selected_placement_id !== undefined) body.selected_placement_id = selected_placement_id;
    return apiFetch(`/assistant/projects/${projId}/chat`, {
      method: 'POST', body,
    });
  },

  // Reverses one turn using the inverse the server handed back with it.
  undo: (projId, undo) =>
    apiFetch(`/assistant/projects/${projId}/undo`, { method: 'POST', body: { undo } }),

  // Clears the persisted planning session for a fresh conversation.
  resetSession: (projId) =>
    apiFetch(`/assistant/projects/${projId}/session`, { method: 'DELETE' }),

  // Generates an initial compliant layout from a multi-paragraph creation brief.
  generateFromBrief: (projId, payload) =>
    apiFetch(`/assistant/projects/${projId}/generate-from-brief`, {
      method: 'POST',
      body: payload,
    }),
};

// ================================================================
// KNOWLEDGE BASE
// ================================================================
export const kbApi = {
  listArticles: (params = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.chapter) q.set('chapter', params.chapter);
    const qs = q.toString();
    return apiFetch(`/kb/articles${qs ? `?${qs}` : ''}`);
  },

  togglePin: (articleId) => apiFetch(`/kb/articles/${articleId}/pin`, { method: 'PUT' }),

  // Occupant-load quick reference, derived server-side from the rules in force
  // so the table cannot disagree with the engine that reads them.
  listOccupancyFactors: () => apiFetch('/kb/occupancy-factors'),

  listGuidelines: (projId = null) =>
    apiFetch(projId != null ? `/kb/guidelines?proj_id=${encodeURIComponent(projId)}` : '/kb/guidelines'),

  toggleGuidelineItem: (stageId, itemId, projId = null) =>
    apiFetch(
      `/kb/guidelines/${stageId}/items/${itemId}${projId != null ? `?proj_id=${encodeURIComponent(projId)}` : ''}`,
      { method: 'PATCH' }
    ),

  downloadGuidelinesPdf: (projId = null, fallbackName = 'venflo-compliance-checklist.pdf') =>
    apiDownload(
      `/kb/guidelines/export${projId != null ? `?proj_id=${encodeURIComponent(projId)}` : ''}`,
      fallbackName
    ),
};

// ================================================================
// NOTIFICATIONS
// ================================================================
export const notificationApi = {
  list: () => apiFetch('/notifications'),

  markRead: (id) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH' }),

  markAllRead: () => apiFetch('/notifications/read-all', { method: 'PATCH' }),

  // Leaving the Layout Editor: check the saved layout and raise the critical
  // notification. Called on unmount, when the autosave queue has drained.
  layoutExit: (projId) =>
    apiFetch(`/notifications/projects/${projId}/layout-exit`,
      { method: 'POST', keepalive: true }),

  // Regulatory update: re-run the compliance engine on the selected projects
  // and mark the notification acknowledged.
  applyRegulatory: (notifId, projectIds) =>
    apiFetch(`/notifications/${notifId}/apply`, {
      method: 'POST', body: { project_ids: projectIds },
    }),

  remove: (id) => apiFetch(`/notifications/${id}`, { method: 'DELETE' }),

  clearRead: () => apiFetch('/notifications/read', { method: 'DELETE' }),
};

// ================================================================
// SIMULATION
// ================================================================
export const simulationApi = {
  create: (projId, data) => apiFetch(`/simulation/projects/${projId}/jobs`, {
    method: 'POST', body: data, signal: AbortSignal.timeout(30_000),
  }),

  latestJob: (projId) => apiFetch(`/simulation/projects/${projId}/jobs/latest`, { signal: AbortSignal.timeout(15_000) }),
  // "Notify me when done" can be set after the run has started.
  setJobNotify: (projId, jobId, notifyOnComplete) =>
    apiFetch(`/simulation/projects/${projId}/jobs/${jobId}/notify`, {
      method: 'PATCH', body: { notify_on_complete: notifyOnComplete },
    }),
  job: (projId, jobId) => apiFetch(`/simulation/projects/${projId}/jobs/${jobId}`, { signal: AbortSignal.timeout(15_000) }),
  cancelJob: (projId, jobId) => apiFetch(`/simulation/projects/${projId}/jobs/${jobId}/cancel`, {
    method: 'POST', signal: AbortSignal.timeout(15_000),
  }),
  jobResult: (projId, jobId) => apiFetch(`/simulation/projects/${projId}/jobs/${jobId}/result`, {
    signal: AbortSignal.timeout(60_000),
  }),

  list: (projId) => apiFetch(`/simulation/projects/${projId}/runs`),

  // Scenario/activity model for the run-setup UI (premium + owner, server-gated).
  capabilities: (projId) => apiFetch(`/simulation/projects/${projId}/capabilities`),

  getAnalytics: (runId, { includeTimesteps } = {}) =>
    apiFetch(`/simulation/runs/${runId}/analytics${includeTimesteps ? '?include_timesteps=true' : ''}`),

  remove: (runId) => apiFetch(`/simulation/runs/${runId}`, { method: 'DELETE' }),
};

// ================================================================
// REPORTS (generated report history)
// ================================================================
export const reportsApi = {
  list: (projId) => apiFetch(`/reports/projects/${projId}`),

  // Generation is Premium-enforced server-side (402).
  generate: (projId, body) => apiFetch(`/reports/projects/${projId}`, { method: 'POST', body }),

  download: (rprtId, fallbackName = 'venflo-report') =>
    apiDownload(`/reports/${rprtId}/download`, fallbackName),
};

// ================================================================
// ADMIN
// ================================================================
export const adminApi = {
  listUsers: (params = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.status) q.set('status', params.status);
    const qs = q.toString();
    return apiFetch(`/admin/users${qs ? `?${qs}` : ''}`);
  },

  updateUser: (id, data) => apiFetch(`/admin/users/${id}`, { method: 'PATCH', body: data }),

  createUser: (data) => apiFetch('/admin/users', { method: 'POST', body: data }),

  listLogs: (params = {}) => {
    const q = new URLSearchParams();
    if (params.severity) q.set('severity', params.severity);
    if (params.module) q.set('module', params.module);
    if (params.dateRange) q.set('dateRange', params.dateRange);
    if (params.userId != null) q.set('userId', params.userId);
    const qs = q.toString();
    return apiFetch(`/admin/logs${qs ? `?${qs}` : ''}`);
  },

  flushLogs: () => apiFetch('/admin/logs/flush', { method: 'POST' }),

  getSettings: () => apiFetch('/admin/settings'),

  updateSettings: (settings) => apiFetch('/admin/settings', { method: 'PUT', body: { settings } }),

  // Admin-only diagnostics. The server's probes can take up to 18s in total
  // (see backend/app/platform_health.py); the client waits 20s so a
  // slow-but-successful run is never aborted mid-probe.
  getPlatformHealth: () =>
    apiFetch('/admin/health', { signal: AbortSignal.timeout(PLATFORM_HEALTH_CLIENT_TIMEOUT_MS) }),

  getGeminiUsage: () => apiFetch('/admin/gemini-usage'),

  getUserGeminiUsage: (userId) => apiFetch(`/admin/users/${userId}/gemini-usage`),

  commitRule: (ruleId, newValue) =>
    apiFetch(`/admin/rules/${ruleId}`, { method: 'PUT', body: { new_value: newValue } }),

  // Bulk commit: the Admin UI stages several edits and commits them together.
  // The server commits atomically and fans out the regulatory notification.
  commitRules: (updates) =>
    apiFetch('/admin/rules', { method: 'PUT', body: { updates } }),

  rollbackRule: (ruleId) => apiFetch(`/admin/rules/${ruleId}/rollback`, { method: 'POST' }),

  ruleHistory: (ruleId) => apiFetch(`/admin/rules/${ruleId}/history`),

  allRuleHistory: () => apiFetch('/admin/rules/history'),

  ruleMetrics: () => apiFetch('/admin/rules/metrics'),

  createRule: (data) => apiFetch('/admin/rules', { method: 'POST', body: data }),

  deleteRule: (ruleId) => apiFetch(`/admin/rules/${ruleId}`, { method: 'DELETE' }),

  setRuleStatus: (ruleId, data) =>
    apiFetch(`/admin/rules/${ruleId}/status`, { method: 'PATCH', body: data }),

  updateRuleMetadata: (ruleId, data) =>
    apiFetch(`/admin/rules/${ruleId}/metadata`, { method: 'PATCH', body: data }),

  ruleVerification: () => apiFetch('/admin/rules/verification'),

  updateRuleVerification: (data) =>
    apiFetch('/admin/rules/verification', { method: 'PUT', body: data }),
};

// ================================================================
// SHARE — Share Layout (tokenized, view-only)
// ================================================================
// ================================================================
// BILLING & PREMIUM CHECKOUT
// ================================================================
export const billingApi = {
  getPlans: () => apiFetch('/billing/plans'),

  getStatus: () => apiFetch('/billing/status'),

  createCheckout: (payload) =>
    apiFetch('/billing/checkout', {
      method: 'POST',
      body: payload,
    }),

  confirmCheckout: (reference, outcome = 'paid') =>
    apiFetch(`/billing/checkout/${encodeURIComponent(reference)}/confirm`, {
      method: 'POST',
      body: { outcome },
    }),

  cancelSubscription: (immediate = false) =>
    apiFetch('/billing/subscription/cancel', {
      method: 'POST',
      body: { immediate },
    }),
};

export const shareApi = {
  // Owner-side
  create: (projId, passcode) =>
    apiFetch(`/share/projects/${projId}`, {
      method: 'POST',
      body: { passcode: passcode || null },
    }),

  list: (projId) => apiFetch(`/share/projects/${projId}`),

  revoke: (projId, linkId) =>
    apiFetch(`/share/projects/${projId}/links/${linkId}`, { method: 'DELETE' }),

  updatePasscode: (projId, linkId, passcode) =>
    apiFetch(`/share/projects/${projId}/links/${linkId}`, {
      method: 'PATCH',
      body: { passcode: passcode || null },
    }),

  // Public — no account required. `meta` reveals only whether a passcode is
  // needed; `brief` returns the shared layout document itself.
  meta: (token) => apiFetch(`/share/${token}/meta`),

  brief: (token, passcode) =>
    apiFetch(`/share/${token}/brief`, {
      method: 'POST',
      body: { passcode: passcode || null },
    }),
};

// ================================================================
// LEGAL (Terms & Conditions, Privacy Policy)
// ================================================================
export const legalApi = {
  getTerms: () => apiFetch('/legal/terms'),
  getPrivacy: () => apiFetch('/legal/privacy'),
  getDocuments: () => apiFetch('/legal/documents'),
};
