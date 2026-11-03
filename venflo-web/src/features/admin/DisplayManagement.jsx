import { useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  createAssetAsync, updateAssetAsync, deleteAssetAsync,
  fetchAssets, fetchVenueTypes,
  createVenueTypeAsync, updateVenueTypeAsync, deleteVenueTypeAsync, duplicateVenueTypeAsync,
} from '../../store/assetSlice';
import AssetThumbnail from '../../components/AssetThumbnail';
import { ARTWORK_CATALOG, normalizeArtworkUpload } from '../../utils/assetArtwork';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import AdminVenueTemplateCanvasEditor from './AdminVenueTemplateCanvasEditor';
import AssetBehaviorEditor from './AssetBehaviorEditor';
import { IconSearch } from '../../components/icons/Icons';
import { readBehavior } from '../../utils/assetBehavior';
import { canvasApi } from '../../api/endpoints';

const CATEGORY_CHIP = {
  'Furniture & Seating': 'bg-venflo-navy-tint text-venflo-blue',
  'Furniture': 'bg-venflo-navy-tint text-venflo-blue',
  'Structures': 'bg-venflo-blue-tint text-venflo-blue',
  'Structure': 'bg-venflo-blue-tint text-venflo-blue',
  'Signage & Safety': 'bg-venflo-accent-light text-venflo-accent',
  'Signage': 'bg-venflo-accent-light text-venflo-accent',
};

function structureSummary(vt) {
  const structure = vt.VenuT_StructuralData || {};
  const doors = (structure.doors || []).length;
  const windows = (structure.windows || []).length;
  const columns = (structure.columns || []).length;
  const partitions = (structure.partitions || []).length;
  if (!doors && !windows && !columns && !partitions) return 'Default openings';
  return `${doors} door(s) · ${windows} window(s) · ${columns} column(s)${partitions ? ` · ${partitions} partition(s)` : ''}`;
}

