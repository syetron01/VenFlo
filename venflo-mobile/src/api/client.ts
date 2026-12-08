/**
 * API client — fetch wrapper with Bearer token injection.
 *
 * Port of venflo-web/src/api/client.js. The only real difference is storage:
 * web keeps the token in sessionStorage/localStorage (sync); mobile keeps it
 * in expo-secure-store, which is Keychain/Keystore-backed and async, so every
 * call site here awaits it. There is no RN equivalent of "this tab only", so
 * the web "remember me" localStorage-vs-sessionStorage split is dropped —
 * every mobile login persists until an explicit logout.
 */
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { API_BASE } from './config';
import type { ApiError, BlockedAccountInfo } from './types';
import { logDebug, logErrorAndShip, registerDebugTokenReader } from '../utils/debugLog';

const TOKEN_KEY = 'venflo_token';
const AUTH_MODE_KEY = 'venflo_auth_mode';

/**
 * Session-only token for a login made without "Keep me signed in". It lives in
 * memory, so closing the app ends it even though SecureStore is still available
 * for the remembered case.
 */
let memoryToken: string | null = null;
let memoryMode: 'firebase' | 'session' | null = null;

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

let onAccountBlocked: ((info: BlockedAccountInfo) => void) | null = null;
export function setAccountBlockedHandler(fn: ((info: BlockedAccountInfo) => void) | null) {
  onAccountBlocked = fn;
}

let tokenProvider: (() => Promise<string | null>) | null = null;
export function setTokenProvider(fn: (() => Promise<string | null>) | null) {
  tokenProvider = fn;
}

export async function getToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function getAuthToken(): Promise<string | null> {
  const [stored, persistedMode] = await Promise.all([
    getToken(),
    SecureStore.getItemAsync(AUTH_MODE_KEY),
  ]);
  const mode = memoryMode ?? persistedMode;
  if (mode === 'firebase' && tokenProvider) {
    try {
      const fresh = await tokenProvider();
      if (fresh) {
        memoryToken = fresh;
        // Refresh the persisted copy only when this session was remembered.
        if (persistedMode) await SecureStore.setItemAsync(TOKEN_KEY, fresh);
        return fresh;
      }
    } catch {
      /* fall back to stored token */
    }
  }
  return stored;
}

registerDebugTokenReader(getAuthToken);

export async function setToken(
  token: string,
  mode: 'firebase' | 'session' = 'session',
  persist = true
): Promise<void> {
  memoryToken = token;
  memoryMode = mode;
  if (persist) {
    await Promise.all([
      SecureStore.setItemAsync(TOKEN_KEY, token),
      SecureStore.setItemAsync(AUTH_MODE_KEY, mode),
    ]);
    return;
  }
  // Not remembered: keep this session in memory only and clear any token
  // left behind by a previous remembered login on this device.
  await Promise.all([
    SecureStore.deleteItemAsync(TOKEN_KEY),
    SecureStore.deleteItemAsync(AUTH_MODE_KEY),
  ]);
}

export async function clearToken(): Promise<void> {
  memoryToken = null;
  memoryMode = null;
  await Promise.all([
    SecureStore.deleteItemAsync(TOKEN_KEY),
    SecureStore.deleteItemAsync(AUTH_MODE_KEY),
  ]);
}

function handleUnauthorized(status: number, path: string) {
  if (status !== 401) return;
  // Login/register endpoints: a 401 there is "wrong credentials", not an
  // expired session — don't sign out someone who was never signed in.
  if (path.startsWith('/auth/dev-login') || path.startsWith('/auth/login') || path.startsWith('/auth/register')) return;
  clearToken();
  if (onUnauthorized) onUnauthorized();
}

interface FetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  timeoutMs?: number;
}

function buildError(status: number, data: unknown): ApiError {
  const detail = (data as { detail?: unknown } | null)?.detail;
  let message: string;
  if (typeof detail === 'string') {
    message = detail;
  } else if (detail && typeof detail === 'object') {
    const obj = detail as { message?: unknown; fallback?: unknown };
    const parts = [obj.message, obj.fallback].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    message = parts.length > 0 ? parts.join(' ') : JSON.stringify(detail);
  } else {
    message = `Request failed with status ${status}`;
  }
  const error = new Error(message) as ApiError;
  error.status = status;
  error.data = data;
  return error;
}

