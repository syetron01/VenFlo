/**
 * API client — fetch wrapper with Bearer token injection.
 *
 * The Vite dev proxy forwards /api/* to http://localhost:8000/* (stripping /api).
 * In dev mode the token is the user's Firebase UID (backend accepts raw UIDs
 * when Firebase is not configured). In real mode it's a Firebase ID token.
 */

const TOKEN_KEY = 'venflo_token';

/**
 * API base URL.
 *
 * In dev, Vite proxies /api/* to the backend (see vite.config.js). A
 * production build has no proxy, so the base must come from VITE_API_URL at
 * build time — without it the bundle requested /api/* on its own origin and
 * every call 404'd.
 */
const API_BASE = import.meta.env.VITE_API_URL || '/api';

/** Called when the server rejects our credentials, so the app can sign out. */
let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

function handleUnauthorized(status, path) {
  // Ignore 401s from the login endpoints themselves — those are ordinary
  // "wrong credentials" responses, not an expired session.
  if (status !== 401) return;
  // Login endpoints: a 401 is "wrong credentials", not an expired session.
  // Share endpoints: a 401 is "wrong passcode" on a public page, and signing
  // out a responder who has no account would be nonsense.
  if (path.startsWith('/auth/dev-login') || path.startsWith('/auth/login')) return;
  if (path.startsWith('/share/')) return;
  clearToken();
  if (onUnauthorized) onUnauthorized();
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch(path, options = {}) {
  const { body, headers, ...rest } = options;

  const finalHeaders = { ...headers };
  if (body !== undefined && !(body instanceof FormData)) {
    finalHeaders['Content-Type'] = 'application/json';
  }
  const token = getToken();
  if (token) {
    finalHeaders['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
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
    const detail = data?.detail || `Request failed with status ${response.status}`;
    const error = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

/**
 * Like apiFetch but returns the raw response text (for CSV/file downloads).
 * Same token injection and error handling.
 */
export async function apiFetchRaw(path, options = {}) {
  const { body, headers, ...rest } = options;

  const finalHeaders = { ...headers };
  const token = getToken();
  if (token) {
    finalHeaders['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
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
