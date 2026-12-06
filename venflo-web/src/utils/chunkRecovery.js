import { lazy } from 'react';

const RELOAD_STORAGE_KEY = 'venflo:chunk-reload-ts';
const RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|ChunkLoadError/i;

export function isChunkLoadError(error) {
  if (!error) return false;
  const text = typeof error === 'string' ? error : `${error.name || ''} ${error.message || ''}`;
  return CHUNK_ERROR_RE.test(text);
}

/**
 * Reload the page at most once per cooldown window when a stale deploy chunk
 * fails to load, preventing infinite reload loops if the user is offline.
 */
export function reloadOnceForChunkError({
  storage = typeof window !== 'undefined' ? window.sessionStorage : null,
  reload = typeof window !== 'undefined' ? () => window.location.reload() : null,
  now = Date.now(),
} = {}) {
  try {
    const lastRaw = storage?.getItem(RELOAD_STORAGE_KEY);
    const last = lastRaw ? Number(lastRaw) : 0;
    if (Number.isFinite(last) && last > 0 && now - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    storage?.setItem(RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Ignore storage quota/privacy-mode errors and still attempt one reload.
  }
  if (typeof reload === 'function') {
    reload();
    return true;
  }
  return false;
}

export function lazyWithRetry(importer) {
  return lazy(() =>
    importer().catch((err) => {
      if (isChunkLoadError(err) && reloadOnceForChunkError()) {
        // Keep Suspense fallback visible while the browser navigates to fresh assets.
        return new Promise(() => {});
      }
      throw err;
    }),
  );
}