export async function apiFetch<T = unknown>(path: string, options: FetchOptions = {}): Promise<T> {
  const { body, headers, timeoutMs, signal, ...rest } = options;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const finalHeaders: Record<string, string> = { ...(headers as Record<string, string>) };
  if (body !== undefined && !isFormData) {
    finalHeaders['Content-Type'] = 'application/json';
  }
  const token = await getAuthToken();
  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  const controller = timeoutMs ? new AbortController() : null;
  const abort = () => controller?.abort();
  if (controller && signal) signal.addEventListener('abort', abort, { once: true });
  const timer = controller ? setTimeout(abort, timeoutMs) : null;
  const method = (rest.method || 'GET').toUpperCase();
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      signal: controller?.signal ?? signal,
      headers: finalHeaders,
      body: body !== undefined ? (isFormData ? (body as FormData) : JSON.stringify(body)) : undefined,
    });
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const finalError =
      controller?.signal.aborted && !signal?.aborted
        ? new Error('The server did not respond in time. Please try again.')
        : error;
    if (!path.startsWith('/capture/client-logs')) {
      logErrorAndShip('apiFetch.network', finalError, { method, path, durationMs });
    }
    throw finalError;
  } finally {
    if (timer) clearTimeout(timer);
    if (controller && signal) signal.removeEventListener('abort', abort);
  }

  const durationMs = Date.now() - startedAt;
  handleUnauthorized(response.status, path);

  if (response.status === 204) {
    logDebug('info', 'apiFetch', `${method} ${path} -> 204`, { durationMs });
    return null as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const rawDetail = (data as { detail?: unknown } | null)?.detail;
    if (
      response.status === 403 &&
      rawDetail &&
      typeof rawDetail === 'object' &&
      (rawDetail as BlockedAccountInfo).code === 'ACCOUNT_BLOCKED'
    ) {
      const blockedInfo = rawDetail as BlockedAccountInfo;
      const isLoginAttempt = path.startsWith('/auth/login') || path.startsWith('/auth/dev-login');
      if (!isLoginAttempt) {
        clearToken();
        if (onAccountBlocked) onAccountBlocked(blockedInfo);
      }
      const blockedErr = new Error(blockedInfo.message || 'Account is blocked.') as ApiError & {
        blockedInfo?: BlockedAccountInfo;
      };
      blockedErr.status = response.status;
      blockedErr.data = data;
      blockedErr.blockedInfo = blockedInfo;
      throw blockedErr;
    }
    const apiErr = buildError(response.status, data);
    if (!path.startsWith('/capture/client-logs')) {
      logErrorAndShip('apiFetch.http', apiErr, { method, path, status: response.status, durationMs });
    }
    throw apiErr;
  }

  logDebug('info', 'apiFetch', `${method} ${path} -> ${response.status}`, { durationMs });
  return data as T;
}

/**
 * Authenticated binary download (RA 9514 report PDF) into the app
 * cache, returning a `file://` URI ready for expo-sharing. `expo/fetch` is
 * used because RN's fetch cannot hand back bytes efficiently.
 */
export async function downloadToCache(path: string, filename: string): Promise<string> {
  const token = await getAuthToken();
  const response = await expoFetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  handleUnauthorized(response.status, path);

  if (!response.ok) {
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    throw buildError(response.status, data);
  }

  const safeName = filename.replace(/[^\w.\-]+/g, '_');
  const file = new File(Paths.cache, safeName);
  if (file.exists) file.delete();
  file.create();
  file.write(await response.bytes());
  return file.uri;
}

export interface CaptureProgressEvent {
  percent: number;
  message: string;
}

export async function apiFetchProgress<T = unknown>(
  path: string,
  onProgress?: (event: CaptureProgressEvent) => void,
  body?: unknown,
  timeoutMs = 150_000
): Promise<T> {
  const mediaType = 'application/x-ndjson';
  const headers: Record<string, string> = { Accept: mediaType };
  const token = await getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const startedAt = Date.now();

  let response: Response;
  try {
    response = (await expoFetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers,
      signal: controller?.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    })) as unknown as Response;
  } catch (error) {
    if (timer) clearTimeout(timer);
    const durationMs = Date.now() - startedAt;
    const finalError = controller?.signal.aborted
      ? new Error('The server did not respond in time. Please try again.')
      : error;
    logErrorAndShip('apiFetchProgress.network', finalError, { path, durationMs });
    throw finalError;
  }

  try {
    handleUnauthorized(response.status, path);

    if (!response.ok || !response.headers.get('Content-Type')?.includes(mediaType)) {
      const data = await response.json().catch(() => null);
      if (!response.ok || data == null) {
        const apiErr = buildError(response.status, data);
        logErrorAndShip('apiFetchProgress.http', apiErr, { path, status: response.status });
        throw apiErr;
      }
      onProgress?.({ percent: 100, message: 'Analysis complete' });
      return data as T;
    }

    const handleLine = (line: string): T | undefined => {
      if (!line.trim()) return undefined;
      const event = JSON.parse(line) as {
        type: 'progress' | 'result' | 'error';
        percent?: number;
        message?: string;
        result?: T;
        status?: number;
        detail?: unknown;
      };
      if (event.type === 'progress') {
        onProgress?.({ percent: event.percent ?? 0, message: event.message ?? '' });
      } else if (event.type === 'result') {
        return event.result as T;
      } else if (event.type === 'error') {
        const apiErr = buildError(event.status ?? 500, { detail: event.detail });
        logErrorAndShip('apiFetchProgress.stream', apiErr, { path, status: event.status });
        throw apiErr;
      }
      return undefined;
    };

    if (!response.body || typeof response.body.getReader !== 'function') {
      const text = await response.text();
      for (const line of text.split('\n')) {
        const res = handleLine(line);
        if (res !== undefined) return res;
      }
      throw new Error('Analysis ended before a result arrived. Try again.');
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
        pending = lines.pop() ?? '';
        for (const line of lines) {
          const res = handleLine(line);
          if (res !== undefined) return res;
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}
