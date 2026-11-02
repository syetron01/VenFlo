import { describe, expect, it } from 'vitest';
import mobile from '../../../venflo-mobile/src/data/assetArtwork.json';
import mobileAliases from '../../../venflo-mobile/src/data/assetArtworkAliases.json';
import aliases from '../data/assetArtworkAliases.json';
import { ARTWORK_CATALOG, loadArtwork, resolveArtwork, normalizeArtworkUpload } from './assetArtwork';

describe('asset artwork compatibility', () => {
  it('renders the custom Long Table using the same fallback on both platforms', () => {
    expect(mobileAliases).toEqual(aliases);
    expect(resolveArtwork({ Asset_Name: ' Long   Table ', Asset_ArtworkKey: null }).key).toBe('rectangular-table');
    expect(resolveArtwork({ name: 'Long Table' }).key).toBe('rectangular-table');
    expect(resolveArtwork({ name: 'Long Table', artwork_key: 'folding-chair' }).key).toBe('folding-chair');
  });
  it('ships identical, complete catalogs on web and mobile', () => {
    expect(mobile).toEqual(ARTWORK_CATALOG);
    expect(new Set(ARTWORK_CATALOG.map(item => item.key)).size).toBe(13);
    for (const item of ARTWORK_CATALOG) {
      expect(resolveArtwork({ Asset_Name: item.name }).key).toBe(item.key);
      expect(item.svg).toContain('viewBox=');
    }
  });

  it('keeps renamed assets mapped by stable key and accepts public brief fields', () => {
    expect(resolveArtwork({ Asset_ArtworkKey: 'folding-chair', Asset_Name: 'My chair' }).key).toBe('folding-chair');
    expect(resolveArtwork({ artwork_key: 'registration-desk', name: 'Front desk' }).key).toBe('registration-desk');
    expect(resolveArtwork({ artwork_key: 'invalid', name: 'Registration Desk' })).toBeNull();
    expect(resolveArtwork({ Asset_Name: 'Unknown furniture' })).toBeNull();
  });

  it('custom pixels take precedence over the built-in drawing', () => {
    const src = 'data:image/png;base64,example';
    expect(resolveArtwork({ Asset_ArtworkKey: 'round-table', Asset_ArtworkImage: src }).src).toBe(src);
    expect(resolveArtwork({ artwork_image: src }).src).toBe(src);
  });

  it('preserves custom SVG vectors and recognizes them on public briefs', async () => {
    const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><title>Café</title><rect width="80" height="40" /></svg>';
    const src = await normalizeArtworkUpload(new File([xml], 'desk.svg', { type: 'image/svg+xml' }));
    expect(Buffer.from(src.split(',')[1], 'base64').toString('utf8')).toBe(xml);
    expect(resolveArtwork({ Asset_ArtworkImage: src, Asset_ArtworkKey: 'round-table' }).src).toBe(src);
    expect(resolveArtwork({ artwork_image: src }).src).toBe(src);
  });

  it('recognizes SVGs by extension and rejects large vector uploads', async () => {
    expect(await normalizeArtworkUpload(new File(['<svg/>'], 'DESK.SVG'))).toMatch(/^data:image\/svg\+xml;base64,/);
    await expect(normalizeArtworkUpload(new File(['a'.repeat(1024 * 1024 + 1)], 'big.svg'))).rejects.toThrow('1 MB');
  });

  it('loads repeated artwork once and resolves failures to the footprint fallback', async () => {
    let requests = 0;
    const OriginalImage = window.Image;
    window.Image = class {
      set src(value) { requests++; queueMicrotask(() => value === 'broken-test-artwork' ? this.onerror() : this.onload()); }
    };
    try {
      const first = loadArtwork('cached-test-artwork');
      expect(loadArtwork('cached-test-artwork')).toBe(first);
      expect(await first).toBeTruthy();
      expect(await loadArtwork('broken-test-artwork')).toBeNull();
      expect(requests).toBe(2);
    } finally { window.Image = OriginalImage; }
  });
});
