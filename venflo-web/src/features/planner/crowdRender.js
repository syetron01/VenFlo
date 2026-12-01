const DEFAULT_MAX_STEP_M = 1.6;
const CONTACT_DIST_M = 0.55;
const NEAR_CONTACT_DIST_M = 1.05;

/**
 * Pair each agent coordinate in frameA with its corresponding coordinate in frameB.
 * Uses stable agent IDs (idsA, idsB) when available so spawns, seating, or exits
 * never cause cross-person "magnet" interpolation. Falls back to spatial matching
 * for older recordings without frame_ids.
 */
export function matchFramePositions(frameA, frameB, maxStepM = DEFAULT_MAX_STEP_M, idsA = null, idsB = null) {
  const countA = Math.floor((frameA?.length || 0) / 2);
  const targets = new Array(countA).fill(null);
  if (!countA || !frameB?.length) return targets;

  const countB = Math.floor(frameB.length / 2);
  if (idsA && idsB && idsA.length === countA && idsB.length === countB) {
    const indexById = new Map();
    for (let j = 0; j < countB; j++) {
      indexById.set(idsB[j], j);
    }
    for (let i = 0; i < countA; i++) {
      const j = indexById.get(idsA[i]);
      if (j !== undefined) {
        targets[i] = [frameB[j * 2], frameB[j * 2 + 1]];
      }
    }
    return targets;
  }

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

  const candidates = [];
  for (let i = 0; i < countA; i++) {
    const ax = frameA[i * 2];
    const ay = frameA[i * 2 + 1];
    const cx = Math.floor(ax / maxStepM);
    const cy = Math.floor(ay / maxStepM);

    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const list = buckets.get(`${cx + ox},${cy + oy}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const j = list[k];
          const dx = frameB[j * 2] - ax;
          const dy = frameB[j * 2 + 1] - ay;
          const dSq = dx * dx + dy * dy;
          if (dSq <= maxStepSq) {
            candidates.push({ i, j, dSq });
          }
        }
      }
    }
  }

  candidates.sort((a, b) => a.dSq - b.dSq);
  const usedA = new Uint8Array(countA);
  const usedB = new Uint8Array(countB);
  for (let k = 0; k < candidates.length; k++) {
    const { i, j } = candidates[k];
    if (usedA[i] || usedB[j]) continue;
    usedA[i] = 1;
    usedB[j] = 1;
    targets[i] = [frameB[j * 2], frameB[j * 2 + 1]];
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
 * Push overlapping agents apart (in meters) using order-independent Jacobi relaxation,
 * then re-clamp against asset footprints so nobody is pushed into furniture.
 */
export function separatePeople(pointsM, minDistM, boxes = [], iterations = 4) {
  const count = Math.floor(pointsM.length / 2);
  if (count < 2 || minDistM <= 0) return pointsM;

  const cell = minDistM;
  const minDistSq = minDistM * minDistM;
  const clearanceM = minDistM * 0.5;
  const dispX = new Float64Array(count);
  const dispY = new Float64Array(count);

  for (let iter = 0; iter < iterations; iter++) {
    dispX.fill(0);
    dispY.fill(0);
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

    let moved = false;
    for (let i = 0; i < count; i++) {
      const ix = i * 2;
      const iy = ix + 1;
      const ax = pointsM[ix];
      const ay = pointsM[iy];
      const cx = Math.floor(ax / cell);
      const cy = Math.floor(ay / cell);

      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const list = buckets.get(`${cx + ox},${cy + oy}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const j = list[k];
            if (j <= i) continue;
            const jx = j * 2;
            const jy = jx + 1;
            let dx = pointsM[jx] - ax;
            let dy = pointsM[jy] - ay;
            let dSq = dx * dx + dy * dy;
            if (dSq >= minDistSq) continue;

            moved = true;
            if (dSq < 1e-8) {
              const angle = ((i * 2654435761) % 360) * (Math.PI / 180);
              dx = Math.cos(angle);
              dy = Math.sin(angle);
              dSq = 1;
            }
            const d = Math.sqrt(dSq);
            const push = (minDistM - d) * 0.35;
            const nx = (dx / d) * push;
            const ny = (dy / d) * push;
            dispX[i] -= nx;
            dispY[i] -= ny;
            dispX[j] += nx;
            dispY[j] += ny;
          }
        }
      }
    }

    if (!moved) break;

    for (let i = 0; i < count; i++) {
      pointsM[i * 2] += dispX[i];
      pointsM[i * 2 + 1] += dispY[i];
      if (boxes.length) {
        const [px, py] = pushOutOfAssets(pointsM[i * 2], pointsM[i * 2 + 1], clearanceM, boxes);
        pointsM[i * 2] = px;
        pointsM[i * 2 + 1] = py;
      }
    }
  }

  return pointsM;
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
