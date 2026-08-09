import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { addVenueType, updateVenueType, deleteVenueType, duplicateVenueType } from '../../store/assetSlice';

export default function ManageVenueTypes() {
  const dispatch = useDispatch();
  const { venueTypes } = useSelector((state) => state.assets);
  const [editingId, setEditingId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ VenuT_Name: '', VenuT_Dimensions: { width: 20, height: 15 }, VenuT_Area: 300, VenuT_Shape: 'rectangular', VenuT_AssetCount: 0 });

  const handleCreate = () => {
    if (!form.VenuT_Name.trim()) return;
    dispatch(addVenueType(form));
    setShowCreate(false);
    setForm({ VenuT_Name: '', VenuT_Dimensions: { width: 20, height: 15 }, VenuT_Area: 300, VenuT_Shape: 'rectangular', VenuT_AssetCount: 0 });
  };

  const handleUpdate = (id) => {
    dispatch(updateVenueType({ id, updates: form }));
    setEditingId(null);
  };

  const startEdit = (vt) => {
    setEditingId(vt.VenuT_ID);
    setForm({ VenuT_Name: vt.VenuT_Name, VenuT_Dimensions: { ...vt.VenuT_Dimensions }, VenuT_Area: vt.VenuT_Area, VenuT_Shape: vt.VenuT_Shape, VenuT_AssetCount: vt.VenuT_AssetCount });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-venflo-gray-900">Manage Venue Types</h1>
        <button onClick={() => { setShowCreate(true); setEditingId(null); }}
          className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold">+ New Venue Type</button>
      </div>

      {(showCreate || editingId) && (
        <div className="bg-white rounded-xl border border-venflo-blue p-5 space-y-3">
          <h3 className="font-semibold text-venflo-gray-900">{editingId ? 'Edit Venue Type' : 'Create Venue Type'}</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Name</label>
              <input type="text" value={form.VenuT_Name} onChange={(e) => setForm({ ...form, VenuT_Name: e.target.value })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Shape</label>
              <select value={form.VenuT_Shape} onChange={(e) => setForm({ ...form, VenuT_Shape: e.target.value })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
                <option value="rectangular">Rectangular</option>
                <option value="square">Square</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Width (m)</label>
              <input type="number" step="0.5" value={form.VenuT_Dimensions.width} onChange={(e) => setForm({ ...form, VenuT_Dimensions: { ...form.VenuT_Dimensions, width: parseFloat(e.target.value) || 0 }, VenuT_Area: (parseFloat(e.target.value) || 0) * form.VenuT_Dimensions.height })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Height (m)</label>
              <input type="number" step="0.5" value={form.VenuT_Dimensions.height} onChange={(e) => setForm({ ...form, VenuT_Dimensions: { ...form.VenuT_Dimensions, height: parseFloat(e.target.value) || 0 }, VenuT_Area: form.VenuT_Dimensions.width * (parseFloat(e.target.value) || 0) })}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Area (sqm)</label>
              <input type="number" value={form.VenuT_Area} disabled
                className="w-full px-3 py-2 border border-venflo-gray-200 rounded-lg text-sm bg-venflo-gray-50 text-venflo-gray-500" />
            </div>
          </div>
          <div className="flex gap-3">
            <button onClick={editingId ? () => handleUpdate(editingId) : handleCreate}
              className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold">
              {editingId ? 'Save Changes' : 'Create Venue Type'}
            </button>
            <button onClick={() => { setShowCreate(false); setEditingId(null); }}
              className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm">Cancel</button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-venflo-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-xs font-semibold">Name</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Dimensions</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Area</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Assets</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Last Modified</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {venueTypes.map((vt) => (
              <tr key={vt.VenuT_ID} className="border-b border-venflo-gray-100 hover:bg-venflo-gray-50">
                <td className="px-4 py-2.5 text-xs font-medium">{vt.VenuT_Name}</td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500">{vt.VenuT_Dimensions.width}m × {vt.VenuT_Dimensions.height}m</td>
                <td className="px-4 py-2.5 text-xs">{vt.VenuT_Area} sqm</td>
                <td className="px-4 py-2.5 text-xs">{vt.VenuT_AssetCount}</td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500">{new Date(vt.VenuT_LastModified).toLocaleDateString()}</td>
                <td className="px-4 py-2.5">
                  <div className="flex gap-1">
                    <button onClick={() => startEdit(vt)} className="text-[10px] px-2 py-1 hover:bg-gray-100 rounded">Edit</button>
                    <button onClick={() => dispatch(duplicateVenueType(vt.VenuT_ID))}
                      className="text-[10px] px-2 py-1 hover:bg-gray-100 rounded">Copy</button>
                    <button onClick={() => { if (confirm('Delete this venue type?')) dispatch(deleteVenueType(vt.VenuT_ID)); }}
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
