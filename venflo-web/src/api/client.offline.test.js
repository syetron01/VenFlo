import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiFetch,
  getIsOffline,
  isOfflineError,
  OFFLINE_MESSAGE,
  probeConnectivity,
  subscribeNetworkStatus,
} from './client';

describe('client offline error normalization', () => {
  const originalFetch = globalThis.fetch;
  let onLineSpy;

  beforeEach(() => {
    onLineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    onLineSpy.mockRestore();
    vi.restoreAllMocks();
  });

  it('rejects immediately with an offline error when navigator.onLine is false', async () => {
    onLineSpy.mockReturnValue(false);
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;

    await expect(apiFetch('/api/projects')).rejects.toMatchObject({
      message: OFFLINE_MESSAGE,
      isOffline: true,
      code: 'OFFLINE',
      status: 0,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('normalizes fetch network failures into offline errors and updates status', async () => {
    const listener = vi.fn();
    const unsub = subscribeNetworkStatus(listener);
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    let caught;
    try {
      await apiFetch('/api/projects');
    } catch (err) {
      caught = err;
    }

    expect(isOfflineError(caught)).toBe(true);
    expect(caught.message).toBe(OFFLINE_MESSAGE);
    expect(getIsOffline()).toBe(true);
    expect(listener).toHaveBeenCalledWith(true);
    unsub();
  });

  it('does not mark AbortError as an offline error', async () => {
    const abortErr = new DOMException('Aborted', 'AbortError');
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr);

    let caught;
    try {
      await apiFetch('/api/projects');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBe(abortErr);
    expect(isOfflineError(caught)).toBe(false);
    expect(getIsOffline()).toBe(false);
  });

  it('probeConnectivity clears offline state when the server responds', async () => {
    globalThis.fetch = vi.fn().mockRejectedValueOnce(new TypeError('NetworkError'));
    await expect(apiFetch('/api/projects')).rejects.toBeTruthy();
    expect(getIsOffline()).toBe(true);

    globalThis.fetch = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 200 }));
    const online = await probeConnectivity();
    expect(online).toBe(true);
    expect(getIsOffline()).toBe(false);
  });
});
