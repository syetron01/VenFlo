import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { addAsset, updateAsset, deleteAsset } from '../../store/assetSlice';

export default function ManageAssets() {
  const dispatch = useDispatch();
  const { assets } = useSelector((state) => state.assets);
  const [editingId, setEditingId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false });

  const categories = [...new Set(assets.map((a) => a.Asset_Category))];

  const handleCreate = () => {
    if (!form.Asset_Name.trim()) return;
    dispatch(addAsset(form));
    setShowCreate(false);
    setForm({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false });
  };

  const handleUpdate = (id) => {
    const a = assets.find((a) => a.Asset_ID === id);
    if (a) {
      dispatch(updateAsset({ id, updates: form }));
      setEditingId(null);
    }
  };

  const startEdit = (asset) => {
    setEditingId(asset.Asset_ID);
    setForm({ Asset_Name: asset.Asset_Name, Asset_Category: asset.Asset_Category, Asset_Dimensions: { ...asset.Asset_Dimensions }, Asset_Color: asset.Asset_Color, Asset_IsPro: asset.Asset_IsPro });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-venflo-gray-900">Manage Assets</h1>
        <button onClick={() => { setShowCreate(true); setEditingId(null); setForm({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false }); }}
          className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold">+ New Asset</button>
      </div>

      {/* Create/Edit form */}
      {(showCreate || editingId) && (
        <div className="bg-white rounded-xl border border-venflo-blue p-5 space-y-3">
          <h3 className="font-semibold text-venflo-gray-900">{editingId ? 'Edit Asset' : 'Create Asset'}</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Name</label>
              <input type="text" value={form.Asset_Name} onChange={(e) => setForm({ ...form, Asset_Name: e.target.value })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Category</label>
              <select value={form.Asset_Category} onChange={(e) => setForm({ ...form, Asset_Category: e.target.value })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="New Category">New Category...</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Width (m)</label>
              <input type="number" step="0.1" value={form.Asset_Dimensions.width} onChange={(e) => setForm({ ...form, Asset_Dimensions: { ...form.Asset_Dimensions, width: parseFloat(e.target.value) || 0 } })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Height (m)</label>
              <input type="number" step="0.1" value={form.Asset_Dimensions.height} onChange={(e) => setForm({ ...form, Asset_Dimensions: { ...form.Asset_Dimensions, height: parseFloat(e.target.value) || 0 } })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Color</label>
              <input type="color" value={form.Asset_Color} onChange={(e) => setForm({ ...form, Asset_Color: e.target.value })}
                className="w-full h-9 border border-venflo-gray-300 rounded-lg" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.Asset_IsPro} onChange={(e) => setForm({ ...form, Asset_IsPro: e.target.checked })} />
                <span className="text-xs text-venflo-gray-700">Pro Asset</span>
              </label>
            </div>
          </div>
          <div className="flex gap-3">
            <button onClick={editingId ? () => handleUpdate(editingId) : handleCreate}
              className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold">
              {editingId ? 'Save Changes' : 'Create Asset'}
            </button>
            <button onClick={() => { setShowCreate(false); setEditingId(null); }}
              className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Assets table */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-venflo-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-xs font-semibold">Asset</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Category</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Dimensions</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Venues Using</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Type</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.Asset_ID} className="border-b border-venflo-gray-100 hover:bg-venflo-gray-50">
                <td className="px-4 py-2.5 text-xs font-medium flex items-center gap-2">
                  <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: a.Asset_Color }} />
                  {a.Asset_Name}
                </td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500">{a.Asset_Category}</td>
                <td className="px-4 py-2.5 text-xs">{a.Asset_Dimensions.width}m × {a.Asset_Dimensions.height}m</td>
                <td className="px-4 py-2.5 text-xs">{a.Asset_VenueCount}</td>
                <td className="px-4 py-2.5 text-xs">
                  {a.Asset_IsPro ? <span className="px-1.5 py-0.5 bg-venflo-accent/20 text-venflo-accent rounded-full text-[10px] font-semibold">PRO</span>
                    : <span className="text-venflo-gray-500">Standard</span>}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex gap-1">
                    <button onClick={() => startEdit(a)} className="text-[10px] px-2 py-1 hover:bg-gray-100 rounded">Edit</button>
                    <button onClick={() => { if (confirm('Delete this asset?')) dispatch(deleteAsset(a.Asset_ID)); }}
                      className="text-[10px] px-2 py-1 text-venflo-red hover:bg-red-50 rounded">Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
