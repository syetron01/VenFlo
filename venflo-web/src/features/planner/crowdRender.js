const DEFAULT_MAX_STEP_M = 1.6;
const CONTACT_DIST_M = 0.55;
const NEAR_CONTACT_DIST_M = 1.05;

/**
 * Pair each agent coordinate in frameA with its corresponding coordinate in frameB.
 * Prevents flickering/teleporting when agents spawn, sit, or exit and shift array indices.
 */
export function matchFramePositions(frameA, frameB, maxStepM = DEFAULT_MAX_STEP_M) {
  const countA = Math.floor((frameA?.length || 0) / 2);
  const targets = new Array(countA).fill(null);
  if (!countA || !frameB?.length) return targets;

  const countB = Math.floor(frameB.length / 2);
  const maxStepSq = maxStepM * maxStepM;

  if (countA === countB) {
    let allAligned = true;
    for (let i = 0; i < countA; i++) {
      const idx = i * 2;
      const dx = frameB[idx] - frameA[idx];
      const dy = frameB[idx + 1] - frameA[idx + 1];
      if (dx * dx + dy * dy > maxStepSq) {
        allAligned = false;
        break;
      }
      targets[i] = [frameB[idx], frameB[idx + 1]];
    }
    if (allAligned) return targets;
    targets.fill(null);
  }

  const buckets = new Map();
  for (let j = 0; j < countB; j++) {
    const bx = frameB[j * 2];
    const by = frameB[j * 2 + 1];
    const cx = Math.floor(bx / maxStepM);
    const cy = Math.floor(by / maxStepM);
    const key = `${cx},${cy}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(j);
  }

  const usedB = new Uint8Array(countB);
  for (let i = 0; i < countA; i++) {
    const ax = frameA[i * 2];
    const ay = frameA[i * 2 + 1];
    const cx = Math.floor(ax / maxStepM);
    const cy = Math.floor(ay / maxStepM);

    let bestJ = -1;
    let bestDistSq = maxStepSq;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const list = buckets.get(`${cx + ox},${cy + oy}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const j = list[k];
          if (usedB[j]) continue;
          const dx = frameB[j * 2] - ax;
          const dy = frameB[j * 2 + 1] - ay;
          const dSq = dx * dx + dy * dy;
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            bestJ = j;
          }
        }
      }
    }

    if (bestJ !== -1) {
      usedB[bestJ] = 1;
      targets[i] = [frameB[bestJ * 2], frameB[bestJ * 2 + 1]];
    }
  }

  return targets;
}

/**
 * Precompute oriented bounding boxes (in meters) for placed assets.
 */
export function buildAssetBoxes(placements, assetsById) {
  const boxes = [];
  for (const p of placements || []) {
    const asset = assetsById?.get(String(p.AsstP_AssetID));
    const w = Number(p.AsstP_Width || asset?.Asset_Dimensions?.width || 1);
    const h = Number(p.AsstP_Height || asset?.Asset_Dimensions?.height || 1);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) continue;
    const rad = ((Number(p.AsstP_Rotation) || 0) * Math.PI) / 180;
    boxes.push({
      cx: Number(p.AsstP_X) + w / 2,
      cy: Number(p.AsstP_Y) + h / 2,
      hw: w / 2,
      hh: h / 2,
      cos: Math.cos(rad),
      sin: Math.sin(rad),
    });
  }
  return boxes;
}

/**
 * Push a world coordinate (meters) outside any overlapping asset footprint.
 */
export function pushOutOfAssets(mx, my, clearanceM, boxes) {
  let x = mx;
  let y = my;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const dx = x - b.cx;
    const dy = y - b.cy;
    const lx = dx * b.cos + dy * b.sin;
    const ly = -dx * b.sin + dy * b.cos;
    const limX = b.hw + clearanceM;
    const limY = b.hh + clearanceM;
    if (Math.abs(lx) < limX && Math.abs(ly) < limY) {
      const penX = limX - Math.abs(lx);
      const penY = limY - Math.abs(ly);
      let nlx = lx;
      let nly = ly;
      if (penX <= penY) {
        nlx = lx >= 0 ? limX : -limX;
      } else {
        nly = ly >= 0 ? limY : -limY;
      }
      x = b.cx + nlx * b.cos - nly * b.sin;
      y = b.cy + nlx * b.sin + nly * b.cos;
    }
  }
  return [x, y];
}

/**
 * Compute per-agent directional angles for near-contact (blue) and contact (light red).
 */