export default function DisplayManagement() {
  const dispatch = useDispatch();
  const { assets, venueTypes, venueTypeStatus, assetMutationStatus } = useSelector((state) => state.assets);
  const dtPrefs = useDateTimePrefs();

  // AdminLayout hydrates admin-only stores, but assets and venue types belong
  // to the shared canvas store. Load them here so this route also works when
  // opened directly or refreshed without first visiting a planner screen.
  useEffect(() => {
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
  }, [dispatch]);

  const [activeTab, setActiveTab] = useState('assets');

  /* Asset modal state */
  const [assetModal, setAssetModal] = useState(null); // { mode: 'create'|'edit', asset? }
  const [assetForm, setAssetForm] = useState({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false });
  const [assetSearch, setAssetSearch] = useState('');
  const [deleteAssetTarget, setDeleteAssetTarget] = useState(null);
  const [assetError, setAssetError] = useState('');
  const [uploadingArtwork, setUploadingArtwork] = useState(false);
  const [artworkFileName, setArtworkFileName] = useState('');
  const artworkInputRef = useRef(null);
  const [behaviorChanged, setBehaviorChanged] = useState(false);
  const assetSaving = assetMutationStatus === 'saving';

  /* Venue type state */
  const [vtModal, setVtModal] = useState(null); // { mode: 'create'|'edit', vt? }
  const [vtSearch, setVtSearch] = useState('');
  const [deleteVtTarget, setDeleteVtTarget] = useState(null);
  const [vtActionError, setVtActionError] = useState('');
  const [vtNotice, setVtNotice] = useState('');

  const filteredAssets = assets.filter((a) => !assetSearch || a.Asset_Name.toLowerCase().includes(assetSearch.toLowerCase()));
  const filteredVenueTypes = venueTypes.filter((v) => !vtSearch || v.VenuT_Name.toLowerCase().includes(vtSearch.toLowerCase()));

  /* ---------- Asset handlers ---------- */
  const openCreateAsset = () => {
    setAssetError('');
    setArtworkFileName('');
    setBehaviorChanged(false);
    setAssetForm({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false, Asset_ArtworkKey: null, Asset_ArtworkImage: null, Asset_BehaviorRules: '{"type":"barrier"}' });
    setAssetModal({ mode: 'create' });
  };

  const openEditAsset = (asset) => {
    setAssetError('');
    setArtworkFileName('');
    setBehaviorChanged(false);
    setAssetForm({ Asset_Name: asset.Asset_Name, Asset_Category: asset.Asset_Category, Asset_Dimensions: { ...asset.Asset_Dimensions }, Asset_Color: asset.Asset_Color || '#888888', Asset_IsPro: asset.Asset_IsPro, Asset_ArtworkKey: asset.Asset_ArtworkKey || null, Asset_ArtworkImage: asset.Asset_ArtworkImage || null, Asset_BehaviorRules: asset.Asset_BehaviorRules || null });
    setAssetModal({ mode: 'edit', asset });
  };

  const saveAsset = async () => {
    if (assetSaving || uploadingArtwork) return;
    if (!assetForm.Asset_Name.trim() || assetForm.Asset_Dimensions.width <= 0 || assetForm.Asset_Dimensions.height <= 0) {
      setAssetError('Enter a name and positive width and depth.');
      return;
    }
    const rules = readBehavior(assetForm.Asset_BehaviorRules);
    if (behaviorChanged) {
      const ranges = { seats: [1, 40], seat_radius: [0.2, 2], service_s: [1, 120], dwell_s: [10, 1800] };
      for (const [key, [min, max]] of Object.entries(ranges)) {
        if (rules[key] != null && (typeof rules[key] !== 'number' || !Number.isFinite(rules[key]) || rules[key] < min || rules[key] > max || (key === 'seats' && !Number.isInteger(rules[key])))) {
          setAssetError(key === 'seats' ? 'Seats per asset must be a whole number from 1 to 40.' : `Enter a value from ${min} to ${max} for ${key === 'seat_radius' ? 'seat offset' : key === 'service_s' ? 'service time' : 'visit time'}.`);
          return;
        }
      }
    }
    setAssetError('');
    const payload = {
      Asset_Name: assetForm.Asset_Name.trim(), Asset_Category: assetForm.Asset_Category,
      Asset_Width: assetForm.Asset_Dimensions.width, Asset_Length: assetForm.Asset_Dimensions.height,
      Asset_Color: assetForm.Asset_Color, Asset_IsPro: assetForm.Asset_IsPro,
      Asset_ArtworkKey: assetForm.Asset_ArtworkKey || null, Asset_ArtworkImage: assetForm.Asset_ArtworkImage || null,
      ...(behaviorChanged || assetModal.mode === 'create' ? { Asset_BehaviorRules: assetForm.Asset_BehaviorRules || null } : {}),
    };
    try {
      await dispatch(assetModal.mode === 'create' ? createAssetAsync(payload)
        : updateAssetAsync({ id: assetModal.asset.Asset_ID, payload })).unwrap();
      setAssetModal(null);
    } catch (err) { setAssetError(typeof err === 'string' ? err : err.message || 'Could not save the asset.'); }
  };

  const uploadArtwork = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadingArtwork(true);
    setAssetError('');
    try {
      const image = await normalizeArtworkUpload(file);
      const prepared = await canvasApi.prepareArtwork({ Asset_ArtworkImage: image });
      setAssetForm(form => ({ ...form, Asset_ArtworkImage: prepared.Asset_ArtworkImage, Asset_ArtworkKey: null }));
      setArtworkFileName(file.name);
    } catch (err) { setAssetError(err.message); }
    finally { setUploadingArtwork(false); }
  };

  const confirmDeleteAsset = async () => {
    setAssetError('');
    try {
      await dispatch(deleteAssetAsync(deleteAssetTarget.Asset_ID)).unwrap();
      setDeleteAssetTarget(null);
    } catch (err) { setAssetError(typeof err === 'string' ? err : err.message || 'Could not delete the asset.'); }
  };

  /* ---------- Venue type handlers (awaited; state comes from the server) ---------- */
  const openCreateVenueType = () => {
    setVtActionError('');
    setVtModal({ mode: 'create' });
  };

  const openEditVenueType = (vt) => {
    setVtActionError('');
    setVtModal({ mode: 'edit', vt });
  };

  const saveVenueType = async (payload) => {
    if (vtModal.mode === 'create') {
      await dispatch(createVenueTypeAsync(payload)).unwrap();
    } else {
      await dispatch(updateVenueTypeAsync({ id: vtModal.vt.VenuT_ID, payload })).unwrap();
    }
    setVtModal(null);
  };

  const duplicateVenueType = async (vt) => {
    setVtActionError('');
    setVtNotice('');
    try {
      const clone = await dispatch(duplicateVenueTypeAsync(vt.VenuT_ID)).unwrap();
      setVtNotice(`Duplicated as “${clone.VenuT_Name}” — it is immediately selectable by planners.`);
    } catch (err) {
      setVtActionError(typeof err === 'string' ? err : 'Could not duplicate the venue type. Try again.');
    }
  };

  const confirmDeleteVenueType = async () => {
    setVtActionError('');
    try {
      await dispatch(deleteVenueTypeAsync(deleteVtTarget.VenuT_ID)).unwrap();
      setDeleteVtTarget(null);
    } catch (err) {
      setDeleteVtTarget(null);
      setVtActionError(typeof err === 'string' ? err : 'Could not delete the venue type. Try again.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Display Management</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Manage the furniture, structures, and venue templates available across every project.</p>
        </div>
        <div className="flex gap-2.5">
          <button onClick={openCreateAsset}
            className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
            + Create New Asset
          </button>
          <button onClick={openCreateVenueType}
            className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light transition-colors">
            + Create New Venue Type
          </button>
        </div>
      </div>

      {/* Connected folder tabs */}
      <div>
        <div role="tablist" aria-label="Display management sections" className="flex items-end gap-1 overflow-x-auto overflow-y-hidden border-b border-venflo-border">
          <button
            type="button"
            role="tab"
            id="dm-assets-tab"
            aria-controls="dm-assets-panel"
            aria-selected={activeTab === 'assets'}
            onClick={() => setActiveTab('assets')}
            className={`relative -mb-px whitespace-nowrap rounded-t-lg border border-b px-4 py-2.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${
              activeTab === 'assets'
                ? 'z-10 border-venflo-blue border-b-venflo-blue bg-venflo-blue text-white'
                : 'border-venflo-border bg-[#F3F5FA] text-venflo-text-soft hover:bg-white'
            }`}
          >
            Assets Management
            <span className={`ml-1.5 text-[11px] font-normal tabular-nums ${activeTab === 'assets' ? 'text-white/80' : 'text-venflo-text-soft'}`}>{assets.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="dm-venues-tab"
            aria-controls="dm-venues-panel"
            aria-selected={activeTab === 'venues'}
            onClick={() => setActiveTab('venues')}
            className={`relative -mb-px whitespace-nowrap rounded-t-lg border border-b px-4 py-2.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${
              activeTab === 'venues'
                ? 'z-10 border-venflo-blue border-b-venflo-blue bg-venflo-blue text-white'
                : 'border-venflo-border bg-[#F3F5FA] text-venflo-text-soft hover:bg-white'
            }`}
          >
            Venue Management
            <span className={`ml-1.5 text-[11px] font-normal tabular-nums ${activeTab === 'venues' ? 'text-white/80' : 'text-venflo-text-soft'}`}>{venueTypes.length}</span>
          </button>
        </div>

        {/* ============ Assets Management ============ */}
        <div
          id="dm-assets-panel"
          role="tabpanel"
          aria-labelledby="dm-assets-tab"
          className={`overflow-hidden rounded-b-xl border-x border-b border-venflo-border bg-white ${activeTab === 'assets' ? '' : 'hidden'}`}
        >
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-venflo-gray-900">Assets Management</h2>
            <p className="text-[11.5px] text-venflo-text-soft">Furniture, structures, and signage available to place on any floor plan.</p>
          </div>
          <div className="relative w-72 max-w-full flex-shrink-0">
            <IconSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
            <input type="text" value={assetSearch} onChange={(e) => setAssetSearch(e.target.value)}
              placeholder="Search assets..." className="w-full py-2.5 pl-9 pr-3.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-[#FBFBFD] border-b border-venflo-border">
              <th className="px-5 py-2.5">Asset</th>
              <th className="px-5 py-2.5">Category</th>
              <th className="px-5 py-2.5">Dimensions</th>
              <th className="px-5 py-2.5">Type</th>
              <th className="px-5 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredAssets.map((a) => (
              <tr key={a.Asset_ID} className="border-b border-venflo-border last:border-b-0 hover:bg-[#FBFBFD]">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2.5">
                    <AssetThumbnail asset={a} className="w-10 h-10" />
                    <span className="text-[13px] font-semibold text-venflo-gray-900">{a.Asset_Name}</span>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${CATEGORY_CHIP[a.Asset_Category] || 'bg-venflo-navy-tint text-venflo-blue'}`}>
                    {a.Asset_Category?.replace(' & Seating', '')}
                  </span>
                </td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">{a.Asset_Dimensions.width}m × {a.Asset_Dimensions.height}m</td>
                <td className="px-5 py-3">
                  {a.Asset_IsPro
                    ? <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-venflo-accent-light text-venflo-accent">PRO</span>
                    : <span className="text-[11px] text-venflo-text-soft">Standard</span>}
                </td>
                <td className="px-5 py-3">
                  <div className="flex gap-3">
                    <button onClick={() => openEditAsset(a)} className="text-[12px] font-semibold text-venflo-blue hover:underline">Edit</button>
                    <button onClick={() => setDeleteAssetTarget(a)} className="text-[12px] font-semibold text-venflo-red hover:underline">Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-5 py-3 border-t border-venflo-border">
          <p className="text-[11.5px] text-venflo-text-soft">Showing {filteredAssets.length} of {assets.length} assets</p>
        </div>
      </div>

      {/* ============ Venue Type Management ============ */}
      <div
        id="dm-venues-panel"
        role="tabpanel"
        aria-labelledby="dm-venues-tab"
        className={`overflow-hidden rounded-b-xl border-x border-b border-venflo-border bg-white ${activeTab === 'venues' ? '' : 'hidden'}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-venflo-gray-900">Venue Type Management</h2>
            <p className="text-[11.5px] text-venflo-text-soft">Reusable structural templates planners choose from when starting a new project.</p>
          </div>
          <div className="relative w-72 max-w-full flex-shrink-0">
            <IconSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
            <input type="text" value={vtSearch} onChange={(e) => setVtSearch(e.target.value)}
              placeholder="Search venue types..." className="w-full py-2.5 pl-9 pr-3.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
        </div>

        {vtActionError && (
          <div role="alert" className="mx-5 mb-3 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {vtActionError}
          </div>
        )}
        {vtNotice && (
          <div className="mx-5 mb-3 rounded-lg border border-venflo-green/25 bg-venflo-green-tint p-3 text-[12.5px] font-semibold text-venflo-green">
            {vtNotice}
          </div>
        )}

        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-[#FBFBFD] border-b border-venflo-border">
              <th className="px-5 py-2.5">Venue Type</th>
              <th className="px-5 py-2.5">Shape</th>
              <th className="px-5 py-2.5">Dimensions</th>
              <th className="px-5 py-2.5">Max Capacity</th>
              <th className="px-5 py-2.5">Structure</th>
              <th className="px-5 py-2.5">Last Modified</th>
              <th className="px-5 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredVenueTypes.map((vt) => (
              <tr key={vt.VenuT_ID} className="border-b border-venflo-border last:border-b-0 hover:bg-[#FBFBFD]">
                <td className="px-5 py-3 text-[13px] font-semibold text-venflo-gray-900">{vt.VenuT_Name}</td>
                <td className="px-5 py-3">
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                    vt.VenuT_Shape === 'irregular' ? 'bg-venflo-blue-tint text-venflo-blue' : 'bg-venflo-navy-tint text-venflo-blue'
                  }`}>
                    {vt.VenuT_Shape === 'irregular' ? 'Irregular' : 'Rectangular'}
                  </span>
                </td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">
                  {vt.VenuT_Dimensions?.width || '—'} m × {vt.VenuT_Dimensions?.height || '—'} m
                </td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">
                  {vt.VenuT_MaxCapacity != null ? `${vt.VenuT_MaxCapacity} people` : '—'}
                </td>
                <td className="px-5 py-3 text-[12px] text-venflo-text-soft">{structureSummary(vt)}</td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">
                  {vt.VenuT_LastModified ? formatDate(vt.VenuT_LastModified, dtPrefs) : '—'}
                </td>
                <td className="px-5 py-3">
                  <div className="flex gap-3">
                    <button onClick={() => duplicateVenueType(vt)} disabled={venueTypeStatus === 'saving'}
                      className="text-[12px] font-semibold text-venflo-text-soft hover:text-venflo-blue hover:underline disabled:opacity-50">Duplicate</button>
                    <button onClick={() => openEditVenueType(vt)} className="text-[12px] font-semibold text-venflo-blue hover:underline">Edit</button>
                    <button onClick={() => setDeleteVtTarget(vt)} className="text-[12px] font-semibold text-venflo-red hover:underline">Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-5 py-3 border-t border-venflo-border">
          <p className="text-[11.5px] text-venflo-text-soft">Showing {filteredVenueTypes.length} of {venueTypes.length} venue types</p>
        </div>
        </div>
      </div>

      {/* ============ Asset Create/Edit modal ============ */}
      {assetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => { if (!assetSaving && !uploadingArtwork) setAssetModal(null); }}>
          <div className="bg-white rounded-xl w-[560px] max-w-[95vw] max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">{assetModal.mode === 'create' ? 'Create New Asset' : 'Edit Asset'}</h3>
              <button disabled={assetSaving || uploadingArtwork} onClick={() => setAssetModal(null)} className="text-venflo-text-soft">✕</button>
            </div>
            <fieldset disabled={assetSaving} className="p-5 space-y-4">
              {assetError && <p role="alert" className="text-sm text-venflo-red">{assetError}</p>}
              <div>
                <label htmlFor="asset-name" className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Asset Name</label>
                <input id="asset-name" type="text" maxLength={150} placeholder="e.g. Cocktail Table" value={assetForm.Asset_Name}
                  onChange={(e) => setAssetForm({ ...assetForm, Asset_Name: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
              </div>
              <div>
                <label htmlFor="asset-category" className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Category</label>
                <select id="asset-category" value={assetForm.Asset_Category} onChange={(e) => setAssetForm({ ...assetForm, Asset_Category: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
                  <option>Furniture & Seating</option>
                  <option>Structures</option>
                  <option>Signage & Safety</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="asset-width" className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Width (m)</label>
                  <input id="asset-width" type="number" step="0.1" min="0.1" value={assetForm.Asset_Dimensions.width}
                    onChange={(e) => setAssetForm({ ...assetForm, Asset_Dimensions: { ...assetForm.Asset_Dimensions, width: parseFloat(e.target.value) || 0 } })}
                    className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none" />
                </div>
                <div>
                  <label htmlFor="asset-depth" className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Depth (m)</label>
                  <input id="asset-depth" type="number" step="0.1" min="0.1" value={assetForm.Asset_Dimensions.height}
                    onChange={(e) => setAssetForm({ ...assetForm, Asset_Dimensions: { ...assetForm.Asset_Dimensions, height: parseFloat(e.target.value) || 0 } })}
                    className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none" />
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex-1">
                  <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Color</label>
                  <input type="color" value={assetForm.Asset_Color}
                    onChange={(e) => setAssetForm({ ...assetForm, Asset_Color: e.target.value })}
                    className="w-full h-10 border border-venflo-border rounded-lg" />
                </div>
                <label className="flex items-center gap-2 mt-5">
                  <input type="checkbox" checked={assetForm.Asset_IsPro}
                    onChange={(e) => setAssetForm({ ...assetForm, Asset_IsPro: e.target.checked })}
                    className="rounded accent-venflo-blue" />
                  <span className="text-[13px] font-semibold text-venflo-gray-700">Pro Asset (premium only)</span>
                </label>
              </div>
              <div className="border border-venflo-border rounded-lg p-4 space-y-3">
                <label htmlFor="asset-artwork" className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider">Artwork</label>
                <select id="asset-artwork" value={assetForm.Asset_ArtworkKey || ''} disabled={uploadingArtwork || assetSaving}
                  onChange={e => { setArtworkFileName(''); setAssetForm({ ...assetForm, Asset_ArtworkKey: e.target.value || null, Asset_ArtworkImage: null }); }}
                  className="w-full px-3 py-2 border border-venflo-border rounded-lg text-[13px]">
                  <option value="">{assetForm.Asset_ArtworkImage ? 'Custom artwork' : 'Automatic'}</option>
                  {ARTWORK_CATALOG.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                </select>
                <div className="rounded-lg border border-dashed border-venflo-border bg-[#FBFBFD] p-3.5" aria-busy={uploadingArtwork}>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-venflo-blue-tint text-venflo-blue" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 16V4m-4 4 4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      <label htmlFor="asset-artwork-upload" className="block text-[12px] font-semibold text-venflo-gray-900">Upload custom artwork</label>
                      <p id="asset-artwork-file-status" role="status" className="mt-0.5 break-all text-[11px] text-venflo-text-soft">
                        {uploadingArtwork ? 'Preparing your file…' : artworkFileName || (assetForm.Asset_ArtworkImage
                          ? assetForm.Asset_ArtworkImage.startsWith('data:image/svg+xml;') ? 'Saved SVG artwork' : 'Saved custom artwork'
                          : 'No file selected')}
                      </p>
                    </div>
                    <button type="button" onClick={() => artworkInputRef.current?.click()} disabled={uploadingArtwork || assetSaving}
                      aria-describedby="asset-artwork-file-status asset-artwork-upload-help"
                      className="shrink-0 rounded-lg border border-venflo-blue bg-white px-3.5 py-2 text-[12px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue disabled:cursor-wait disabled:opacity-50">
                      {uploadingArtwork ? 'Preparing…' : assetForm.Asset_ArtworkImage ? 'Replace file' : 'Choose file'}
                    </button>
                    <input ref={artworkInputRef} id="asset-artwork-upload" aria-label="Upload custom artwork" aria-describedby="asset-artwork-upload-help"
                      type="file" accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp" className="hidden"
                      onChange={uploadArtwork} disabled={uploadingArtwork || assetSaving} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p id="asset-artwork-upload-help" className="text-[11px] text-venflo-text-soft">SVG up to 1 MB; PNG, JPEG, or WebP up to 8 MB.</p>
                    {assetForm.Asset_ArtworkImage && <button type="button" disabled={uploadingArtwork || assetSaving} className="text-xs text-venflo-red"
                      onClick={() => { setArtworkFileName(''); setAssetForm({ ...assetForm, Asset_ArtworkImage: null }); }}>Remove custom artwork</button>}
                  </div>
                </div>
                <div className="bg-[#F4F7FA] rounded-lg p-4 flex items-center justify-center min-h-[110px]">
                  <AssetThumbnail asset={assetForm} style={{
                    width: Math.max(1, 120 * assetForm.Asset_Dimensions.width / Math.max(assetForm.Asset_Dimensions.width, assetForm.Asset_Dimensions.height, 0.01)),
                    height: Math.max(1, 120 * assetForm.Asset_Dimensions.height / Math.max(assetForm.Asset_Dimensions.width, assetForm.Asset_Dimensions.height, 0.01)),
                    border: '1px dashed #A4B2C2',
                  }} />
                </div>
                <p className="text-[11px] text-venflo-text-soft">{assetForm.Asset_Dimensions.width} m × {assetForm.Asset_Dimensions.height} m footprint. Use an overhead view with a transparent background. Artwork does not change seating or clearance rules.</p>
              </div>
              <AssetBehaviorEditor value={assetForm.Asset_BehaviorRules} onChange={value => {
                setBehaviorChanged(true);
                setAssetForm(form => ({ ...form, Asset_BehaviorRules: value }));
              }} />
              {assetModal.mode === 'edit' && <p className="text-[11px] text-venflo-text-soft">Changes to this asset affect future simulations in every project where it is placed. Saved simulation runs retain their original inputs.</p>}
            </fieldset>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button disabled={assetSaving || uploadingArtwork} onClick={() => setAssetModal(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={saveAsset} disabled={assetSaving || uploadingArtwork} className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light disabled:opacity-50">
                {assetSaving ? 'Saving…' : assetModal.mode === 'create' ? 'Create Asset' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============ Delete Asset modal ============ */}
      {deleteAssetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setDeleteAssetTarget(null)}>
          <div className="bg-white rounded-xl w-[440px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Delete Asset</h3>
              <button onClick={() => setDeleteAssetTarget(null)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5">
              <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-4 text-[12.5px] text-venflo-red leading-relaxed">
                Deleting <strong>{deleteAssetTarget.Asset_Name}</strong> will remove it from the library. Assets used in a project cannot be deleted. This cannot be undone.
              </div>
            </div>
            {assetError && <p role="alert" className="px-5 text-sm text-venflo-red">{assetError}</p>}
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setDeleteAssetTarget(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={confirmDeleteAsset} disabled={assetSaving} className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700 disabled:opacity-50">{assetSaving ? 'Deleting…' : 'Delete Asset'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ============ Venue Type editor ============ */}
      {vtModal && (
        <AdminVenueTemplateCanvasEditor
          venueType={vtModal.mode === 'edit' ? vtModal.vt : null}
          onCancel={() => setVtModal(null)}
          onSubmit={saveVenueType}
        />
      )}

      {/* ============ Delete Venue Type modal ============ */}
      {deleteVtTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setDeleteVtTarget(null)}>
          <div className="bg-white rounded-xl w-[440px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Delete Venue Type</h3>
              <button onClick={() => setDeleteVtTarget(null)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5">
              <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-4 text-[12.5px] text-venflo-red leading-relaxed">
                Deleting <strong>{deleteVtTarget.VenuT_Name}</strong> removes it as a starting template.
                Projects that already hold their own room geometry keep it; projects that relied on this
                template fall back to the default room until a room is defined. This cannot be undone.
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setDeleteVtTarget(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={confirmDeleteVenueType} disabled={venueTypeStatus === 'saving'}
                className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700 disabled:opacity-50">Delete Venue Type</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
