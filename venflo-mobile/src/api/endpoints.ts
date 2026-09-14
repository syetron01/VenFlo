/**
 * API endpoints — grouped by domain, mirroring venflo-web/src/api/endpoints.js.
 * Only the subset this Core Viewing MVP calls (no capture/assistant/share/
 * admin/kb/auto-resolve/export — those belong to a later increment).
 */
import { apiFetch } from './client';
import type {
  AssetOut,
  ComplianceCheckResponse,
  FireCodeRuleOut,
  FlowAnalyticsOut,
  NotificationOut,
  PlacementOut,
  ProjectListOut,
  ProjectOut,
  SimulationRunOut,
  UserOut,
  ViolationOut,
} from './types';

export const authApi = {
  devLogin: (email: string) =>
    apiFetch<{ token: string; user: UserOut }>('/auth/dev-login', { method: 'POST', body: { email } }),

  register: (params: { firstName: string; lastName: string; email: string; firebase_uid: string }) =>
    apiFetch<UserOut>('/auth/register', {
      method: 'POST',
      body: {
        firebase_uid: params.firebase_uid,
        first_name: params.firstName,
        last_name: params.lastName,
        email: params.email,
      },
    }),

  getMe: () => apiFetch<UserOut>('/auth/me'),

  updateProfile: (data: Partial<Pick<UserOut, 'User_FirstName' | 'User_LastName' | 'User_Email' | 'User_Company'>>) =>
    apiFetch<UserOut>('/auth/me', { method: 'PUT', body: data }),

  upgradeTier: () => apiFetch<{ detail: string; tier: string }>('/auth/me/upgrade-tier', { method: 'POST' }),
};

export const projectApi = {
  list: (params: { page?: number; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return apiFetch<ProjectListOut>(`/projects${qs ? `?${qs}` : ''}`);
  },

  get: (id: number) => apiFetch<ProjectOut>(`/projects/${id}`),
};

export const canvasApi = {
  listAssets: () => apiFetch<AssetOut[]>('/canvas/assets'),

  listPlacements: (projId: number) => apiFetch<PlacementOut[]>(`/canvas/projects/${projId}/placements`),
};

export const complianceApi = {
  listRules: () => apiFetch<FireCodeRuleOut[]>('/compliance/rules'),

  listViolations: (projId: number) => apiFetch<ViolationOut[]>(`/compliance/projects/${projId}/violations`),

  runCheck: (projId: number) =>
    apiFetch<ComplianceCheckResponse>(`/compliance/projects/${projId}/check`, { method: 'POST' }),
};

export const simulationApi = {
  list: (projId: number) => apiFetch<SimulationRunOut[]>(`/simulation/projects/${projId}/runs`),

  getAnalytics: (runId: number) => apiFetch<FlowAnalyticsOut>(`/simulation/runs/${runId}/analytics`),
};

export const notificationApi = {
  list: () => apiFetch<NotificationOut[]>('/notifications'),

  markRead: (id: number) => apiFetch<NotificationOut>(`/notifications/${id}/read`, { method: 'PATCH' }),

  markAllRead: () => apiFetch<{ detail: string }>('/notifications/read-all', { method: 'PATCH' }),

  remove: (id: number) => apiFetch<null>(`/notifications/${id}`, { method: 'DELETE' }),
};
