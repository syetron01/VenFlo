import { useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Rect, Group, Text, Transformer } from 'react-konva';
import {
  addPlacement, updatePlacement, removePlacement,
  autoArrange, clearCanvas,
} from '../../store/projectSlice';

const SCALE = 25; // pixels per meter
const VENUE_W = 20; // meters
const VENUE_H = 15; // meters

const categoryColors = {
  'Furniture & Seating': '#8B4513',
  'Structures': '#4169E1',
  'Signage & Safety': '#FF0000',
};

function AssetShape({ placement, isSelected, onSelect, onChange, asset }) {
  const shapeRef = useRef(null);

  const x = placement.AsstP_X * SCALE;
  const y = placement.AsstP_Y * SCALE;
  const w = (placement.AsstP_Width || asset?.Asset_Dimensions?.width || 1) * SCALE;
  const h = (placement.AsstP_Height || asset?.Asset_Dimensions?.height || 1) * SCALE;

  const color = asset?.Asset_Color || '#888888';

  return (
    <Group
      ref={shapeRef}
      x={x}
      y={y}
      draggable
      onClick={onSelect}
      onTap={onSelect}
      onDragEnd={(e) => {
        onChange({
          AsstP_X: Math.round(e.target.x() / SCALE * 10) / 10,
          AsstP_Y: Math.round(e.target.y() / SCALE * 10) / 10,
        });
      }}
    >
      <Rect
        width={w}
        height={h}
        fill={color}
        stroke={isSelected ? '#e8a838' : '#333'}
        strokeWidth={isSelected ? 3 : 1}
        cornerRadius={2}
        opacity={0.85}
      />
      <Text
        text={placement.AsstP_Label || asset?.Asset_Name || ''}
        fontSize={10}
        fill="white"
        width={w}
        height={h}
        align="center"
        verticalAlign="middle"
        wrap="char"
      />
    </Group>
  );
}

