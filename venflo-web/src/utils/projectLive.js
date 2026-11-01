import { getToken } from '../api/client';

const sockets = new Map();
const lastPreview = new Map();

export function sendPlacementPreview(projectId, placements) {
  sendPreview(projectId, { type: 'placement.preview', placements });
}

export function sendProjectPreview(projectId, geometry) {
  sendPreview(projectId, { type: 'project.preview', geometry });
}

function sendPreview(projectId, message) {
  const socket = sockets.get(String(projectId));
  if (socket?.readyState !== 1 || Date.now() - (lastPreview.get(projectId) || 0) < 50) return;
  lastPreview.set(projectId, Date.now());
  socket.send(JSON.stringify(message));
}

export function connectProject(projectId, receive, status) {
  let stopped = false, socket, retry;
  const connect = () => {
    if (stopped || !getToken()) return;
    const base = import.meta.env.VITE_API_URL || '/api';
    const url = new URL(`${base.replace(/\/$/, '')}/projects/${projectId}/events`, window.location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(url);
    sockets.set(String(projectId), socket);
    let revision = -1;
    socket.onopen = () => { socket.send(JSON.stringify({ type: 'auth', token: getToken() })); status('Live'); };
    socket.onmessage = ({ data }) => {
      try {
        const event = JSON.parse(data);
        if (event.revision <= revision) return;
        revision = event.revision;
        receive(event);
      } catch { /* Ignore malformed messages; reconnect obtains a full snapshot. */ }
    };
    socket.onclose = () => { if (!stopped) { status('Reconnecting…'); retry = setTimeout(connect, 2000); } };
    socket.onerror = () => socket.close();
  };
  connect();
  return () => { stopped = true; clearTimeout(retry); sockets.delete(String(projectId)); socket?.close(); };
}
