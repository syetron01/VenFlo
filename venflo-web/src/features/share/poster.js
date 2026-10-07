/**
 * Entrance poster — the printable artefact the shared link actually becomes.
 *
 * A bare QR code taped to a wall does not get scanned: nobody standing in a
 * doorway knows what it is or why it is worth their time. The poster gives
 * the code a caption, the venue it belongs to, and the one sentence that
 * makes a reviewer stop and open the plan.
 *
 * Drawn at A4 / 150 dpi so it prints full-page without resampling.
 */

const W = 1240;
const H = 1754;
const M = 110;            /* page margin */

const NAVY = '#1A2B6D';
const INK = '#111318';
const SOFT = '#5A6070';
const RED = '#C4322F';
const RULE = '#D8DCE6';

const DISPLAY = "'Overpass', 'Archivo', 'Inter', sans-serif";
const BODY = "'IBM Plex Sans', 'Inter', sans-serif";
const MONO = "'IBM Plex Mono', monospace";

/** Greedy word wrap, capped at `maxLines` with an ellipsis on the last one. */
function wrap(ctx, text, maxWidth, maxLines = 99) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';

  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);

  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    if (last !== lines[maxLines - 1]) lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

function drawLines(ctx, lines, x, y, lineHeight) {
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return y + lines.length * lineHeight;
}

/** Mono, uppercase, letter-spaced — the label vernacular used across VenFlo. */
function tracked(ctx, text, x, y, spacing) {
  let cursor = x;
  for (const ch of text) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + spacing;
  }
  return cursor - spacing;
}

function trackedWidth(ctx, text, spacing) {
  let total = 0;
  for (const ch of text) total += ctx.measureText(ch).width + spacing;
  return total - spacing;
}

/**
 * @returns {Promise<string>} a PNG data URL, ready to download and print.
 */
export async function renderEntrancePoster({ qrDataUrl, venueName, shareUrl, hasPasscode }) {
  const qr = new Image();
  qr.src = qrDataUrl;
  await qr.decode();

  // Canvas draws whatever font is already available, so the exact faces are
  // requested before drawing. Without this the first render falls back to a
  // system face and the poster looks nothing like the one the planner saw.
  if (document.fonts?.load) {
    await Promise.all([
      document.fonts.load(`700 44px ${DISPLAY}`),
      document.fonts.load(`800 62px ${DISPLAY}`),
      document.fonts.load(`400 27px ${BODY}`),
      document.fonts.load(`600 26px ${MONO}`),
    ]).catch(() => {});
  }
  if (document.fonts?.ready) await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  /* ---- Header band ---- */
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, W, 178);

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 44px ${DISPLAY}`;
  tracked(ctx, 'SHARE LAYOUT', M, 88, 2.5);

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = `500 22px ${MONO}`;
  tracked(ctx, 'REPUBLIC ACT NO. 9514 · FIRE CODE OF THE PHILIPPINES', M, 132, 1.2);

  /* ---- Venue ---- */
  let y = 292;
  ctx.fillStyle = SOFT;
  ctx.font = `500 21px ${MONO}`;
  tracked(ctx, 'VENUE', M, y, 3);

  y += 62;
  ctx.fillStyle = INK;
  ctx.font = `800 62px ${DISPLAY}`;
  const nameLines = wrap(ctx, venueName || 'This venue', W - M * 2, 2);
  y = drawLines(ctx, nameLines, M, y, 72);

  /* ---- QR, centred and framed ---- */
  const qrSize = 620;
  const qrX = (W - qrSize) / 2;
  const qrY = y + 62;

  ctx.strokeStyle = RULE;
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36);
  ctx.drawImage(qr, qrX, qrY, qrSize, qrSize);

  y = qrY + qrSize + 92;

  /* ---- The instruction ---- */
  ctx.fillStyle = INK;
  ctx.font = `700 40px ${DISPLAY}`;
  const scanLabel = 'SCAN WITH ANY PHONE CAMERA';
  tracked(ctx, scanLabel, (W - trackedWidth(ctx, scanLabel, 2)) / 2, y, 2);

  y += 52;
  ctx.fillStyle = SOFT;
  ctx.font = `400 27px ${BODY}`;
  ctx.textAlign = 'center';
  const blurb = wrap(
    ctx,
    'Opens this venue’s floor plan with every exit location and width, its occupancy against the code maximum, and its compliance status. No app, no account.',
    W - M * 2 - 60
  );
  y = drawLines(ctx, blurb, W / 2, y, 40);
  ctx.textAlign = 'left';

  /* ---- Passcode notice, only when there is one ---- */
  if (hasPasscode) {
    y += 26;
    const boxH = 78;
    ctx.strokeStyle = RED;
    ctx.lineWidth = 3;
    ctx.strokeRect(M, y, W - M * 2, boxH);
    ctx.fillStyle = RED;
    ctx.font = `600 26px ${MONO}`;
    const notice = 'PASSCODE REQUIRED — ASK VENUE STAFF';
    tracked(ctx, notice, (W - trackedWidth(ctx, notice, 1.6)) / 2, y + 50, 1.6);
    y += boxH;
  }

  /* ---- Footer: the address, printed, for anyone who cannot scan ---- */
  const footY = H - 118;
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(M, footY);
  ctx.lineTo(W - M, footY);
  ctx.stroke();

  ctx.fillStyle = SOFT;
  ctx.font = `500 22px ${MONO}`;
  ctx.fillText(String(shareUrl || '').replace(/^https?:\/\//, ''), M, footY + 44);

  ctx.textAlign = 'right';
  ctx.fillText('Prepared with VenFlo', W - M, footY + 44);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}
