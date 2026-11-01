import { afterEach, expect, it, vi } from 'vitest';
import { connectProject, sendPlacementPreview } from './projectLive';

vi.mock('../api/client', () => ({ getToken: () => 'secret-token' }));
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('authenticates privately, ignores older revisions and streams throttled drag previews', () => {
  vi.useFakeTimers();
  const instances = [];
  vi.stubGlobal('WebSocket', class {
    readyState = 1;
    send = vi.fn();
    close = vi.fn();
    constructor(url) { this.url = String(url); instances.push(this); }
  });
  const receive = vi.fn();
  const cleanup = connectProject(14, receive, vi.fn());
  const socket = instances[0];
  expect(socket.url).not.toContain('secret-token');
  socket.onopen();
  expect(JSON.parse(socket.send.mock.calls[0][0])).toEqual({ type: 'auth', token: 'secret-token' });
  socket.onmessage({ data: JSON.stringify({ revision: 3, type: 'project.snapshot' }) });
  socket.onmessage({ data: JSON.stringify({ revision: 2, type: 'project.snapshot' }) });
  expect(receive).toHaveBeenCalledTimes(1);
  sendPlacementPreview(14, [{ AsstP_ID: 21, AsstP_X: 4 }]);
  sendPlacementPreview(14, [{ AsstP_ID: 21, AsstP_X: 5 }]);
  expect(socket.send).toHaveBeenCalledTimes(2);
  cleanup();
  expect(socket.close).toHaveBeenCalled();
});
