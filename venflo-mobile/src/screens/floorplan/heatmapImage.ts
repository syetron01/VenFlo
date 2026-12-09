/**
 * Smooth bilinear-interpolated heatmap PNG generator for React Native SVG,
 * matching venflo-web's `FlowSnapshotCanvas.jsx` + `heat.js`.
 */
import type { HeatmapData } from '../../api/types';

const HEAT_RGB_STOPS = [
  { t: 0.0, r: 34, g: 85, b: 199 },
  { t: 0.2, r: 34, g: 85, b: 199 },
  { t: 0.4, r: 79, g: 168, b: 232 },
  { t: 0.6, r: 224, g: 168, b: 46 },
  { t: 0.8, r: 232, g: 114, b: 44 },
  { t: 1.0, r: 211, g: 59, b: 59 },
] as const;

export function heatColorRgba(v: number): [number, number, number, number] {
  if (!(v > 0.004)) return [0, 0, 0, 0];
  const clamped = Math.min(1, Math.max(0, v));
  let lower: (typeof HEAT_RGB_STOPS)[number] = HEAT_RGB_STOPS[0];
  let upper: (typeof HEAT_RGB_STOPS)[number] = HEAT_RGB_STOPS[HEAT_RGB_STOPS.length - 1];
  for (let i = 0; i < HEAT_RGB_STOPS.length - 1; i += 1) {
    if (clamped <= HEAT_RGB_STOPS[i + 1].t) {
      lower = HEAT_RGB_STOPS[i];
      upper = HEAT_RGB_STOPS[i + 1];
      break;
    }
  }
  const span = upper.t - lower.t || 1;
  const f = (clamped - lower.t) / span;
  const r = Math.round(lower.r + (upper.r - lower.r) * f);
  const g = Math.round(lower.g + (upper.g - lower.g) * f);
  const b = Math.round(lower.b + (upper.b - lower.b) * f);
  const fade = Math.min(1, clamped / 0.12);
  const a = Math.round(fade * (70 + clamped * 105));
  return [r, g, b, a];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32BE(buf: Uint8Array, offset: number, val: number) {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  writeU32BE(chunk, 8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out.push(B64[b0 >> 2]);
    out.push(B64[((b0 & 3) << 4) | (b1 >> 4)]);
    out.push(i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=');
    out.push(i + 2 < bytes.length ? B64[b2 & 63] : '=');
  }
  return out.join('');
}

function encodeRgbaPng(w: number, h: number, rawScanlines: Uint8Array): string {
  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, w);
  writeU32BE(ihdr, 4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Stored-block zlib wrapper (max 65535 bytes per deflate block)
  const blockCount = Math.max(1, Math.ceil(rawScanlines.length / 65535));
  const zlibData = new Uint8Array(2 + blockCount * 5 + rawScanlines.length + 4);
  zlibData[0] = 0x78;
  zlibData[1] = 0x01;
  let dst = 2;
  let src = 0;
  while (src < rawScanlines.length) {
    const len = Math.min(65535, rawScanlines.length - src);
    const isLast = src + len >= rawScanlines.length ? 1 : 0;
    zlibData[dst++] = isLast;
    zlibData[dst++] = len & 0xff;
    zlibData[dst++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    zlibData[dst++] = nlen & 0xff;
    zlibData[dst++] = (nlen >>> 8) & 0xff;
    zlibData.set(rawScanlines.subarray(src, src + len), dst);
    dst += len;
    src += len;
  }
  writeU32BE(zlibData, dst, adler32(rawScanlines));

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = makeChunk('IHDR', ihdr);
  const c2 = makeChunk('IDAT', zlibData);
  const c3 = makeChunk('IEND', new Uint8Array(0));
  const png = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let off = 0;
  for (const part of [sig, c1, c2, c3]) {
    png.set(part, off);
    off += part.length;
  }
  return `data:image/png;base64,${bytesToBase64(png)}`;
}

/**
 * Build a smooth bilinear-upsampled PNG data URI for `heatmap`.
 * Returns `null` if the heatmap is empty or invalid.
 */
export function buildSmoothHeatmapUri(heatmap?: HeatmapData | null): string | null {
  if (!heatmap?.grid?.length || !heatmap.gx || !(heatmap.max > 0)) return null;
  const { gx, grid, max } = heatmap;
  const gy = Math.ceil(grid.length / gx);
  if (!(gy > 0)) return null;
  const sub = Math.max(2, Math.min(8, Math.floor(240 / Math.max(gx, gy, 1))));
  const w = gx * sub;
  const h = gy * sub;
  const stride = 1 + w * 4;
  const scanlines = new Uint8Array(h * stride);

  const sample = (ix: number, iy: number) => {
    const cx = Math.min(gx - 1, Math.max(0, ix));
    const cy = Math.min(gy - 1, Math.max(0, iy));
    return (grid[cy * gx + cx] || 0) / max;
  };

  for (let py = 0; py < h; py += 1) {
    const rowOff = py * stride;
    scanlines[rowOff] = 0; // filter type 0
    const fy = (py + 0.5) / sub - 0.5;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    for (let px = 0; px < w; px += 1) {
      const fx = (px + 0.5) / sub - 0.5;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const v00 = sample(x0, y0);
      const v10 = sample(x0 + 1, y0);
      const v01 = sample(x0, y0 + 1);
      const v11 = sample(x0 + 1, y0 + 1);
      const v =
        (v00 * (1 - tx) + v10 * tx) * (1 - ty) +
        (v01 * (1 - tx) + v11 * tx) * ty;
      const [r, g, b, a] = heatColorRgba(v);
      const p = rowOff + 1 + px * 4;
      scanlines[p] = r;
      scanlines[p + 1] = g;
      scanlines[p + 2] = b;
      scanlines[p + 3] = a;
    }
  }

  return encodeRgbaPng(w, h, scanlines);
}