export function computeProximityTints(pointsM, contactDistM = CONTACT_DIST_M, nearDistM = NEAR_CONTACT_DIST_M) {
  const count = Math.floor(pointsM.length / 2);
  const tints = new Array(count);
  if (!count) return tints;

  const cell = nearDistM;
  const buckets = new Map();
  for (let i = 0; i < count; i++) {
    const x = pointsM[i * 2];
    const y = pointsM[i * 2 + 1];
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i);
  }

  const contactSq = contactDistM * contactDistM;
  const nearSq = nearDistM * nearDistM;

  for (let i = 0; i < count; i++) {
    const ax = pointsM[i * 2];
    const ay = pointsM[i * 2 + 1];
    const cx = Math.floor(ax / cell);
    const cy = Math.floor(ay / cell);
    let nearAngles = null;
    let contactAngles = null;

    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const list = buckets.get(`${cx + ox},${cy + oy}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const j = list[k];
          if (j === i) continue;
          const dx = pointsM[j * 2] - ax;
          const dy = pointsM[j * 2 + 1] - ay;
          const dSq = dx * dx + dy * dy;
          if (dSq > nearSq) continue;
          const angle = Math.atan2(dy, dx);
          if (dSq <= contactSq) {
            if (!contactAngles) contactAngles = [];
            if (contactAngles.length < 4) contactAngles.push(angle);
          } else {
            if (!nearAngles) nearAngles = [];
            if (nearAngles.length < 4) nearAngles.push(angle);
          }
        }
      }
    }

    if (nearAngles || contactAngles) {
      tints[i] = { near: nearAngles, contact: contactAngles };
    }
  }

  return tints;
}

/**
 * Render glassy green orbs with directional blue (near contact) and light-red (contact) edge glows.
 */
export function drawGlassyCrowd(ctx, coordsPx, radiusPx, tints) {
  const count = Math.floor(coordsPx.length / 2);
  if (!count) return;

  // 1. Base glassy green orb for every person
  for (let i = 0; i < count; i++) {
    const x = coordsPx[i * 2];
    const y = coordsPx[i * 2 + 1];
    const grad = ctx.createRadialGradient(
      x - radiusPx * 0.3,
      y - radiusPx * 0.3,
      radiusPx * 0.08,
      x,
      y,
      radiusPx
    );
    grad.addColorStop(0, 'rgba(167, 243, 208, 0.95)');
    grad.addColorStop(0.55, 'rgba(16, 185, 129, 0.78)');
    grad.addColorStop(1, 'rgba(5, 150, 105, 0.88)');

    ctx.beginPath();
    ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    const tint = tints?.[i];
    if (tint) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
      ctx.clip();

      if (tint.near) {
        for (let k = 0; k < tint.near.length; k++) {
          const theta = tint.near[k];
          const gx = x + Math.cos(theta) * radiusPx * 0.6;
          const gy = y + Math.sin(theta) * radiusPx * 0.6;
          const nGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, radiusPx * 0.95);
          nGrad.addColorStop(0, 'rgba(59, 130, 246, 0.95)');
          nGrad.addColorStop(0.65, 'rgba(59, 130, 246, 0.45)');
          nGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
          ctx.fillStyle = nGrad;
          ctx.fillRect(x - radiusPx, y - radiusPx, radiusPx * 2, radiusPx * 2);
        }
      }

      if (tint.contact) {
        for (let k = 0; k < tint.contact.length; k++) {
          const theta = tint.contact[k];
          const gx = x + Math.cos(theta) * radiusPx * 0.6;
          const gy = y + Math.sin(theta) * radiusPx * 0.6;
          const cGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, radiusPx * 0.95);
          cGrad.addColorStop(0, 'rgba(252, 165, 165, 0.98)');
          cGrad.addColorStop(0.65, 'rgba(248, 113, 113, 0.55)');
          cGrad.addColorStop(1, 'rgba(252, 165, 165, 0)');
          ctx.fillStyle = cGrad;
          ctx.fillRect(x - radiusPx, y - radiusPx, radiusPx * 2, radiusPx * 2);
        }
      }

      ctx.restore();
    }
  }

  // 2. Crisp white glassy rim + subtle top-left specular sheen
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const x = coordsPx[i * 2];
    const y = coordsPx[i * 2 + 1];
    ctx.moveTo(x + radiusPx, y);
    ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  const hlOffset = radiusPx * 0.34;
  const hlRadius = Math.max(1, radiusPx * 0.24);
  for (let i = 0; i < count; i++) {
    const x = coordsPx[i * 2] - hlOffset;
    const y = coordsPx[i * 2 + 1] - hlOffset;
    ctx.moveTo(x + hlRadius, y);
    ctx.arc(x, y, hlRadius, 0, Math.PI * 2);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.fill();
}
