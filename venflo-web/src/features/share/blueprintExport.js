import logoUrl from '../../assets/logo.png';

const W = 1600;
const H = 1130;
const M = 56;

const NAVY = '#1A2B6D';
const INK = '#111318';
const SOFT = '#5A6070';
const LINE = '#D8DCE6';
const SURFACE = '#F7F8FC';

const DISPLAY = "'Overpass', 'Archivo', 'Inter', sans-serif";
const BODY = "'IBM Plex Sans', 'Inter', sans-serif";
const MONO = "'IBM Plex Mono', monospace";

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 0 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out ? `${out}…` : '';
}

export function blueprintFilename(name) {
  const slug = String(name || 'venue')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'venue';
  return `${slug}-blueprint.png`;
}

/**
 * Compose a printable, branded PNG blueprint sheet from the shared floor-plan
 * Stage capture, including the VenFlo logo, venue metadata, and exit key.
 *
 * @returns {Promise<string>} PNG data URL
 */
export async function renderBlueprintSheet({
  planDataUrl,
  eventTitle,
  venueName,
  eventDate,
  dimensionsLabel,
  exitsSummary,
  logoSrc = logoUrl,
}) {
  const planImg = await loadImage(planDataUrl);
  let logoImg = null;
  if (logoSrc) {
    logoImg = await loadImage(logoSrc).catch(() => null);
  }

  if (document.fonts?.load) {
    await Promise.all([
      document.fonts.load(`700 32px ${DISPLAY}`),
      document.fonts.load(`600 18px ${BODY}`),
      document.fonts.load(`500 15px ${MONO}`),
    ]).catch(() => {});
  }
  if (document.fonts?.ready) await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Header band
  const headerH = 128;
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, W, headerH);

  let textLeft = M;
  if (logoImg) {
    const badgeSize = 68;
    const badgeY = (headerH - badgeSize) / 2;
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, M, badgeY, badgeSize, badgeSize, 14);
    ctx.fill();
    const pad = 10;
    ctx.drawImage(logoImg, M + pad, badgeY + pad, badgeSize - pad * 2, badgeSize - pad * 2);
    ctx.restore();
    textLeft = M + badgeSize + 20;
  }

  // Right-side metadata (dimensions + date)
  ctx.textBaseline = 'alphabetic';
  let rightWidth = 0;
  if (dimensionsLabel || eventDate) {
    ctx.textAlign = 'right';
    if (dimensionsLabel) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 18px ${MONO}`;
      ctx.fillText(dimensionsLabel, W - M, 58);
      rightWidth = Math.max(rightWidth, ctx.measureText(dimensionsLabel).width);
    }
    if (eventDate) {
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = `500 15px ${BODY}`;
      ctx.fillText(eventDate, W - M, 86);
      rightWidth = Math.max(rightWidth, ctx.measureText(eventDate).width);
    }
    ctx.textAlign = 'left';
  }

  const maxTitleW = W - textLeft - M - (rightWidth ? rightWidth + 32 : 0);

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = `600 13px ${MONO}`;
  ctx.fillText('SHARED VENUE BLUEPRINT · VIEW ONLY', textLeft, 44);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 32px ${DISPLAY}`;
  ctx.fillText(truncateText(ctx, eventTitle || venueName || 'Venue Blueprint', maxTitleW), textLeft, 82);

  if (venueName && venueName !== eventTitle) {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = `500 16px ${BODY}`;
    ctx.fillText(truncateText(ctx, venueName, maxTitleW), textLeft, 108);
  }

  // Blueprint frame
  const footerH = 68;
  const frameX = M;
  const frameY = headerH + 28;
  const frameW = W - M * 2;
  const frameH = H - frameY - footerH - 16;

  ctx.fillStyle = SURFACE;
  roundRectPath(ctx, frameX, frameY, frameW, frameH, 16);
  ctx.fill();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.stroke();

  const innerPad = 24;
  const availW = frameW - innerPad * 2;
  const availH = frameH - innerPad * 2;
  const imgW = planImg.naturalWidth || planImg.width || availW;
  const imgH = planImg.naturalHeight || planImg.height || availH;
  const fit = Math.min(availW / imgW, availH / imgH);
  const drawW = imgW * fit;
  const drawH = imgH * fit;
  const drawX = frameX + (frameW - drawW) / 2;
  const drawY = frameY + (frameH - drawH) / 2;
  ctx.drawImage(planImg, drawX, drawY, drawW, drawH);

  // Footer
  const footerY = H - 28;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(M, H - footerH);
  ctx.lineTo(W - M, H - footerH);
  ctx.stroke();

  ctx.fillStyle = SOFT;
  ctx.font = `500 14px ${MONO}`;
  ctx.textAlign = 'right';
  const brandFoot = 'Generated by VenFlo';
  const brandFootW = ctx.measureText(brandFoot).width;
  ctx.fillText(brandFoot, W - M, footerY);

  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `500 15px ${BODY}`;
  const leftText = exitsSummary || 'Floor plan snapshot';
  ctx.fillText(truncateText(ctx, leftText, W - M * 2 - brandFootW - 24), M, footerY);

  return canvas.toDataURL('image/png');
}
