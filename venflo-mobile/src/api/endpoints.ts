/**
 * API endpoints — grouped by domain, mirroring venflo-web/src/api/endpoints.js.
 * Only the subset this Core Viewing MVP calls (no capture/assistant/share/
 * admin/kb/auto-resolve/export — those belong to a later increment).
 */
import { File } from 'expo-file-system';
import { apiFetch, apiFetchProgress, downloadToCache, type CaptureProgressEvent } from './client';
import type {
  AssetOut,
  AutoResolveApplyResult,
  AutoResolvePlan,
  BlockedAccountInfo,
  ComplianceCheckResponse,
  ComplianceCheckSummary,
  DevLoginResponse,
  FireCodeArticleOut,
  FireCodeRuleOut,
  GuidelineItemOut,
  GuidelineStageOut,
  LegalDocument,
  LegalDocumentsBundle,
  NlpChatTurn,
  NlpQueryResult,
  NotificationApplyResult,
  NotificationOut,
  OccupancyFactorOut,
  OccupancyClass,
  PlacementOut,
  ProjectListOut,
  ProjectOut,
  ProjectVersionOut,
  ReportCreate,
  ReportOut,
  ShareBrief,
  ShareLinkOut,
  ShareMeta,
  SimulationAnalytics,
  SimulationCapabilities,
  SimulationConfig,
  SimulationJob,
  SimulationRunOut,
  SimulationRunResult,
  UserOut,
  UserPreferences,
  VenueTypeOut,
  ViolationOut,
} from './types';

export const authApi = {
  devLogin: (email: string, password?: string) =>
    apiFetch<DevLoginResponse>('/auth/dev-login', { method: 'POST', body: { email, password } }),

  login: (params: { idToken?: string; firebaseUid?: string }) =>
    apiFetch<DevLoginResponse>('/auth/login', {
      method: 'POST',
      body: { id_token: params.idToken ?? null, firebase_uid: params.firebaseUid ?? null },
    }),

  config: () =>
    apiFetch<{ firebase_enabled: boolean; dev_login_enabled: boolean; maintenance_mode?: boolean }>('/auth/config'),

  blockStatus: (email: string) =>
    apiFetch<{ blocked: boolean; block: BlockedAccountInfo | null }>('/auth/block-status', {
      method: 'POST',
      body: { email },
    }),

  register: (params: {
    firstName: string;
    lastName: string;
    email: string;
    firebase_uid?: string;
    idToken?: string;
    termsVersion?: string | null;
  }) =>
    apiFetch<UserOut>('/auth/register', {
      method: 'POST',
      body: {
        firebase_uid: params.firebase_uid ?? null,
        id_token: params.idToken ?? null,
        first_name: params.firstName,
        last_name: params.lastName,
        email: params.email,
        terms_version: params.termsVersion ?? null,
      },
    }),

  getMe: () => apiFetch<UserOut>('/auth/me'),

  updateProfile: (data: Partial<Pick<UserOut, 'User_FirstName' | 'User_LastName' | 'User_Email' | 'User_Company' | 'User_Avatar'>>) =>
    apiFetch<UserOut>('/auth/me', { method: 'PUT', body: data }),

  updatePreferences: (data: Partial<UserPreferences>) =>
    apiFetch<UserPreferences>('/auth/me/preferences', { method: 'PUT', body: data }),

  upgradeTier: () => apiFetch<{ detail: string; tier: string }>('/auth/me/upgrade-tier', { method: 'POST' }),
};

export const legalApi = {
  getTerms: () => apiFetch<LegalDocument>('/legal/terms'),
  getPrivacy: () => apiFetch<LegalDocument>('/legal/privacy'),
  getDocuments: () => apiFetch<LegalDocumentsBundle>('/legal/documents'),
};

