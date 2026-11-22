import { afterEach, describe, expect, it, vi } from 'vitest';
import { canvasApi, captureApi } from './endpoints';

/**
 * These tests stop at the real `fetch` boundary rather than mocking canvasApi,
 * because the Auto-Arrange bug lived in the request body encoding: a manually
 * stringified body was serialised a second time by apiFetch, so FastAPI
 * received a JSON *string* where it declared `body: dict | None`.
 */
function mockFetch(payload = {}) {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => payload,
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const wireBody = (fetchMock) => JSON.parse(fetchMock.mock.calls[0][1].body);

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe('captureApi.generate', () => {
  function mockProgress(chunks) {
    const encoder = new TextEncoder();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
        controller.close();
      },
    }), { headers: { 'Content-Type': 'application/x-ndjson' } })));
  }

  it('reports progress and assembles events split between chunks', async () => {
    mockProgress([
      '{"type":"progress","percent":1,"message":"Loading photos"}\n{"type":"pro',
      'gress","percent":100,"message":"Analysis complete"}\n',
      '{"type":"result","result":{"doors":[]}}\n',
    ]);
    const report = vi.fn();
    await expect(captureApi.generate(14, report, { depth: 19.5 })).resolves.toEqual({ doors: [] });
    expect(report.mock.calls.map(([event]) => event.percent)).toEqual([1, 100]);
    expect(fetch.mock.calls[0][1].headers.Accept).toBe('application/x-ndjson');
    expect(wireBody(fetch)).toEqual({ depth: 19.5 });
  });

  it('preserves the error details needed by the wall review', async () => {
    mockProgress(['{"type":"error","status":422,"detail":{"message":"Retake the back wall","trace_required":["Front-Left"]}}\n']);
    await expect(captureApi.generate(14, vi.fn())).rejects.toMatchObject({
      status: 422, data: { detail: { trace_required: ['Front-Left'] } },
    });
  });
});

describe('canvasApi.autoArrange', () => {
  const preview = {
    layout_fingerprint: 'fp-456',
    placements: [{ AsstP_ID: 12, AsstP_X: 5, AsstP_Y: 3 }],
    notes: { moved: 1, unresolved: [] },
  };

  it('sends Apply Changes as a JSON object, not a JSON string', async () => {
    const fetchMock = mockFetch({ applied: true, placements: [] });

    await canvasApi.autoArrange(14, { apply: true, body: preview });

    const [path, options] = fetchMock.mock.calls[0];
    expect(path).toContain('/canvas/projects/14/auto-arrange?apply=true');
    expect(options.headers['Content-Type']).toBe('application/json');
    // A double-encoded body parses to a string; the server needs an object.
    expect(typeof wireBody(fetchMock)).toBe('object');
    expect(wireBody(fetchMock)).toEqual(preview);
  });

  it('sends no body for a preview request', async () => {
    const fetchMock = mockFetch({ preview: true });

    await canvasApi.autoArrange(14, { preview: true });

    expect(fetchMock.mock.calls[0][1].body).toBeUndefined();
  });
});
