/**
 * API base URL resolution.
 *
 * EXPO_PUBLIC_* vars are inlined at build time by Expo — no extra package
 * needed. Falls back to the Android-emulator host-loopback alias so a
 * teammate can run the emulator with zero .env setup; a physical device on
 * Expo Go needs the real LAN IP in EXPO_PUBLIC_API_URL instead (10.0.2.2
 * only resolves inside the emulator).
 *
 * No `/api` prefix here: the web app's Vite dev proxy strips that prefix
 * before forwarding to FastAPI, but this client talks to FastAPI directly.
 */
export const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000';

/**
 * Public web origin. Share tokens resolve at `{WEB_BASE}/r/{token}` on the web
 * deployment, so QR codes and copied links point at the shared layout there.
 */
export const WEB_BASE = (process.env.EXPO_PUBLIC_WEB_URL || 'https://venflo.vercel.app').replace(/\/+$/, '');

export function resolveApiUrl(url?: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return `${API_BASE}${url}`;
  return url;
}