export const projectApi = {
  list: (params: { status?: string; search?: string; sort?: string; page?: number; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.status) q.set('status', params.status);
    if (params.search) q.set('search', params.search);
    if (params.sort) q.set('sort', params.sort);
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return apiFetch<ProjectListOut>(`/projects${qs ? `?${qs}` : ''}`);
  },

  get: (id: number) => apiFetch<ProjectOut>(`/projects/${id}`),

  create: (body: {
    Proj_Name: string;
    Proj_VenueName?: string | null;
    Proj_Occupancy?: number | null;
    CreationMode?: 'manual' | 'assist' | 'capture';
  }) => apiFetch<ProjectOut>('/projects', { method: 'POST', body }),

  update: (id: number, body: Partial<Pick<ProjectOut, 'Proj_Name' | 'Proj_Occupancy' | 'Proj_OccupancyClass' | 'Proj_OccupancyClassConfirmed' | 'Proj_Status'>>) =>
    apiFetch<ProjectOut>(`/projects/${id}`, { method: 'PUT', body }),

  stats: (id: number) => apiFetch<ProjectVersionOut[]>(`/projects/${id}/stats`),
};

export const canvasApi = {
  listAssets: () => apiFetch<AssetOut[]>('/canvas/assets'),

  listVenueTypes: () => apiFetch<VenueTypeOut[]>('/canvas/venue-types'),

  listPlacements: (projId: number) => apiFetch<PlacementOut[]>(`/canvas/projects/${projId}/placements`),
};

export const complianceApi = {
  listOccupancyClasses: () => apiFetch<OccupancyClass[]>('/compliance/occupancy-classes'),
  listRules: () => apiFetch<FireCodeRuleOut[]>('/compliance/rules'),

  listViolations: (projId: number) => apiFetch<ViolationOut[]>(`/compliance/projects/${projId}/violations`),

  resolveViolation: (violationId: number) =>
    apiFetch<ViolationOut>(`/compliance/violations/${violationId}/resolve`, { method: 'PATCH' }),

  acknowledgeViolation: (violationId: number, acknowledged = true) =>
    apiFetch<ViolationOut>(`/compliance/violations/${violationId}/acknowledge`, {
      method: 'PATCH',
      body: { acknowledged },
    }),

  runCheck: (projId: number) =>
    apiFetch<ComplianceCheckResponse>(`/compliance/projects/${projId}/check`, { method: 'POST' }),

  nlpQuery: (projId: number, query: string, history: NlpChatTurn[] = []) =>
    apiFetch<NlpQueryResult>(`/compliance/projects/${projId}/nlp-query`, {
      method: 'POST',
      body: { query, history },
    }),

  previewAutoResolve: (projId: number, include?: string[]) =>
    apiFetch<AutoResolvePlan>(`/compliance/projects/${projId}/auto-resolve/preview`, {
      method: 'POST',
      body: include ? { include } : {},
    }),

  applyAutoResolve: (projId: number, include: string[]) =>
    apiFetch<AutoResolveApplyResult>(`/compliance/projects/${projId}/auto-resolve/apply`, {
      method: 'POST',
      body: { include },
    }),

  undoAutoResolve: (projId: number, undo: unknown[]) =>
    apiFetch<{ summary: ComplianceCheckSummary }>(`/compliance/projects/${projId}/auto-resolve/undo`, {
      method: 'POST',
      body: { undo },
    }),
};

