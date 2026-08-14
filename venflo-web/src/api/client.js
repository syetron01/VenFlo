/**
 * API client — fetch wrapper with Bearer token injection.
 *
 * The Vite dev proxy forwards /api/* to http://localhost:8000/* (stripping /api).
 * In dev mode the token is the user's Firebase UID (backend accepts raw UIDs
 * when Firebase is not configured). In real mode it's a Firebase ID token.
 */

const TOKEN_KEY = 'venflo_token';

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

  const response = await fetch(`/api${path}`, {
    ...rest,
    headers: finalHeaders,
    body: body !== undefined ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });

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

  const response = await fetch(`/api${path}`, {
    ...rest,
    headers: finalHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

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
