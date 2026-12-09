/**
 * API client — fetch wrapper with Bearer token injection.
 *
 * The Vite dev proxy forwards /api/* to http://localhost:8000/* (stripping /api).
 * When Firebase Auth is configured, attaches fresh Firebase ID tokens for
 * planners and backend-issued session tokens for 2FA-verified admins.
 * In dev mode without Firebase, the token is the user's Firebase UID.
 */

const TOKEN_KEY = 'venflo_token';
const AUTH_MODE_KEY = 'venflo_auth_mode';

export const OFFLINE_MESSAGE = 'No internet connection. Please check your network and try again.';
export const SERVER_UNREACHABLE_MESSAGE = 'Unable to reach the VenFlo backend server. The service may be down or restarting.';

const networkListeners = new Set();
let networkOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

function setNetworkOffline(next) {
  if (networkOffline === next) return;
  networkOffline = next;
  networkListeners.forEach((listener) => {
    try {
      listener(networkOffline);
    } catch {
      /* ignore listener errors */
    }
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => setNetworkOffline(true));
  window.addEventListener('online', () => setNetworkOffline(false));
}

export function getIsOffline() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return networkOffline;
}

export function subscribeNetworkStatus(listener) {
  networkListeners.add(listener);
  return () => networkListeners.delete(listener);
}

export function isOfflineError(error) {
  return Boolean(error?.isOffline || error?.code === 'OFFLINE');
}

function createOfflineError(cause) {
  const error = new Error(OFFLINE_MESSAGE);
  error.isOffline = true;
  error.code = 'OFFLINE';
  error.status = 0;
  if (cause) error.cause = cause;
  return error;
}

function createServerUnreachableError(cause) {
  const error = new Error(SERVER_UNREACHABLE_MESSAGE);
  error.isOffline = false;
  error.isServerUnreachable = true;
  error.code = 'SERVER_UNREACHABLE';
  error.status = 503;
  if (cause) error.cause = cause;
  return error;
}

async function performFetch(url, init) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setNetworkOffline(true);
    throw createOfflineError();
  }
  try {
    const response = await fetch(url, init);
    setNetworkOffline(false);
    return response;
  } catch (error) {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
      throw error;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setNetworkOffline(true);
      throw createOfflineError(error);
    }
    setNetworkOffline(false);
    throw createServerUnreachableError(error);
  }
}

export async function probeConnectivity() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setNetworkOffline(true);
    return false;
  }
  try {
    await fetch(`${API_BASE}/auth/config`, { method: 'GET', cache: 'no-store' });
    setNetworkOffline(false);
    return true;
  } catch {
    setNetworkOffline(true);
    return false;
  }
}

/**
 * API base URL.
 *
 * In dev, Vite proxies /api/* to the backend (see vite.config.js). A
 * production build has no proxy, so the base must come from VITE_API_URL at
 * build time — without it the bundle requested /api/* on its own origin and
 * every call 404'd.
 */
const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function resolveApiUrl(url) {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return `${API_BASE}${url}`;
  return url;
}

/** Called when the server rejects our credentials, so the app can sign out. */
let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

/** Called when an active session receives an ACCOUNT_BLOCKED 403 payload. */
let onAccountBlocked = null;
export function setAccountBlockedHandler(fn) {
  onAccountBlocked = fn;
}

/** Optional async fresh-token provider (e.g. Firebase getIdToken). */
let tokenProvider = null;
export function setTokenProvider(fn) {
  tokenProvider = fn;
}

function handleUnauthorized(status, path) {
  // Ignore 401s from the login endpoints themselves — those are ordinary
  // "wrong credentials" responses, not an expired session.
  if (status !== 401) return;
  // Login endpoints: a 401 is "wrong credentials", not an expired session.
  // Share endpoints: a 401 is "wrong passcode" on a public page, and signing
  // out a responder who has no account would be nonsense.
  if (
    path.startsWith('/auth/dev-login') ||
    path.startsWith('/auth/login') ||
    path.startsWith('/auth/register') ||
    path.startsWith('/auth/2fa/verify')
  ) return;
  if (path.startsWith('/share/')) return;
  clearToken();
  if (onUnauthorized) onUnauthorized();
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
}

function getAuthMode() {
  return sessionStorage.getItem(AUTH_MODE_KEY) || localStorage.getItem(AUTH_MODE_KEY) || 'session';
}

function getActiveStorage() {
  if (sessionStorage.getItem(TOKEN_KEY)) return sessionStorage;
  return localStorage;
}

export async function getAuthToken() {
  const stored = getToken();
  if (getAuthMode() === 'firebase' && tokenProvider) {
    try {
      const fresh = await tokenProvider();
      if (fresh) {
        getActiveStorage().setItem(TOKEN_KEY, fresh);
        return fresh;
      }
    } catch {
      /* fall back to stored token */
    }
  }
  return stored;
}

/**
 * Store the session token.
 *
 * "Keep me signed in" is the difference between the two stores: remembered
 * sessions survive a browser restart in localStorage, the rest end with the
 * tab. Previously the checkbox on the login form changed nothing at all.
 */