export const simulationApi = {
  list: (projId: number) => apiFetch<SimulationRunOut[]>(`/simulation/projects/${projId}/runs`),

  /** Scenario/activity model for the run-setup UI (premium + owner, server-gated). */
  capabilities: (projId: number) =>
    apiFetch<SimulationCapabilities>(`/simulation/projects/${projId}/capabilities`),

  create: (projId: number, config: SimulationConfig) =>
    apiFetch<SimulationJob>(`/simulation/projects/${projId}/jobs`, { method: 'POST', body: config, timeoutMs: 30_000 }),

  latestJob: (projId: number) =>
    apiFetch<SimulationJob | null>(`/simulation/projects/${projId}/jobs/latest`, { timeoutMs: 15_000 }),

  job: (projId: number, jobId: string) =>
    apiFetch<SimulationJob>(`/simulation/projects/${projId}/jobs/${jobId}`, { timeoutMs: 15_000 }),

  cancelJob: (projId: number, jobId: string) =>
    apiFetch<SimulationJob>(`/simulation/projects/${projId}/jobs/${jobId}/cancel`, {
      method: 'POST',
      timeoutMs: 15_000,
    }),

  setJobNotify: (projId: number, jobId: string, notifyOnComplete: boolean) =>
    apiFetch<SimulationJob>(`/simulation/projects/${projId}/jobs/${jobId}/notify`, {
      method: 'PATCH',
      body: { notify_on_complete: notifyOnComplete },
      timeoutMs: 15_000,
    }),

  jobResult: (projId: number, jobId: string) =>
    apiFetch<SimulationRunResult>(`/simulation/projects/${projId}/jobs/${jobId}/result`, { timeoutMs: 60_000 }),

  getAnalytics: (runId: number, includeTimesteps = false) =>
    apiFetch<SimulationAnalytics>(
      `/simulation/runs/${runId}/analytics${includeTimesteps ? '?include_timesteps=true' : ''}`
    ),

  remove: (runId: number) =>
    apiFetch<void>(`/simulation/runs/${runId}`, { method: 'DELETE' }),
};

export const reportsApi = {
  list: (projId: number) => apiFetch<ReportOut[]>(`/reports/projects/${projId}`),

  /** Premium: renders and freezes the report, returning the history row. */
  traceWall: (
    projId: number,
    corner: import('./types').CaptureCornerKey,
    polygon: number[][] | null,
    measurement?: import('./types').CaptureWallTraceMeasurement,
    confirmed?: boolean
  ) =>
    apiFetch<import('./types').CaptureSessionOut>(
      `/capture/projects/${projId}/walls/${encodeURIComponent(corner)}`,
      {
        method: 'PUT',
        body:
          confirmed === undefined
            ? measurement === undefined
              ? { polygon }
              : { polygon, measurement }
            : { polygon, measurement, confirmed },
      }
    ),

  detectWalls: (projId: number, onProgress?: (event: CaptureProgressEvent) => void) =>
    apiFetchProgress<import('./types').CaptureWallDetectResponse>(
      `/capture/projects/${projId}/walls/detect`,
      onProgress,
      undefined,
      150_000
    ),

  saveWalls: (
    projId: number,
    walls: Record<
      string,
      {
        polygon: number[][] | null;
        confirmed?: boolean;
        measurement?: import('./types').CaptureWallTraceMeasurement;
      }
    >
  ) =>
    apiFetch<import('./types').CaptureSessionOut>(`/capture/projects/${projId}/walls`, {
      method: 'PUT',
      body: { walls },
    }),

  generate: (projId: number, body: ReportCreate) =>
    apiFetch<ReportOut>(`/reports/projects/${projId}`, { method: 'POST', body }),

  /** Downloads the frozen bytes for a report the caller owns. */
  download: (rprtId: number, fallbackName: string) =>
    downloadToCache(`/reports/${rprtId}/download`, fallbackName),
};

export const notificationApi = {
  list: () => apiFetch<NotificationOut[]>('/notifications'),

  markRead: (id: number) => apiFetch<NotificationOut>(`/notifications/${id}/read`, { method: 'PATCH' }),

  markAllRead: () => apiFetch<{ detail: string }>('/notifications/read-all', { method: 'PATCH' }),

  remove: (id: number) => apiFetch<null>(`/notifications/${id}`, { method: 'DELETE' }),

  clearRead: () => apiFetch<{ deleted: number }>('/notifications/read', { method: 'DELETE' }),

  /** Regulatory notifications only: re-check selected projects against updated rules. */
  apply: (id: number, projectIds: number[]) =>
    apiFetch<NotificationApplyResult>(`/notifications/${id}/apply`, { method: 'POST', body: { project_ids: projectIds } }),
};

