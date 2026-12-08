export const DYNAMIC_ASSET_CATEGORY = 'Dynamic Assets';

export const DYNAMIC_ASSET_SPECS = {
  'dynamic-round-table': {
    kind: 'round',
    defaultChairs: 0,
    maxChairs: 16,
    presets: [0, 4, 6, 8, 10, 12],
    supportsHeadChairs: false,
  },
  'dynamic-rectangular-table': {
    kind: 'rect',
    defaultChairs: 0,
    maxChairs: 20,
    presets: [0, 4, 6, 8, 10, 12],
    supportsHeadChairs: true,
  },
  'dynamic-square-table': {
    kind: 'square',
    defaultChairs: 0,
    maxChairs: 8,
    presets: [0, 2, 4, 8],
    supportsHeadChairs: false,
  },
  'dynamic-oval-table': {
    kind: 'oval',
    defaultChairs: 0,
    maxChairs: 16,
    presets: [0, 4, 6, 8, 10, 12],
    supportsHeadChairs: false,
  },
};

export function getDynamicAssetSpec(asset) {
  const key = asset?.Asset_ArtworkKey || asset?.artwork_key;
  if (!key) return null;
  return DYNAMIC_ASSET_SPECS[key] || null;
}

export function isDynamicAsset(asset) {
  return Boolean(getDynamicAssetSpec(asset));
}

/** Per-placement colour overrides stored beside the seating config. */
export const COLOR_CONFIG_KEYS = ['insideColor', 'outlineColor', 'assetColor'];

function pickColors(config) {
  const colors = {};
  for (const key of COLOR_CONFIG_KEYS) {
    const value = config?.[key];
    if (typeof value === 'string' && value) colors[key] = value;
  }
  return colors;
}

export function normalizeDynamicConfig(asset, config) {
  const spec = getDynamicAssetSpec(asset);
  if (!spec) return null;
  const rawChairs = Number(config?.chairs ?? spec.defaultChairs);
  const chairs = Number.isFinite(rawChairs)
    ? Math.max(0, Math.min(spec.maxChairs, Math.round(rawChairs)))
    : spec.defaultChairs;
  return {
    ...pickColors(config),
    chairs,
    headChairs: spec.supportsHeadChairs ? Boolean(config?.headChairs) : false,
  };
}

/**
 * Compute procedural tabletop & chair positions inside a fixed W × H pixel box.
 * Every chair is returned as { x, y, w, h, rotation } where (x, y) is the chair
 * center and rotation=0 faces UP (backrest on bottom), so chairs face inward.
 */