export function setToken(token, { remember = true, mode = 'session' } = {}) {
  clearToken();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(TOKEN_KEY, token);
  storage.setItem(AUTH_MODE_KEY, mode);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(AUTH_MODE_KEY);
  sessionStorage.removeItem(AUTH_MODE_KEY);
}

export async function apiFetch(path, options = {}) {
  const { body, headers, ...rest } = options;

  const finalHeaders = { ...headers };
  if (body !== undefined && !(body instanceof FormData)) {
    finalHeaders['Content-Type'] = 'application/json';
  }
  const token = await getAuthToken();
  if (token) {
    finalHeaders['Authorization'] = `Bearer ${token}`;
  }

  const response = await performFetch(`${API_BASE}${path}`, {
    ...rest,
    headers: finalHeaders,
    body: body !== undefined ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });

  handleUnauthorized(response.status, path);

  if (response.status === 204) {
    return null;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const isGatewayDown = response.status === 502 || response.status === 503 || response.status === 504;
    const rawDetail = data?.detail;
    if (response.status === 403 && rawDetail && typeof rawDetail === 'object' && rawDetail.code === 'ACCOUNT_BLOCKED') {
      const isLoginAttempt = path.startsWith('/auth/login') || path.startsWith('/auth/dev-login');
      if (!isLoginAttempt) {
        clearToken();
        if (onAccountBlocked) onAccountBlocked(rawDetail);
      }
      const error = new Error(rawDetail.message || 'Account is blocked.');
      error.status = response.status;
      error.data = data;
      error.blockedInfo = rawDetail;
      throw error;
    }
    const detail = rawDetail
      || (isGatewayDown
        ? `Backend service is currently unavailable (HTTP ${response.status}).`
        : `Request failed with status ${response.status}`);
    const error = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

/**
 * Like apiFetch but returns the raw response text (for file downloads).
 * Same token injection and error handling.
 */
export async function apiFetchRaw(path, options = {}) {
  const { body, headers, ...rest } = options;

  const finalHeaders = { ...headers };
  const token = await getAuthToken();
  if (token) {
    finalHeaders['Authorization'] = `Bearer ${token}`;
  }

  const response = await performFetch(`${API_BASE}${path}`, {
    ...rest,
    headers: finalHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  handleUnauthorized(response.status, path);

  const text = await response.text();

  if (!response.ok) {
    let detail = text;
    try {
      detail = JSON.parse(text)?.detail || detail;
    } catch {
      /* keep raw text */
    }
    const error = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    error.status = response.status;
    throw error;
  }

  return text;
}

export async function apiFetchProgress(path, onProgress, body) {
  const mediaType = 'application/x-ndjson';
  const headers = { Accept: mediaType };
  const token = await getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await performFetch(`${API_BASE}${path}`, {
    headers, method: 'POST', body: body === undefined ? undefined : JSON.stringify(body),
  });
  handleUnauthorized(response.status, path);

  const failure = (status, detail) => Object.assign(new Error(
    typeof detail === 'string' ? detail : detail?.message || `Request failed with status ${status}`,
  ), { status, data: { detail } });

  if (!response.ok || !response.headers.get('Content-Type')?.includes(mediaType)) {
    const data = await response.json().catch(() => null);
    if (!response.ok || data == null) throw failure(response.status, data?.detail);
    onProgress?.({ percent: 100, message: 'Analysis complete' });
    return data;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error('Analysis ended before a result arrived. Try again.');
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === 'progress') onProgress?.(event);
        if (event.type === 'result') return event.result;
        if (event.type === 'error') throw failure(event.status, event.detail);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/**
 * Fetch a binary attachment (PDF, image) and hand it to the browser as a
 * download. apiFetchRaw returns text, which corrupts binary payloads.
 */
export async function apiDownload(path, fallbackName = 'download') {
  const headers = {};
  const token = await getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await performFetch(`${API_BASE}${path}`, { headers });
  handleUnauthorized(response.status, path);

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      detail = (await response.json())?.detail || detail;
    } catch { /* non-JSON error body */ }
    const error = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    error.status = response.status;
    throw error;
  }

  // Prefer the filename the server chose in Content-Disposition.
  let filename = fallbackName;
  const cd = response.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  if (match) filename = match[1];

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke on the next tick so the click has definitely been handled.
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return filename;
}

/**
 * Fetch an authenticated image and hand back a blob: URL for <img src>.
 *
 * Browsers do not attach the Authorization header to <img src>, so any media
 * route that checks ownership is unreachable from plain markup. Capture photos
 * are exactly that: /capture/media/project-{id}/... is ownership-checked, so
 * the bytes have to come through fetch and be handed to the element as an
 * object URL.
 *
 * The caller owns the returned URL and must revokeObjectURL it on unmount, or
 * every re-render leaks a blob.
 */
export async function apiObjectUrl(path) {
  const headers = {};
  const token = await getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await performFetch(`${API_BASE}${path}`, { headers });
  handleUnauthorized(response.status, path);
  if (!response.ok) {
    const error = new Error(`Could not load ${path}`);
    error.status = response.status;
    throw error;
  }
  return URL.createObjectURL(await response.blob());
}