export const kbApi = {
  listArticles: (params: { search?: string; chapter?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.chapter) q.set('chapter', params.chapter);
    const qs = q.toString();
    return apiFetch<FireCodeArticleOut[]>(`/kb/articles${qs ? `?${qs}` : ''}`);
  },

  togglePin: (articleId: number) => apiFetch<FireCodeArticleOut>(`/kb/articles/${articleId}/pin`, { method: 'PUT' }),

  listOccupancyFactors: () => apiFetch<OccupancyFactorOut[]>('/kb/occupancy-factors'),

  listGuidelines: (projId?: number | null) =>
    apiFetch<GuidelineStageOut[]>(projId != null ? `/kb/guidelines?proj_id=${projId}` : '/kb/guidelines'),

  toggleGuidelineItem: (stageId: number, itemId: number, projId?: number | null) =>
    apiFetch<GuidelineItemOut>(
      `/kb/guidelines/${stageId}/items/${itemId}${projId != null ? `?proj_id=${projId}` : ''}`,
      { method: 'PATCH' }
    ),

  downloadGuidelinesPdf: (projId?: number | null, filename = 'venflo-compliance-checklist.pdf') =>
    downloadToCache(
      `/kb/guidelines/export${projId != null ? `?proj_id=${projId}` : ''}`,
      filename
    ),
};

export const shareApi = {
  generatePasscode: () => apiFetch<{ passcode: string }>('/share/passcode', { method: 'POST' }),
  create: (projId: number, passcode?: string) =>
    apiFetch<ShareLinkOut>(`/share/projects/${projId}`, { method: 'POST', body: passcode ? { passcode } : {} }),

  list: (projId: number) => apiFetch<ShareLinkOut[]>(`/share/projects/${projId}`),

  revoke: (projId: number, linkId: number) =>
    apiFetch<null>(`/share/projects/${projId}/links/${linkId}`, { method: 'DELETE' }),

  updatePasscode: (projId: number, linkId: number, passcode?: string | null) =>
    apiFetch<ShareLinkOut>(`/share/projects/${projId}/links/${linkId}`, {
      method: 'PATCH',
      body: { passcode: passcode ?? null },
    }),

  // Public viewer — no account required. `meta` reveals only whether a
  // passcode is needed; `brief` returns the shared layout document.
  meta: (token: string) => apiFetch<ShareMeta>(`/share/${token}/meta`),

  brief: (token: string, passcode?: string | null) =>
    apiFetch<ShareBrief>(`/share/${token}/brief`, {
      method: 'POST',
      body: { passcode: passcode || null },
    }),
};

export const billingApi = {
  getPlans: () => apiFetch<import('./types').BillingPlansResponse>('/billing/plans'),

  getStatus: () => apiFetch<import('./types').BillingStatusResponse>('/billing/status'),

  createCheckout: (payload: import('./types').CheckoutCreateRequest) =>
    apiFetch<import('./types').CheckoutResponse>('/billing/checkout', {
      method: 'POST',
      body: payload,
    }),

  confirmCheckout: (reference: string, outcome: 'paid' | 'failed' | 'cancelled' = 'paid') =>
    apiFetch<import('./types').ConfirmCheckoutResponse>(
      `/billing/checkout/${encodeURIComponent(reference)}/confirm`,
      { method: 'POST', body: { outcome } }
    ),

  cancelSubscription: (immediate = false) =>
    apiFetch<{ detail: string; tier: string; subscription: import('./types').SubscriptionOut }>(
      '/billing/subscription/cancel',
      { method: 'POST', body: { immediate } }
    ),
};

