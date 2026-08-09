import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { blockUser, flagUser } from '../../store/authSlice';

export default function ManageAccounts() {
  const dispatch = useDispatch();
  const { users, currentUser } = useSelector((state) => state.auth);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const filtered = users.filter((u) => {
    if (u.User_ID === currentUser?.User_ID) return false; // hide self
    if (search && !u.User_Email.toLowerCase().includes(search.toLowerCase()) && !u.User_FirstName.toLowerCase().includes(search.toLowerCase())) return false;
    if (statusFilter && u.User_Status !== statusFilter) return false;
    return true;
  });

  const toggleSelect = (id) => {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]);
  };

  const bulkBlock = () => {
    selectedIds.forEach((id) => dispatch(blockUser(id)));
    setSelectedIds([]);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-venflo-gray-900">Manage Accounts</h1>
        <button className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          + New Account
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 items-center">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or email..." className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm w-64 outline-none focus:ring-2 focus:ring-venflo-blue" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="flagged">Flagged</option>
          <option value="blocked">Blocked</option>
        </select>
        {selectedIds.length > 0 && (
          <button onClick={bulkBlock}
            className="px-3 py-2 bg-venflo-red text-white rounded-lg text-xs font-semibold hover:bg-red-700">
            Block Selected ({selectedIds.length})
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-venflo-gray-50 border-b">
            <tr>
              <th className="px-4 py-3 text-left"><input type="checkbox"
                onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((u) => u.User_ID) : [])} /></th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Name</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Email</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Role</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Tier</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Status</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Last Active</th>
              <th className="text-left px-4 py-3 text-xs font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.User_ID} className="border-b border-venflo-gray-100 hover:bg-venflo-gray-50">
                <td className="px-4 py-2.5">
                  <input type="checkbox" checked={selectedIds.includes(u.User_ID)} onChange={() => toggleSelect(u.User_ID)} />
                </td>
                <td className="px-4 py-2.5 text-xs font-medium">{u.User_FirstName} {u.User_LastName}</td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500">{u.User_Email}</td>
                <td className="px-4 py-2.5 text-xs capitalize">{u.User_Role}</td>
                <td className="px-4 py-2.5 text-xs">
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                    u.User_Tier === 'premium' ? 'bg-venflo-accent/20 text-venflo-accent' : 'bg-gray-100 text-gray-600'
                  }`}>{u.User_Tier}</span>
                </td>
                <td className="px-4 py-2.5 text-xs">
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                    u.User_Status === 'active' ? 'bg-green-100 text-green-700' :
                    u.User_Status === 'flagged' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                  }`}>{u.User_Status}</span>
                </td>
                <td className="px-4 py-2.5 text-xs text-venflo-gray-500">
                  {new Date(u.User_LastLogin).toLocaleDateString()}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex gap-1">
                    <button onClick={() => dispatch(blockUser(u.User_ID))}
                      className="text-[10px] px-2 py-1 rounded hover:bg-gray-100">
                      {u.User_Status === 'blocked' ? 'Unblock' : 'Block'}
                    </button>
                    <button onClick={() => dispatch(flagUser(u.User_ID))}
                      className="text-[10px] px-2 py-1 rounded hover:bg-yellow-50 text-yellow-700">Flag</button>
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
