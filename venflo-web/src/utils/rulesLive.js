import { getToken } from '../api/client';

/**
 * Live fire-code ruleset changes.
 *
 * The per-project stream (`projectLive`) cannot carry these: a rule is global,
 * so a planner on project A still needs to hear that an administrator changed
 * a threshold. The server sends only a version stamp — the caller re-fetches
 * the rules over HTTP, which stays the single source of truth.
 *
 * Mirrors the reconnect behaviour of the project stream, including asking for
 * the current version on reconnect so a commit made while the socket was down
 * is not missed.
 */
export function connectRules(onChange, status = () => {}, onAccountBlocked = null) {
  let stopped = false;
  let socket;
  let retry;
  let retryDelayMs = 2000;
  let lastVersion = -1;

  const connect = () => {
    if (stopped || !getToken()) return;
    const base = import.meta.env.VITE_API_URL || '/api';
    const url = new URL(`${base.replace(/\/$/, '')}/rules/events`, window.location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(url);

    socket.onopen = () => {
      retryDelayMs = 2000;
      socket.send(JSON.stringify({ type: 'auth', token: getToken() }));
      // Ask for the current version: anything committed while we were
      // disconnected would otherwise be silently missed.
      socket.send(JSON.stringify({ type: 'refresh' }));
      status('Live');
    };

    socket.onmessage = ({ data }) => {
      try {
        const event = JSON.parse(data);
        if (event.type === 'account.blocked' && event.block) {
          stopped = true;
          clearTimeout(retry);
          socket?.close();
          if (onAccountBlocked) onAccountBlocked(event.block);
          return;
        }
        if (event.type !== 'rules.changed') return;
        if (typeof event.version === 'number' && event.version <= lastVersion) return;
        lastVersion = event.version ?? lastVersion;
        onChange();
      } catch {
        /* Ignore malformed frames; the next one re-syncs. */
      }
    };

    socket.onclose = (ev) => {
      if (stopped || !getToken()) return;
      if (ev?.code === 4001 || ev?.code === 4401 || ev?.code === 4403) {
        stopped = true;
        return;
      }
      status('Reconnecting…');
      retry = setTimeout(connect, retryDelayMs);
      retryDelayMs = Math.min(30000, retryDelayMs * 2);
    };
    socket.onerror = () => socket.close();
  };

  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    socket?.close();
  };
}