function guessImageMime(uri: string, mimeType?: string | null): { name: string; type: string } {
  const lower = (uri || '').toLowerCase();
  if (mimeType === 'image/png' || lower.endsWith('.png')) return { name: 'capture.png', type: 'image/png' };
  if (mimeType === 'image/webp' || lower.endsWith('.webp')) return { name: 'capture.webp', type: 'image/webp' };
  return { name: 'capture.jpg', type: 'image/jpeg' };
}

/**
 * Build a FormData-compatible file part for Expo SDK 57's `expo/fetch`,
 * which rejects RN's `{ uri, name, type }` object with
 * "Unsupported FormDataPart implementation" and expects a `Blob` or `{ bytes() }`.
 */
function createImageFormPart(uri: string, mimeType?: string | null): Blob {
  const fileMeta = guessImageMime(uri, mimeType);
  const file = new File(uri);
  return {
    name: fileMeta.name,
    type: file.type || fileMeta.type,
    bytes: () => file.bytes(),
  } as unknown as Blob;
}

export const captureApi = {
  get: (projId: number) => apiFetch<import('./types').CaptureSessionOut>(`/capture/projects/${projId}`),

  reset: (projId: number) =>
    apiFetch<import('./types').CaptureSessionOut>(`/capture/projects/${projId}/session`, { method: 'POST' }),

  chooseSource: (projId: number, kind: import('./types').CaptureInputKind, discard = false) =>
    apiFetch<import('./types').CaptureSessionOut>(`/capture/projects/${projId}/source`, {
      method: 'PUT',
      body: { kind, discard },
    }),

  uploadPhoto: (
    projId: number,
    corner: import('./types').CaptureCornerKey,
    uri: string,
    opts: { method?: 'Snap' | 'Upload'; mimeType?: string | null } = {}
  ) => {
    const form = new FormData();
    form.append('file', createImageFormPart(uri, opts.mimeType));
    if (opts.method) form.append('method', opts.method);
    return apiFetch<import('./types').CapturePhotoUploadResponse>(
      `/capture/projects/${projId}/photos/${encodeURIComponent(corner)}`,
      { method: 'POST', body: form, timeoutMs: 120_000 }
    );
  },

  deletePhoto: (projId: number, corner: import('./types').CaptureCornerKey) =>
    apiFetch<{ corner: string; calibration_cleared: boolean; capture: import('./types').CaptureSessionOut }>(
      `/capture/projects/${projId}/photos/${encodeURIComponent(corner)}`,
      { method: 'DELETE' }
    ),

  detectReference: (projId: number, onProgress?: (event: CaptureProgressEvent) => void) =>
    apiFetchProgress<import('./types').CaptureCalibrationDetectResponse>(
      `/capture/projects/${projId}/calibration/detect`,
      onProgress,
      undefined,
      120_000
    ),

  estimateReference: (projId: number, onProgress?: (event: CaptureProgressEvent) => void) =>
    apiFetchProgress<import('./types').CaptureCalibrationDetectResponse>(
      `/capture/projects/${projId}/calibration/estimate`,
      onProgress,
      undefined,
      120_000
    ),

  setCalibration: (
    projId: number,
    body: {
      length_m: number;
      pixels: number;
      image_width?: number;
      image_height?: number;
      label?: string;
      estimated?: boolean;
      corner?: import('./types').CaptureCornerKey;
    }
  ) =>
    apiFetch<import('./types').CaptureSessionOut>(`/capture/projects/${projId}/calibration`, {
      method: 'PUT',
      body,
    }),

  traceWall: (
    projId: number,
    corner: import('./types').CaptureCornerKey,
    polygon: number[][] | null,
    measurement?: import('./types').CaptureWallTraceMeasurement,
    confirmed?: boolean
  ) =>
    apiFetch<import('./types').CaptureSessionOut>(
      `/capture/projects/${projId}/walls/${encodeURIComponent(corner)}`,
      {
        method: 'PUT',
        body:
          confirmed === undefined
            ? measurement === undefined
              ? { polygon }
              : { polygon, measurement }
            : { polygon, measurement, confirmed },
      }
    ),

  detectWalls: (projId: number, onProgress?: (event: CaptureProgressEvent) => void) =>
    apiFetchProgress<import('./types').CaptureWallDetectResponse>(
      `/capture/projects/${projId}/walls/detect`,
      onProgress,
      undefined,
      150_000
    ),

  saveWalls: (
    projId: number,
    walls: Record<
      string,
      {
        polygon: number[][] | null;
        confirmed?: boolean;
        measurement?: import('./types').CaptureWallTraceMeasurement;
      }
    >
  ) =>
    apiFetch<import('./types').CaptureSessionOut>(`/capture/projects/${projId}/walls`, {
      method: 'PUT',
      body: { walls },
    }),

  generate: (
    projId: number,
    dimensions?: { width?: number; depth?: number },
    onProgress?: (event: CaptureProgressEvent) => void
  ) =>
    apiFetchProgress<import('./types').CaptureGenerateResponse>(
      `/capture/projects/${projId}/generate`,
      onProgress,
      dimensions,
      180_000
    ),

  apply: (projId: number) =>
    apiFetch<import('./types').CaptureApplyResponse>(`/capture/projects/${projId}/apply`, {
      method: 'POST',
    }),
};

