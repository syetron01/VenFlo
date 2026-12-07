import { describe, expect, it, vi } from 'vitest';
import { isChunkLoadError, reloadOnceForChunkError } from './chunkRecovery';

describe('chunkRecovery', () => {
  it('identifies Vite and browser dynamic import chunk errors', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://venflo.vercel.app/assets/Dashboard-abc.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 42 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('Network timeout'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  it('reloads once within the cooldown window and allows a reload after cooldown expires', () => {
    const map = new Map();
    const storage = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, v),
    };
    const reload = vi.fn();

    expect(reloadOnceForChunkError({ storage, reload, now: 1000 })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // Within 15s cooldown -> do not loop
    expect(reloadOnceForChunkError({ storage, reload, now: 5000 })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // After cooldown expires -> allow reload for a later deploy
    expect(reloadOnceForChunkError({ storage, reload, now: 20_000 })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
