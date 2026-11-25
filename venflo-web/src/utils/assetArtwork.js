import catalog from '../data/assetArtwork.json';
import aliases from '../data/assetArtworkAliases.json';

export const ARTWORK_CATALOG = catalog;
const encodedSvgByKey = new Map(
  catalog.map(item => [item.key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(item.svg)}`])
);
const byKey = new Map(catalog.map(item => [item.key, item]));
const byName = new Map(catalog.map(item => [item.name.toLowerCase(), item]));
const cache = new Map();

export function resolveArtwork(asset = {}) {
  const custom = asset.Asset_ArtworkImage ?? asset.artwork_image;
  if (custom?.startsWith('data:image/png;base64,') || custom?.startsWith('data:image/svg+xml;base64,')) return { src: custom, key: 'custom' };
  const key = asset.Asset_ArtworkKey ?? asset.artwork_key;
  const name = (asset.Asset_Name ?? asset.name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const item = key ? byKey.get(key) : byName.get(name) ?? byKey.get(aliases[name]);
  return item ? { ...item, src: encodedSvgByKey.get(item.key) } : null;
}

function rasterizeSvgImage(img, src) {
  // Pre-rasterize SVG data URIs into a crisp bitmap canvas so Konva blits
  // cached pixels on every pan/zoom/drag frame instead of re-rasterizing SVG XML.
  if (typeof document === 'undefined' || !src.startsWith('data:image/svg+xml')) return Promise.resolve(img);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return Promise.resolve(img);
  try {
    const scale = Math.min(3, Math.max(1, 256 / Math.max(w, h)));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return Promise.resolve(img);
    ctx.drawImage(img, 0, 0, cw, ch);
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(canvas).catch(() => canvas);
    }
    return Promise.resolve(canvas);
  } catch {
    return Promise.resolve(img);
  }
}

export function loadArtwork(src) {
  if (!src) return Promise.resolve(null);
  if (!cache.has(src)) {
    const promise = new Promise(resolve => {
      const img = new window.Image();
      img.onload = () => rasterizeSvgImage(img, src).then(resolve);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    cache.set(src, promise);
  }
  return cache.get(src);
}

export async function preloadArtwork(assets) {
  await Promise.all(assets.map(asset => loadArtwork(resolveArtwork(asset)?.src)));
}

/** Preserve vector uploads; decode raster uploads into bounded PNG pixels. */
export async function normalizeArtworkUpload(file) {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    if (file.size > 1024 * 1024) throw new Error('Choose an SVG smaller than 1 MB.');
    // The admin form sends this to the server for validation before previewing it.
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(`data:image/svg+xml;base64,${reader.result.split(',')[1]}`);
      reader.onerror = () => reject(new Error('This SVG could not be read. Try another file.'));
      reader.readAsDataURL(file);
    });
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose an SVG, PNG, JPEG, or WebP image.');
  }
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose an image smaller than 8 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('This image could not be read. Try another file.'));
      image.src = url;
    });
    const factor = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * factor));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * factor));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
