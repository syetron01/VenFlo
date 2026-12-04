import { memo, useMemo } from 'react';

function IconEye({ off = false }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className={off ? 'opacity-35' : ''}>
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function IconDrag() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
      <circle cx="8" cy="6" r="1.4" fill="currentColor" />
      <circle cx="8" cy="12" r="1.4" fill="currentColor" />
      <circle cx="8" cy="18" r="1.4" fill="currentColor" />
      <circle cx="16" cy="6" r="1.4" fill="currentColor" />
      <circle cx="16" cy="12" r="1.4" fill="currentColor" />
      <circle cx="16" cy="18" r="1.4" fill="currentColor" />
    </svg>
  );
}

/**
 * EditorLayersPanel — memoized Layers drawer.
 *
 * Uses O(1) `assetById` lookups and skips rebuilding layer rows when closed
 * or when unrelated editor state changes.
 */
function EditorLayersPanel({
  open,
  onClose,
  projectPlacements,
  assetById,
  selectedIdSet,
  hiddenLayers,
  onToggleLayer,
  onSelectGroup,
}) {
  const layerGroups = useMemo(() => {
    const map = new Map();
    for (const p of projectPlacements) {
      const a = assetById.get(String(p.AsstP_AssetID));
      const name = a?.Asset_Name || p.AsstP_Label || 'Unknown';
      if (!map.has(name)) map.set(name, []);
      map.get(name).push(p);
    }
    return [...map.entries()];
  }, [projectPlacements, assetById]);

  return (
    <div
      id="editor-layers"
      data-open={open}
      data-canvas-ui=""
      hidden={!open}
      className="editor-layers bg-white border border-venflo-border rounded-xl p-3.5 flex flex-col overflow-y-auto"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-bold text-venflo-text-soft uppercase">Layers</p>
        <button aria-label="Close layers" onClick={onClose} className="h-7 w-7 rounded-md hover:bg-venflo-navy-tint">×</button>
      </div>

      {/* Venue structure layer */}
      <div className="flex items-center gap-2 px-1.5 py-2 rounded-[7px] text-[12.5px] cursor-pointer hover:bg-[#F7F8FC]">
        <span className="text-venflo-text-soft flex-shrink-0 cursor-grab"><IconDrag /></span>
        <span className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-venflo-text">Walls &amp; Structure</span>
        <span className="flex-shrink-0 cursor-pointer text-venflo-text-soft" onClick={() => onToggleLayer('walls')}>
          <IconEye off={hiddenLayers.walls} />
        </span>
      </div>

      {/* Placements as layers, grouped by asset name */}
      {layerGroups.map(([name, items]) => (
        <div
          key={name}
          className={`flex items-center gap-2 px-1.5 py-2 rounded-[7px] text-[12.5px] cursor-pointer hover:bg-[#F7F8FC] ${items.some((p) => selectedIdSet.has(String(p.AsstP_ID))) ? 'bg-venflo-navy-tint text-venflo-blue font-bold' : ''}`}
          onClick={(event) => { if (items.length > 0) onSelectGroup(items[0].AsstP_ID, event.shiftKey); }}
        >
          <span className="text-venflo-text-soft flex-shrink-0 cursor-grab"><IconDrag /></span>
          <span className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
            {name}{items.length > 1 ? ` (x${items.length})` : ''}
          </span>
          <span
            className="flex-shrink-0 cursor-pointer text-venflo-text-soft"
            onClick={(e) => { e.stopPropagation(); onToggleLayer(name); }}
          >
            <IconEye off={hiddenLayers[name]} />
          </span>
        </div>
      ))}

      {projectPlacements.length === 0 && (
        <p className="text-[11px] text-venflo-text-soft px-1.5 py-2">No assets placed yet. Drag from the Asset panel.</p>
      )}
    </div>
  );
}

export default memo(EditorLayersPanel);