export const blueprintApi = {
  upload: (
    projId: number,
    uri: string,
    revision: number,
    opts: { sourceKind?: string; mimeType?: string | null } = {}
  ) => {
    const form = new FormData();
    form.append('file', createImageFormPart(uri, opts.mimeType));
    form.append('revision', String(revision));
    form.append('source_kind', opts.sourceKind || 'auto');
    return apiFetch<import('./types').BlueprintDraftOut>(`/capture/projects/${projId}/blueprint/image`, {
      method: 'POST',
      body: form,
      timeoutMs: 120_000,
    });
  },

  traceWall: (
    projId: number,
    corner: import('./types').CaptureCornerKey,
    polygon: number[][] | null,
    measurement?: import('./types').CaptureWallTraceMeasurement,
    confirmed?: boolean
  ) =>
    apiFetch<import('./types').CaptureSessionOut>(
      `/capture/projects/${projId}/walls/${encodeURIComponent(corner)}`,
      {
        method: 'PUT',
        body:
          confirmed === undefined
            ? measurement === undefined
              ? { polygon }
              : { polygon, measurement }
            : { polygon, measurement, confirmed },
      }
    ),

  detectWalls: (projId: number, onProgress?: (event: CaptureProgressEvent) => void) =>
    apiFetchProgress<import('./types').CaptureWallDetectResponse>(
      `/capture/projects/${projId}/walls/detect`,
      onProgress,
      undefined,
      150_000
    ),

  saveWalls: (
    projId: number,
    walls: Record<
      string,
      {
        polygon: number[][] | null;
        confirmed?: boolean;
        measurement?: import('./types').CaptureWallTraceMeasurement;
      }
    >
  ) =>
    apiFetch<import('./types').CaptureSessionOut>(`/capture/projects/${projId}/walls`, {
      method: 'PUT',
      body: { walls },
    }),

  generate: (projId: number, revision: number) =>
    apiFetch<import('./types').BlueprintDraftOut>(`/capture/projects/${projId}/blueprint/generate`, {
      method: 'POST',
      body: { revision },
      timeoutMs: 120_000,
    }),

  apply: (projId: number, revision: number, approve = true, reviewConfirmed = true, applyAssets = true) =>
    apiFetch<Record<string, unknown>>(`/capture/projects/${projId}/blueprint/apply`, {
      method: 'POST',
      body: { revision, approve, review_confirmed: reviewConfirmed, apply_assets: applyAssets },
    }),
};
