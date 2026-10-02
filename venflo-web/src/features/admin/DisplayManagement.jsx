import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  addAsset, updateAsset, deleteAsset,
  createVenueTypeAsync, updateVenueTypeAsync, deleteVenueTypeAsync, duplicateVenueTypeAsync,
} from '../../store/assetSlice';
import { canvasApi } from '../../api/endpoints';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import VenueTypeEditor from './VenueTypeEditor';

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
  if (!doors && !windows && !columns) return 'Default openings';
  return `${doors} door(s) · ${windows} window(s) · ${columns} column(s)`;
}

export default function DisplayManagement() {
  const dispatch = useDispatch();
  const { assets, venueTypes, venueTypeStatus } = useSelector((state) => state.assets);
  const dtPrefs = useDateTimePrefs();

  /* Asset modal state */
  const [assetModal, setAssetModal] = useState(null); // { mode: 'create'|'edit', asset? }
  const [assetForm, setAssetForm] = useState({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false });
  const [assetSearch, setAssetSearch] = useState('');
  const [deleteAssetTarget, setDeleteAssetTarget] = useState(null);

  /* Venue type state */
  const [vtModal, setVtModal] = useState(null); // { mode: 'create'|'edit', vt? }
  const [vtSearch, setVtSearch] = useState('');
  const [deleteVtTarget, setDeleteVtTarget] = useState(null);
  const [vtActionError, setVtActionError] = useState('');
  const [vtNotice, setVtNotice] = useState('');

  const filteredAssets = assets.filter((a) => !assetSearch || a.Asset_Name.toLowerCase().includes(assetSearch.toLowerCase()));
  const filteredVenueTypes = venueTypes.filter((v) => !vtSearch || v.VenuT_Name.toLowerCase().includes(vtSearch.toLowerCase()));
  const templatesWithStructure = venueTypes.filter((v) => {
    const structure = v.VenuT_StructuralData || {};
    return (structure.doors || []).length
      || (structure.windows || []).length
      || (structure.columns || []).length;
  }).length;

  /* ---------- Asset handlers ---------- */
  const openCreateAsset = () => {
    setAssetForm({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false });
    setAssetModal({ mode: 'create' });
  };

  const openEditAsset = (asset) => {
    setAssetForm({ Asset_Name: asset.Asset_Name, Asset_Category: asset.Asset_Category, Asset_Dimensions: { ...asset.Asset_Dimensions }, Asset_Color: asset.Asset_Color || '#888888', Asset_IsPro: asset.Asset_IsPro });
    setAssetModal({ mode: 'edit', asset });
  };

  const saveAsset = async () => {
    if (!assetForm.Asset_Name.trim()) return;
    if (assetModal.mode === 'create') {
      dispatch(addAsset(assetForm));
      try {
        await canvasApi.createAsset({
          Asset_Name: assetForm.Asset_Name,
          Asset_Category: assetForm.Asset_Category,
          Asset_Width: assetForm.Asset_Dimensions.width,
          Asset_Length: assetForm.Asset_Dimensions.height,
          Asset_Color: assetForm.Asset_Color,
          Asset_IsPro: assetForm.Asset_IsPro,
        });
      } catch { /* API offline */ }
    } else {
      dispatch(updateAsset({ id: assetModal.asset.Asset_ID, updates: assetForm }));
      try {
        await canvasApi.updateAsset(assetModal.asset.Asset_ID, {
          Asset_Name: assetForm.Asset_Name,
          Asset_Category: assetForm.Asset_Category,
          Asset_Width: assetForm.Asset_Dimensions.width,
          Asset_Length: assetForm.Asset_Dimensions.height,
          Asset_Color: assetForm.Asset_Color,
          Asset_IsPro: assetForm.Asset_IsPro,
        });
      } catch { /* API offline */ }
    }
    setAssetModal(null);
  };

  const confirmDeleteAsset = async () => {
    dispatch(deleteAsset(deleteAssetTarget.Asset_ID));
    try {
      await canvasApi.deleteAsset(deleteAssetTarget.Asset_ID);
    } catch { /* API offline */ }
    setDeleteAssetTarget(null);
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

      {/* Stat cards — every figure is a live count. */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Total Assets</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{assets.length}</p>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Venue Types</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{venueTypes.length}</p>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Templates With Structure</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{templatesWithStructure}</p>
          </div>
        </div>
      </div>

      {/* ============ Assets Management ============ */}
      <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
        <div className="px-5 pt-5 pb-4">
          <h2 className="text-[15px] font-bold text-venflo-gray-900">Assets Management</h2>
          <p className="text-[11.5px] text-venflo-text-soft">Furniture, structures, and signage available to place on any floor plan.</p>
          <input type="text" value={assetSearch} onChange={(e) => setAssetSearch(e.target.value)}
            placeholder="Search assets..." className="mt-3 px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] w-72 outline-none focus:ring-2 focus:ring-venflo-blue" />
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
                    <span className="w-3.5 h-3.5 rounded-sm flex-shrink-0" style={{ backgroundColor: a.Asset_Color || '#888' }} />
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
      <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
        <div className="px-5 pt-5 pb-4">
          <h2 className="text-[15px] font-bold text-venflo-gray-900">Venue Type Management</h2>
          <p className="text-[11.5px] text-venflo-text-soft">Reusable structural templates planners choose from when starting a new project.</p>
          <input type="text" value={vtSearch} onChange={(e) => setVtSearch(e.target.value)}
            placeholder="Search venue types..." className="mt-3 px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] w-72 outline-none focus:ring-2 focus:ring-venflo-blue" />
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

      {/* ============ Asset Create/Edit modal ============ */}
      {assetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setAssetModal(null)}>
          <div className="bg-white rounded-xl w-[480px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">{assetModal.mode === 'create' ? 'Create New Asset' : 'Edit Asset'}</h3>
              <button onClick={() => setAssetModal(null)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Asset Name</label>
                <input type="text" placeholder="e.g. Cocktail Table" value={assetForm.Asset_Name}
                  onChange={(e) => setAssetForm({ ...assetForm, Asset_Name: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Category</label>
                <select value={assetForm.Asset_Category} onChange={(e) => setAssetForm({ ...assetForm, Asset_Category: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
                  <option>Furniture & Seating</option>
                  <option>Structures</option>
                  <option>Signage & Safety</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Width (m)</label>
                  <input type="number" step="0.1" min="0.1" value={assetForm.Asset_Dimensions.width}
                    onChange={(e) => setAssetForm({ ...assetForm, Asset_Dimensions: { ...assetForm.Asset_Dimensions, width: parseFloat(e.target.value) || 0 } })}
                    className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Depth (m)</label>
                  <input type="number" step="0.1" min="0.1" value={assetForm.Asset_Dimensions.height}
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
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setAssetModal(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={saveAsset} className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light">
                {assetModal.mode === 'create' ? 'Create Asset' : 'Save Changes'}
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
                Deleting <strong>{deleteAssetTarget.Asset_Name}</strong> will remove it from the library. Placements already on a project's floor plan keep their stored dimensions. This cannot be undone.
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setDeleteAssetTarget(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={confirmDeleteAsset} className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700">Delete Asset</button>
            </div>
          </div>
        </div>
      )}

      {/* ============ Venue Type editor ============ */}
      {vtModal && (
        <VenueTypeEditor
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
