/**
 * Lightweight in-memory ring-buffer logger for mobile field testing.
 *
 * Records API calls, capture milestones, and errors, and ships them wirelessly
 * to `POST /capture/client-logs` on the laptop backend (`backend/logs/mobile-field.jsonl`):
 * - Automatically when an error is recorded (throttled to avoid request storms).
 * - Manually when the user taps "Send Logs" for non-error UI/scale adjustments.
 */
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { API_BASE } from '../api/config';

export type LogLevel = 'info' | 'warn' | 'error';

export interface DebugLogEntry {
  ts: string;
  level: LogLevel;
  tag: string;
  message: string;
  data?: Record<string, unknown>;
}

const MAX_ENTRIES = 160;
const AUTO_SHIP_COOLDOWN_MS = 4_000;

const buffer: DebugLogEntry[] = [];
let contextState: Record<string, unknown> = {};
let authTokenReader: (() => Promise<string | null>) | null = null;
let lastAutoShipAt = 0;
let inFlightShip: Promise<{ ok: boolean; saved?: number; error?: string }> | null = null;

export function registerDebugTokenReader(fn: () => Promise<string | null>) {
  authTokenReader = fn;
}

export function setDebugContext(patch: Record<string, unknown>) {
  contextState = { ...contextState, ...patch };
}

export function logDebug(
  level: LogLevel,
  tag: string,
  message: string,
  data?: Record<string, unknown>
) {
  const entry: DebugLogEntry = {
    ts: new Date().toISOString(),
    level,
    tag,
    message,
    ...(data ? { data } : {}),
  };
  buffer.push(entry);
  if (buffer.length > MAX_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_ENTRIES);
  }
}

export function logErrorAndShip(tag: string, error: unknown, data?: Record<string, unknown>) {
  const message = error instanceof Error ? error.message : String(error || 'Unknown error');
  logDebug('error', tag, message, data);
  const now = Date.now();
  if (now - lastAutoShipAt >= AUTO_SHIP_COOLDOWN_MS) {
    lastAutoShipAt = now;
    void shipDebugLogs('auto_error');
  }
}

export function getDebugSnapshot() {
  return {
    context: {
      ...contextState,
      platform: Platform.OS,
      apiBase: API_BASE,
      updateId: Updates.updateId ?? null,
      channel: Updates.channel ?? null,
      runtimeVersion: Updates.runtimeVersion ?? null,
    },
    entries: [...buffer],
  };
}

export async function shipDebugLogs(
  trigger: 'auto_error' | 'manual'
): Promise<{ ok: boolean; saved?: number; error?: string }> {
  if (inFlightShip) return inFlightShip;

  const task = (async () => {
    try {
      const token = authTokenReader ? await authTokenReader() : null;
      if (!token) {
        return { ok: false, error: 'Not signed in' };
      }
      const snapshot = getDebugSnapshot();
      const res = await fetch(`${API_BASE}/capture/client-logs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          trigger,
          context: snapshot.context,
          entries: snapshot.entries,
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `HTTP ${res.status}` };
      }
      const json = (await res.json().catch(() => ({}))) as { saved?: number };
      return { ok: true, saved: json.saved ?? snapshot.entries.length };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
    } finally {
      inFlightShip = null;
    }
  })();

  inFlightShip = task;
  return task;
}