export function computeDynamicLayout(kind, width, height, config = {}) {
  const w = Math.max(8, Number(width) || 1);
  const h = Math.max(8, Number(height) || 1);
  const count = Math.max(0, Math.round(Number(config?.chairs) || 0));
  const headChairs = Boolean(config?.headChairs);
  const minSide = Math.min(w, h);
  const pad = Math.max(1.5, minSide * 0.04);

  if (count === 0) {
    const tw = Math.max(4, w - pad * 2);
    const th = Math.max(4, h - pad * 2);
    return {
      table: { kind, x: pad, y: pad, w: tw, h: th, cx: w / 2, cy: h / 2, rx: tw / 2, ry: th / 2 },
      chairs: [],
    };
  }

  const baseChair = Math.max(5, Math.min(minSide * 0.22, 16));
  const chairD = baseChair * 0.82;
  const gap = Math.max(1.5, chairD * 0.16);
  const inset = chairD + gap + pad * 0.5;
  const chairs = [];

  if (kind === 'round' || kind === 'oval') {
    const rx = Math.max(w * 0.22, w / 2 - inset);
    const ry = Math.max(h * 0.22, h / 2 - inset);
    const cx = w / 2;
    const cy = h / 2;
    // Shrink chair width gently if many chairs crowd the perimeter
    const perimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
    const chairW = Math.max(4, Math.min(baseChair, (perimeter / Math.max(1, count)) * 0.78));
    const orbitX = rx + gap + chairD / 2;
    const orbitY = ry + gap + chairD / 2;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
      chairs.push({
        x: cx + Math.cos(angle) * orbitX,
        y: cy + Math.sin(angle) * orbitY,
        w: chairW,
        h: chairD,
        rotation: (angle * 180) / Math.PI - 90,
      });
    }
    return {
      table: { kind, x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, cx, cy, rx, ry },
      chairs,
    };
  }

  if (kind === 'rect') {
    const useHeads = headChairs && count >= 2;
    const sideCount = useHeads ? count - 2 : count;
    const topCount = Math.ceil(sideCount / 2);
    const bottomCount = Math.floor(sideCount / 2);
    const insetX = useHeads ? inset : pad;
    const insetY = topCount > 0 || bottomCount > 0 ? inset : pad;
    const tw = Math.max(w * 0.35, w - insetX * 2);
    const th = Math.max(h * 0.3, h - insetY * 2);
    const tx = (w - tw) / 2;
    const ty = (h - th) / 2;
    const maxLong = Math.max(1, topCount, bottomCount);
    const chairW = Math.max(4, Math.min(baseChair, (tw / maxLong) * 0.78));
    const headChairW = Math.max(4, Math.min(baseChair, th * 0.7));

    for (let i = 0; i < topCount; i++) {
      chairs.push({
        x: tx + ((i + 0.5) / topCount) * tw,
        y: ty - gap - chairD / 2,
        w: chairW,
        h: chairD,
        rotation: 180,
      });
    }
    for (let i = 0; i < bottomCount; i++) {
      chairs.push({
        x: tx + ((i + 0.5) / bottomCount) * tw,
        y: ty + th + gap + chairD / 2,
        w: chairW,
        h: chairD,
        rotation: 0,
      });
    }
    if (useHeads) {
      chairs.push({
        x: tx - gap - chairD / 2,
        y: ty + th / 2,
        w: headChairW,
        h: chairD,
        rotation: 90,
      });
      chairs.push({
        x: tx + tw + gap + chairD / 2,
        y: ty + th / 2,
        w: headChairW,
        h: chairD,
        rotation: -90,
      });
    }
    return {
      table: { kind, x: tx, y: ty, w: tw, h: th, cx: w / 2, cy: h / 2, rx: tw / 2, ry: th / 2 },
      chairs,
    };
  }

  // Square: distribute round-robin across top, right, bottom, left
  const sides = [0, 0, 0, 0];
  for (let i = 0; i < count; i++) sides[i % 4] += 1;
  const insetTop = sides[0] > 0 ? inset : pad;
  const insetRight = sides[1] > 0 ? inset : pad;
  const insetBottom = sides[2] > 0 ? inset : pad;
  const insetLeft = sides[3] > 0 ? inset : pad;
  const tw = Math.max(w * 0.35, w - insetLeft - insetRight);
  const th = Math.max(h * 0.35, h - insetTop - insetBottom);
  const tx = insetLeft;
  const ty = insetTop;
  const maxPerSide = Math.max(1, ...sides);
  const chairW = Math.max(4, Math.min(baseChair, (Math.min(tw, th) / maxPerSide) * 0.78));

  for (let i = 0; i < sides[0]; i++) {
    chairs.push({ x: tx + ((i + 0.5) / sides[0]) * tw, y: ty - gap - chairD / 2, w: chairW, h: chairD, rotation: 180 });
  }
  for (let i = 0; i < sides[1]; i++) {
    chairs.push({ x: tx + tw + gap + chairD / 2, y: ty + ((i + 0.5) / sides[1]) * th, w: chairW, h: chairD, rotation: -90 });
  }
  for (let i = 0; i < sides[2]; i++) {
    chairs.push({ x: tx + ((i + 0.5) / sides[2]) * tw, y: ty + th + gap + chairD / 2, w: chairW, h: chairD, rotation: 0 });
  }
  for (let i = 0; i < sides[3]; i++) {
    chairs.push({ x: tx - gap - chairD / 2, y: ty + ((i + 0.5) / sides[3]) * th, w: chairW, h: chairD, rotation: 90 });
  }

  return {
    table: { kind, x: tx, y: ty, w: tw, h: th, cx: tx + tw / 2, cy: ty + th / 2, rx: tw / 2, ry: th / 2 },
    chairs,
  };
}