export default function LayoutEditor() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects, placements } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);

  const project = projects.find((p) => p.Proj_ID === id);
  const projectPlacements = placements[id] || [];
  const venueType = venueTypes.find((v) => v.VenuT_ID === project?.Proj_VenueTypeID) || venueTypes[0];

  const [selectedId, setSelectedId] = useState(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [activeCategory, setActiveCategory] = useState('Furniture & Seating');
  const [propertiesPanel, setPropertiesPanel] = useState(null); // { placement, asset }

  const selectedPlacement = projectPlacements.find((p) => p.AsstP_ID === selectedId);
  const selectedAsset = selectedPlacement ? assets.find((a) => a.Asset_ID === selectedPlacement.AsstP_AssetID) : null;

  const categories = [...new Set(assets.map((a) => a.Asset_Category))];

  const handleSelect = (placementId) => {
    setSelectedId(placementId);
    const p = projectPlacements.find((pl) => pl.AsstP_ID === placementId);
    if (p) {
      const a = assets.find((as) => as.Asset_ID === p.AsstP_AssetID);
      setPropertiesPanel({ ...p, asset: a });
    }
  };

  const handleStageClick = (e) => {
    // Deselect when clicking on empty stage
    if (e.target === e.target.getStage()) {
      setSelectedId(null);
      setPropertiesPanel(null);
    }
  };

  const handleDropFromPalette = (asset) => {
    dispatch(addPlacement({
      projectId: id,
      placement: {
        AsstP_AssetID: asset.Asset_ID,
        AsstP_X: 1 + Math.random() * 5,
        AsstP_Y: 1 + Math.random() * 5,
        AsstP_Rotation: 0,
        AsstP_Width: asset.Asset_Dimensions.width,
        AsstP_Height: asset.Asset_Dimensions.height,
        AsstP_Label: asset.Asset_Name,
      },
    }));
  };

  const handleAutoArrange = () => {
    dispatch(autoArrange({ projectId: id }));
    setSelectedId(null);
    setPropertiesPanel(null);
  };

  const handleClearCanvas = () => {
    dispatch(clearCanvas({ projectId: id }));
    setShowClearConfirm(false);
    setSelectedId(null);
    setPropertiesPanel(null);
  };

  const handlePropertyChange = (field, value) => {
    if (!selectedId) return;
    dispatch(updatePlacement({ projectId: id, placementId: selectedId, updates: { [field]: value } }));
    if (propertiesPanel) {
      setPropertiesPanel({ ...propertiesPanel, [field]: value });
    }
  };

  const isFree = currentUser?.User_Tier === 'free';

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-venflo-gray-500 mb-4">Project not found. Create one first.</p>
        <Link to="/planner/projects/new" className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm">Create Project</Link>
      </div>
    );
  }

  return (
    <div className="flex gap-4 h-[calc(100vh-10rem)]">
      {/* Left: Asset Palette */}
      <div className="w-56 bg-white rounded-xl border border-venflo-gray-200 flex flex-col overflow-hidden flex-shrink-0">
        <div className="p-3 border-b border-venflo-gray-200">
          <h3 className="text-sm font-semibold text-venflo-gray-900">Asset Library</h3>
          <p className="text-[10px] text-venflo-gray-500">{isFree ? 'Standard Only' : 'Standard + Pro'}</p>
        </div>
        <div className="flex border-b border-venflo-gray-200">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`flex-1 text-[10px] py-1.5 font-medium transition-colors ${
                activeCategory === cat ? 'bg-venflo-blue text-white' : 'text-venflo-gray-500 hover:bg-venflo-gray-50'
              }`}
            >
              {cat.split(' & ')[0]}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-auto p-2 space-y-1">
          {assets
            .filter((a) => a.Asset_Category === activeCategory)
            .filter((a) => !isFree || !a.Asset_IsPro)
            .map((asset) => (
              <button
                key={asset.Asset_ID}
                onClick={() => handleDropFromPalette(asset)}
                className={`w-full text-left p-2 rounded-lg text-xs transition-colors hover:bg-venflo-gray-100 flex items-center gap-2 ${
                  isFree && asset.Asset_IsPro ? 'opacity-40 cursor-not-allowed' : ''
                }`}
                disabled={isFree && asset.Asset_IsPro}
              >
                <span
                  className="w-3 h-3 rounded-sm flex-shrink-0"
                  style={{ backgroundColor: asset.Asset_Color }}
                />
                <div className="min-w-0">
                  <p className="truncate font-medium">{asset.Asset_Name}</p>
                  <p className="text-[10px] text-venflo-gray-500">
                    {asset.Asset_Dimensions.width}m × {asset.Asset_Dimensions.height}m
                  </p>
                </div>
                {asset.Asset_IsPro && <span className="text-[10px] bg-venflo-accent/20 text-venflo-accent px-1 rounded ml-auto">PRO</span>}
              </button>
            ))}
        </div>
      </div>

      {/* Center: Canvas */}
      <div className="flex-1 bg-white rounded-xl border border-venflo-gray-200 overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-4 py-2 border-b border-venflo-gray-200 bg-venflo-gray-50">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-venflo-gray-900">{project.Proj_Name}</h2>
            <span className="text-[10px] text-venflo-gray-500">
              {venueType?.VenuT_Name || 'Custom'} — {VENUE_W}m × {VENUE_H}m
            </span>
          </div>
          <div className="flex gap-2">
            <Link to={`/planner/projects/${id}/compliance`}
              className="text-xs px-3 py-1.5 bg-venflo-gray-100 text-venflo-gray-700 rounded hover:bg-venflo-gray-200">
              Compliance →
            </Link>
            <button onClick={handleAutoArrange}
              className="text-xs px-3 py-1.5 bg-venflo-blue text-white rounded hover:bg-venflo-blue-light">
              Auto-Arrange
            </button>
            <button onClick={() => setShowClearConfirm(true)}
              className="text-xs px-3 py-1.5 bg-red-50 text-venflo-red rounded hover:bg-red-100">
              Clear Canvas
            </button>
          </div>
        </div>

        {showClearConfirm && (
          <div className="bg-red-50 border-b border-red-200 px-4 py-2 flex items-center justify-between text-sm">
            <span className="text-red-800">⚠ This will remove all placed assets. This action cannot be undone.</span>
            <div className="flex gap-2">
              <button onClick={() => setShowClearConfirm(false)}
                className="text-xs px-3 py-1 bg-white border border-red-300 rounded hover:bg-red-50">Cancel</button>
              <button onClick={handleClearCanvas}
                className="text-xs px-3 py-1 bg-venflo-red text-white rounded hover:bg-red-700">Yes, Clear All</button>
            </div>
          </div>
        )}

        <div className="flex-1 relative">
          <Stage
            width={VENUE_W * SCALE + 60}
            height={VENUE_H * SCALE + 60}
            onClick={handleStageClick}
            onTap={handleStageClick}
            style={{ margin: '0 auto' }}
          >
            <Layer>
              {/* Grid background */}
              {Array.from({ length: VENUE_W + 1 }).map((_, i) => (
                <Rect key={`vg${i}`} x={i * SCALE} y={0} width={1} height={VENUE_H * SCALE} fill="#e5e7eb" opacity={i % 5 === 0 ? 0.6 : 0.3} />
              ))}
              {Array.from({ length: VENUE_H + 1 }).map((_, i) => (
                <Rect key={`hg${i}`} x={0} y={i * SCALE} width={VENUE_W * SCALE} height={1} fill="#e5e7eb" opacity={i % 5 === 0 ? 0.6 : 0.3} />
              ))}
              {/* Venue boundary */}
              <Rect x={0} y={0} width={VENUE_W * SCALE} height={VENUE_H * SCALE} stroke="#1e3a5f" strokeWidth={3} fill="none" />
              {/* Exit markers */}
              <Rect x={-8} y={VENUE_H * SCALE * 0.4} width={8} height={20} fill="#27ae60" />
              <Rect x={VENUE_W * SCALE} y={VENUE_H * SCALE * 0.4} width={8} height={20} fill="#27ae60" />
              {/* Placements */}
              {projectPlacements.map((p) => {
                const asset = assets.find((a) => a.Asset_ID === p.AsstP_AssetID);
                if (!asset) return null;
                return (
                  <AssetShape
                    key={p.AsstP_ID}
                    placement={p}
                    asset={asset}
                    isSelected={selectedId === p.AsstP_ID}
                    onSelect={() => handleSelect(p.AsstP_ID)}
                    onChange={(updates) => dispatch(updatePlacement({ projectId: id, placementId: p.AsstP_ID, updates }))}
                  />
                );
              })}
            </Layer>
          </Stage>
        </div>
      </div>

      {/* Right: Properties Panel */}
      <div className="w-56 bg-white rounded-xl border border-venflo-gray-200 flex flex-col overflow-hidden flex-shrink-0">
        <div className="p-3 border-b border-venflo-gray-200">
          <h3 className="text-sm font-semibold text-venflo-gray-900">Properties</h3>
        </div>
        {selectedPlacement && selectedAsset ? (
          <div className="flex-1 overflow-auto p-3 space-y-3 text-xs">
            <div>
              <p className="font-semibold text-venflo-gray-900">{selectedAsset.Asset_Name}</p>
              <p className="text-venflo-gray-500">{selectedAsset.Asset_Category}</p>
            </div>
            <div>
              <label className="block text-venflo-gray-500 mb-0.5">Label</label>
              <input
                type="text"
                value={selectedPlacement.AsstP_Label || ''}
                onChange={(e) => handlePropertyChange('AsstP_Label', e.target.value)}
                className="w-full px-2 py-1 border border-venflo-gray-300 rounded text-xs outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-venflo-gray-500 mb-0.5">X (m)</label>
                <input type="number" step="0.1" value={selectedPlacement.AsstP_X}
                  onChange={(e) => handlePropertyChange('AsstP_X', parseFloat(e.target.value) || 0)}
                  className="w-full px-2 py-1 border border-venflo-gray-300 rounded text-xs outline-none" />
              </div>
              <div>
                <label className="block text-venflo-gray-500 mb-0.5">Y (m)</label>
                <input type="number" step="0.1" value={selectedPlacement.AsstP_Y}
                  onChange={(e) => handlePropertyChange('AsstP_Y', parseFloat(e.target.value) || 0)}
                  className="w-full px-2 py-1 border border-venflo-gray-300 rounded text-xs outline-none" />
              </div>
              <div>
                <label className="block text-venflo-gray-500 mb-0.5">Width (m)</label>
                <input type="number" step="0.1" value={selectedPlacement.AsstP_Width}
                  onChange={(e) => handlePropertyChange('AsstP_Width', parseFloat(e.target.value) || 0)}
                  className="w-full px-2 py-1 border border-venflo-gray-300 rounded text-xs outline-none" />
              </div>
              <div>
                <label className="block text-venflo-gray-500 mb-0.5">Height (m)</label>
                <input type="number" step="0.1" value={selectedPlacement.AsstP_Height}
                  onChange={(e) => handlePropertyChange('AsstP_Height', parseFloat(e.target.value) || 0)}
                  className="w-full px-2 py-1 border border-venflo-gray-300 rounded text-xs outline-none" />
              </div>
            </div>
            <div>
              <label className="block text-venflo-gray-500 mb-0.5">Rotation (°)</label>
              <input type="number" step="5" value={selectedPlacement.AsstP_Rotation || 0}
                onChange={(e) => handlePropertyChange('AsstP_Rotation', parseInt(e.target.value) || 0)}
                className="w-full px-2 py-1 border border-venflo-gray-300 rounded text-xs outline-none" />
            </div>
            <button
              onClick={() => {
                dispatch(removePlacement({ projectId: id, placementId: selectedId }));
                setSelectedId(null);
                setPropertiesPanel(null);
              }}
              className="w-full py-1.5 bg-red-50 text-venflo-red rounded text-xs font-semibold hover:bg-red-100"
            >
              Remove Asset
            </button>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-4 text-center text-xs text-venflo-gray-500">
            Select an asset on the canvas to view and edit its properties.
          </div>
        )}
      </div>
    </div>
  );
}
