import { memo, useMemo } from 'react';
import AssetThumbnail from '../../components/AssetThumbnail';
import { DYNAMIC_ASSET_CATEGORY } from './dynamicAssets';

function IconSearch() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6" />
      <path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * AssetCatalogPanel — memoized browse catalog for the Layout Editor sidebar.
 *
 * Isolates the category grid and AssetThumbnail cards from selection, drag,
 * and properties state so clicking or editing placed assets never re-renders
 * the catalog DOM tree.
 */
function AssetCatalogPanel({
  visible,
  assetSearch,
  onSearchChange,
  standardAssets,
  isFree,
  onProAssetClick,
  draggingPaletteAssetRef,
  lastDropSnapKeyRef,
  blankDragImageRef,
  onDragEnd,
  onPlaceAsset,
}) {
  const groupedCategories = useMemo(() => {
    const map = new Map();
    for (const asset of standardAssets) {
      const cat = asset.Asset_Category;
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push(asset);
    }
    const rank = (cat) => (cat === DYNAMIC_ASSET_CATEGORY ? 0 : cat === 'Furniture & Seating' ? 1 : 2);
    return [...map.entries()].sort(([a], [b]) => rank(a) - rank(b));
  }, [standardAssets]);

  return (
    <div className={`${visible ? 'flex' : 'hidden'} p-4 flex-1 flex flex-col min-h-0 overflow-hidden`}>
      <div id="asset-browse-view" className="flex flex-1 flex-col min-h-0 h-full overflow-hidden">
        <div className="h-full overflow-y-auto">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Search Assets</p>
          <div className="relative mb-4">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-venflo-text-soft"><IconSearch /></span>
            <input
              type="text"
              value={assetSearch}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full border border-venflo-border rounded-lg pl-8 pr-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue"
              placeholder="Search furniture, structures…"
            />
          </div>

          {groupedCategories.map(([cat, items]) => (
            <div key={cat} className="mb-4">
              <div className="mt-3.5 mb-1.5 flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">{cat}</p>
                {cat === DYNAMIC_ASSET_CATEGORY && (
                  <span className="rounded-full bg-venflo-blue-tint px-1.5 py-0.5 text-[9.5px] font-semibold text-venflo-blue">Custom chairs</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {items.map((asset) => {
                  const locked = isFree && asset.Asset_IsPro;
                  return (
                  <button
                    key={asset.Asset_ID}
                    draggable
                    onDragStart={(e) => {
                      if (locked) {
                        e.preventDefault();
                        onProAssetClick?.(asset);
                        return;
                      }
                      draggingPaletteAssetRef.current = asset;
                      lastDropSnapKeyRef.current = null;
                      if (blankDragImageRef.current) {
                        e.dataTransfer.setDragImage?.(blankDragImageRef.current, 0, 0);
                      }
                      e.dataTransfer.setData('application/venflo-asset', String(asset.Asset_ID));
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onDragEnd={onDragEnd}
                    onClick={() => (locked ? onProAssetClick?.(asset) : onPlaceAsset(asset))}
                    aria-label={locked ? `${asset.Asset_Name} — Pro asset, upgrade to place` : asset.Asset_Name}
                    title={locked
                      ? `${asset.Asset_Name} is a Pro asset. Upgrade to Premium to place it.`
                      : `Drag ${asset.Asset_Name} onto the plan, or click to place it in the centre`}
                    className="relative border border-venflo-border rounded-lg p-2.5 flex flex-col items-center gap-1.5 cursor-grab active:cursor-grabbing text-center hover:border-venflo-blue hover:bg-venflo-navy-tint transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none"
                  >
                    {asset.Asset_IsPro && (
                      <span
                        className="absolute right-1 top-1 rounded-full bg-venflo-accent px-1.5 py-[1px] font-['JetBrains_Mono'] text-[8.5px] font-bold uppercase tracking-[0.08em] text-venflo-blue-dark ring-1 ring-venflo-accent/60"
                        aria-hidden="true"
                      >
                        Pro
                      </span>
                    )}
                    <AssetThumbnail asset={asset} className={`w-[32px] h-[32px] ${locked ? 'opacity-55' : ''}`} />
                    <span className={`text-[10.5px] font-semibold leading-tight ${locked ? 'text-venflo-text-soft' : 'text-venflo-text'}`}>{asset.Asset_Name}</span>
                  </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default memo(AssetCatalogPanel);
