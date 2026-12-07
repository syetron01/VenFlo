import { describe, it, expect } from 'vitest';
import {
  DYNAMIC_ASSET_CATEGORY,
  getDynamicAssetSpec,
  isDynamicAsset,
  normalizeDynamicConfig,
  computeDynamicLayout,
} from './dynamicAssets';
import { createPlacementAutosave } from './placementAutosave';

const ROUND_ASSET = {
  Asset_ID: 22,
  Asset_Name: 'Round Table',
  Asset_Category: DYNAMIC_ASSET_CATEGORY,
  Asset_ArtworkKey: 'dynamic-round-table',
};

const RECT_ASSET = {
  Asset_ID: 20,
  Asset_Name: 'Rectangular Table',
  Asset_Category: DYNAMIC_ASSET_CATEGORY,
  Asset_ArtworkKey: 'dynamic-rectangular-table',
};

const SQUARE_ASSET = {
  Asset_ID: 23,
  Asset_Name: 'Square Table',
  Asset_Category: DYNAMIC_ASSET_CATEGORY,
  Asset_ArtworkKey: 'dynamic-square-table',
};

const OVAL_ASSET = {
  Asset_ID: 21,
  Asset_Name: 'Oval Table',
  Asset_Category: DYNAMIC_ASSET_CATEGORY,
  Asset_ArtworkKey: 'dynamic-oval-table',
};

const STATIC_ASSET = {
  Asset_ID: 1,
  Asset_Name: 'Round Banquet Table',
  Asset_Category: 'Furniture & Seating',
  Asset_ArtworkKey: 'round-banquet-table',
};

describe('dynamicAssets', () => {
  it('identifies dynamic assets and ignores static ones', () => {
    expect(isDynamicAsset(ROUND_ASSET)).toBe(true);
    expect(isDynamicAsset(RECT_ASSET)).toBe(true);
    expect(isDynamicAsset(SQUARE_ASSET)).toBe(true);
    expect(isDynamicAsset(OVAL_ASSET)).toBe(true);
    expect(isDynamicAsset(STATIC_ASSET)).toBe(false);
    expect(isDynamicAsset(null)).toBe(false);
    expect(getDynamicAssetSpec(RECT_ASSET)?.supportsHeadChairs).toBe(true);
    expect(getDynamicAssetSpec(ROUND_ASSET)?.supportsHeadChairs).toBe(false);
  });

  it('normalizes and clamps chair counts and headChairs', () => {
    expect(normalizeDynamicConfig(ROUND_ASSET, null)).toEqual({ chairs: 0, headChairs: false });
    expect(normalizeDynamicConfig(ROUND_ASSET, { chairs: -5 })).toEqual({ chairs: 0, headChairs: false });
    expect(normalizeDynamicConfig(ROUND_ASSET, { chairs: 99 })).toEqual({ chairs: 16, headChairs: false });
    expect(normalizeDynamicConfig(ROUND_ASSET, { chairs: 7.6 })).toEqual({ chairs: 8, headChairs: false });
    expect(normalizeDynamicConfig(RECT_ASSET, null)).toEqual({ chairs: 0, headChairs: false });
    expect(normalizeDynamicConfig(RECT_ASSET, { chairs: 10, headChairs: true })).toEqual({
      chairs: 10,
      headChairs: true,
    });
    expect(normalizeDynamicConfig(SQUARE_ASSET, { chairs: 20 })).toEqual({ chairs: 8, headChairs: false });
  });

  it('renders bare tables filling footprint when chairs is 0', () => {
    const round = computeDynamicLayout('round', 150, 150, { chairs: 0 });
    expect(round.chairs).toHaveLength(0);
    expect(round.table.kind).toBe('round');
    expect(round.table.rx).toBeGreaterThan(60);

    const rect = computeDynamicLayout('rect', 240, 90, { chairs: 0, headChairs: false });
    expect(rect.chairs).toHaveLength(0);
    expect(rect.table.kind).toBe('rect');
    expect(rect.table.w).toBeGreaterThan(200);
    expect(rect.table.h).toBeGreaterThan(75);
  });

  it('keeps tabletop and all chairs inside fixed W x H bounding box for all 4 shapes', () => {
    const cases = [
      ['round', { chairs: 8 }, 150, 150],
      ['round', { chairs: 16 }, 150, 150],
      ['rect', { chairs: 8, headChairs: false }, 240, 90],
      ['rect', { chairs: 10, headChairs: true }, 240, 90],
      ['square', { chairs: 4 }, 120, 120],
      ['square', { chairs: 8 }, 120, 120],
      ['oval', { chairs: 10 }, 240, 120],
    ];

    for (const [kind, cfg, w, h] of cases) {
      const layout = computeDynamicLayout(kind, w, h, cfg);
      expect(layout.chairs).toHaveLength(cfg.chairs);
      for (const chair of layout.chairs) {
        expect(chair.x).toBeGreaterThanOrEqual(0);
        expect(chair.x).toBeLessThanOrEqual(w);
        expect(chair.y).toBeGreaterThanOrEqual(0);
        expect(chair.y).toBeLessThanOrEqual(h);
      }
    }
  });

  it('places 2 head chairs on the short ends when headChairs is enabled on Rectangular Table', () => {
    const layout = computeDynamicLayout('rect', 240, 90, { chairs: 6, headChairs: true });
    expect(layout.chairs).toHaveLength(6);
    const leftChair = layout.chairs.find((c) => c.x < layout.table.x);
    const rightChair = layout.chairs.find((c) => c.x > layout.table.x + layout.table.w);
    expect(leftChair).toBeTruthy();
    expect(rightChair).toBeTruthy();
  });

  it('deduplicates identical AsstP_Config objects in placementAutosave', async () => {
    const writes = [];
    const autosave = createPlacementAutosave({
      delay: 10,
      write: async (id, patch) => { writes.push({ id, patch }); },
    });
    autosave.enqueue(1, { AsstP_Config: { chairs: 6, headChairs: false } }, { AsstP_Config: { chairs: 6, headChairs: false } });
    await autosave.flush();
    expect(writes).toHaveLength(0);

    autosave.enqueue(1, { AsstP_Config: { chairs: 8, headChairs: false } }, { AsstP_Config: { chairs: 6, headChairs: false } });
    await autosave.flush();
    expect(writes).toEqual([{ id: 1, patch: { AsstP_Config: { chairs: 8, headChairs: false } } }]);
  });
});
