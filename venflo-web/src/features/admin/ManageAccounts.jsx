import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { flagUser, fetchUsers, updateUserAsync } from '../../store/authSlice';
import { fetchUserLogs } from '../../store/adminSlice';
import { adminApi } from '../../api/endpoints';
import { formatDate, formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

const PAGE_SIZE = 10;

export default function ManageAccounts() {
  const dispatch = useDispatch();
  const { users, currentUser } = useSelector((state) => state.auth);
  const { userLogs, userLogsStatus } = useSelector((state) => state.admin);
  const dtPrefs = useDateTimePrefs();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [page, setPage] = useState(1);
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [showReassign, setShowReassign] = useState(false);
  const [auditUser, setAuditUser] = useState(null);
  const [newAccountForm, setNewAccountForm] = useState({ first_name: '', last_name: '', email: '', role: 'planner' });
  const [creating, setCreating] = useState(false);

  const visibleUsers = users.filter((u) => u.User_ID !== currentUser?.User_ID);
  const filtered = visibleUsers.filter((u) => {
    const q = search.toLowerCase();
    if (q) {
      const name = `${u.User_FirstName} ${u.User_LastName}`.toLowerCase();
      if (!name.includes(q) && !u.User_Email.toLowerCase().includes(q) && !String(u.User_Role || u.User_Type).toLowerCase().includes(q)) return false;
    }
    if (statusFilter && u.User_Status !== statusFilter) return false;
    if (roleFilter && (u.User_Role || u.User_Type) !== roleFilter) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const totalUsers = users.length;
  const flaggedCount = users.filter((u) => u.User_Status === 'flagged').length;

  const toggleSelect = (id) => {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]);
  };

  const getInitials = (u) => {
    const f = u.User_FirstName?.[0] || '';
    const l = u.User_LastName?.[0] || '';
    return (f + l).toUpperCase() || '?';
  };

  const handleCreateAccount = async () => {
    if (!newAccountForm.first_name || !newAccountForm.last_name || !newAccountForm.email) return;
    setCreating(true);
    try {
      await adminApi.createUser(newAccountForm);
      // Refetch: without this the created account never appeared in the table.
      await dispatch(fetchUsers());
      setShowNewAccount(false);
      setNewAccountForm({ first_name: '', last_name: '', email: '', role: 'planner' });
    } catch (err) {
      alert(err.message || 'Failed to create account.');
    } finally {
      setCreating(false);
    }
  };

  /* The trail is fetched per account rather than carved out of the capped
     global log list, so admin actions on this account are included. */
  const openAudit = (u) => {
    setAuditUser(u);
    dispatch(fetchUserLogs(u.User_ID));
  };

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Manage Accounts</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Review flagged activity, control access, and reassign roles across all VenFlo accounts.</p>
        </div>
        <button onClick={() => setShowNewAccount(true)}
          className="px-5 py-2.5 bg-venflo-blue text-white rounded-lg text-[13px] font-bold hover:bg-venflo-blue-light transition-colors">
          + New Account
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Total Users</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">{totalUsers}</p>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          {/* Was a hardcoded "84 live now" — no session tracking exists.
              Shows active (non-blocked) accounts instead, which is real. */}
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Active Accounts</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-gray-900">
              {users.filter((u) => u.User_Status === 'active').length}
            </p>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Account Flags</p>
          <div className="flex items-center gap-3 mt-1.5">
            <p className="text-[28px] font-bold text-venflo-red">{flaggedCount}</p>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-red-tint text-venflo-red">Needs review</span>
          </div>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.length > 0 && (
        <div className="bg-venflo-navy-tint border border-venflo-border rounded-lg px-4 py-3 flex items-center gap-3">
          <span className="text-[13px] font-semibold text-venflo-gray-900">{selectedIds.length} account(s) selected</span>
          <div className="flex gap-2 ml-auto">
            <button onClick={() => { selectedIds.forEach((id) => { const u = users.find((x) => x.User_ID === id); if (u?.User_Status === 'blocked') dispatch(updateUserAsync({ userId: id, data: { User_Status: 'active' } })); }); setSelectedIds([]); }}
              className="px-3 py-1.5 bg-venflo-green-tint text-venflo-green rounded-lg text-[12px] font-bold">✓ Unblock Selected</button>
            <button onClick={() => { selectedIds.forEach((id) => { const u = users.find((x) => x.User_ID === id); if (u?.User_Status !== 'blocked') dispatch(updateUserAsync({ userId: id, data: { User_Status: 'blocked' } })); }); setSelectedIds([]); }}
              className="px-3 py-1.5 bg-venflo-red-tint text-venflo-red rounded-lg text-[12px] font-bold">⛔ Block Selected</button>
            <button onClick={() => setShowReassign(true)}
              className="px-3 py-1.5 bg-venflo-blue text-white rounded-lg text-[12px] font-bold">Reassign Role</button>
            <button onClick={() => setSelectedIds([])} className="text-[12px] font-semibold text-venflo-blue hover:underline">Clear selection</button>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex gap-3 items-center flex-wrap">
        <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search accounts by name, email, or role..."
          className="px-3.5 py-2.5 border border-venflo-border rounded-lg text-[13px] w-80 outline-none focus:ring-2 focus:ring-venflo-blue" />
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="flagged">Flagged</option>
          <option value="blocked">Blocked</option>
        </select>
        <select value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
          className="px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
          <option value="">All Roles</option>
          <option value="planner">Event Planner</option>
          <option value="admin">System Administrator</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-[#FBFBFD] border-b border-venflo-border">
              <th className="px-4 py-3 w-10">
                <input type="checkbox" checked={paged.length > 0 && paged.every((u) => selectedIds.includes(u.User_ID))}
                  onChange={(e) => setSelectedIds(e.target.checked ? [...new Set([...selectedIds, ...paged.map((u) => u.User_ID)])] : selectedIds.filter((id) => !paged.some((u) => u.User_ID === id)))} />
              </th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Last Active</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((u) => (
              <tr key={u.User_ID} className="border-b border-venflo-border last:border-b-0 hover:bg-[#FBFBFD]"
                style={u.User_Status === 'flagged' ? { background: '#FFFBF4' } : undefined}>
                <td className="px-4 py-3">
                  <input type="checkbox" checked={selectedIds.includes(u.User_ID)} onChange={() => toggleSelect(u.User_ID)} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-venflo-navy-tint text-venflo-blue flex items-center justify-center text-[11px] font-bold flex-shrink-0">
                      {getInitials(u)}
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-venflo-gray-900">{u.User_FirstName} {u.User_LastName}</p>
                      <p className="text-[11px] text-venflo-text-soft">{u.User_Email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-navy-tint text-venflo-blue">
                    {(u.User_Role || u.User_Type) === 'admin' ? 'System Administrator' : 'Event Planner'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                    u.User_Status === 'active' ? 'text-venflo-green' :
                    u.User_Status === 'flagged' ? 'text-venflo-accent' : 'text-venflo-red'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${
                      u.User_Status === 'active' ? 'bg-venflo-green' :
                      u.User_Status === 'flagged' ? 'bg-venflo-accent' : 'bg-venflo-red'
                    }`} />
                    <span className="capitalize">{u.User_Status}</span>
                  </span>
                  {u.User_Status === 'flagged' && (
                    <p className="text-[10.5px] text-venflo-text-soft mt-0.5">Needs review</p>
                  )}
                </td>
                <td className="px-4 py-3 text-[12.5px] text-venflo-text-soft">
                  {u.User_LastLogin ? formatDate(u.User_LastLogin, dtPrefs) : '—'}
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-3">
                    {u.User_Status === 'blocked' ? (
                      <button onClick={() => dispatch(updateUserAsync({ userId: u.User_ID, data: { User_Status: 'active' } }))} className="text-[12px] font-semibold text-venflo-green hover:underline">Unblock</button>
                    ) : (
                      <button onClick={() => dispatch(updateUserAsync({ userId: u.User_ID, data: { User_Status: 'blocked' } }))} className="text-[12px] font-semibold text-venflo-red hover:underline">Block</button>
                    )}
                    <button onClick={() => openAudit(u)} className="text-[12px] font-semibold text-venflo-blue hover:underline">Audit Trail</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="text-center py-8 text-venflo-text-soft text-sm">No accounts match the current filters.</p>}

        {/* Pagination footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-venflo-border">
          <p className="text-[11.5px] text-venflo-text-soft">
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} accounts
          </p>
          <div className="flex gap-1">
            <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}
              className="px-2.5 py-1 text-[12px] font-semibold border border-venflo-border rounded disabled:opacity-40">‹</button>
            {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => i + 1).map((n) => (
              <button key={n} onClick={() => setPage(n)}
                className={`px-2.5 py-1 text-[12px] font-semibold border rounded ${
                  n === page ? 'bg-venflo-blue text-white border-venflo-blue' : 'border-venflo-border'
                }`}>{n}</button>
            ))}
            <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages}
              className="px-2.5 py-1 text-[12px] font-semibold border border-venflo-border rounded disabled:opacity-40">›</button>
          </div>
        </div>
      </div>

      {/* New Account modal */}
      {showNewAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowNewAccount(false)}>
          <div className="bg-white rounded-xl w-[480px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">New Account</h3>
              <button onClick={() => setShowNewAccount(false)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">First Name</label>
                  <input type="text" placeholder="e.g. Andrea" value={newAccountForm.first_name}
                    onChange={(e) => setNewAccountForm({ ...newAccountForm, first_name: e.target.value })}
                    className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Last Name</label>
                  <input type="text" placeholder="e.g. Pineda" value={newAccountForm.last_name}
                    onChange={(e) => setNewAccountForm({ ...newAccountForm, last_name: e.target.value })}
                    className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Email Address</label>
                <input type="email" placeholder="name@venflo.io" value={newAccountForm.email}
                  onChange={(e) => setNewAccountForm({ ...newAccountForm, email: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Role</label>
                <select value={newAccountForm.role} onChange={(e) => setNewAccountForm({ ...newAccountForm, role: e.target.value })}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none">
                  <option value="planner">Event Planner</option>
                  <option value="admin">System Administrator</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Temporary Password</label>
                <input type="text" disabled value="Auto-generated on creation"
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] bg-venflo-bg text-venflo-text-soft" />
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowNewAccount(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={handleCreateAccount} disabled={creating}
                className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light disabled:opacity-60">
                {creating ? 'Creating…' : 'Create Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reassign Role modal */}
      {showReassign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowReassign(false)}>
          <div className="bg-white rounded-xl w-[480px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">Reassign Role</h3>
              <button onClick={() => setShowReassign(false)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Selected Accounts</label>
                <div className="bg-venflo-bg rounded-lg p-3 text-[13px] space-y-1 max-h-32 overflow-auto">
                  {selectedIds.map((id) => {
                    const u = users.find((x) => x.User_ID === id);
                    return u ? <p key={id}>{u.User_FirstName} {u.User_LastName} ({u.User_Email})</p> : null;
                  })}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Assign New Role</label>
                <select className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none" defaultValue="planner">
                  <option value="planner">Event Planner</option>
                  <option value="admin">System Administrator</option>
                </select>
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowReassign(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={() => { setShowReassign(false); setSelectedIds([]); }}
                className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light">Confirm Reassignment</button>
            </div>
          </div>
        </div>
      )}

      {/* Audit Trail modal */}
      {auditUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setAuditUser(null)}>
          <div className="bg-white rounded-xl w-[480px] max-h-[80vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-venflo-border flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-venflo-navy-tint text-venflo-blue flex items-center justify-center text-[13px] font-bold flex-shrink-0">
                {getInitials(auditUser)}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[15px] font-bold text-venflo-gray-900 truncate">{auditUser.User_FirstName} {auditUser.User_LastName}</h3>
                <p className="text-[11.5px] text-venflo-text-soft truncate">{auditUser.User_Email}</p>
              </div>
              <button onClick={() => setAuditUser(null)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5 space-y-4">
              {userLogsStatus === 'loading' ? (
                <p className="py-6 text-center text-[12.5px] text-venflo-text-soft">Loading the audit trail…</p>
              ) : userLogs.length > 0 ? (
                userLogs.map((log) => (
                  <div key={log.SysL_ID} className="flex gap-3">
                    <span className={`w-2.5 h-2.5 rounded-full mt-1 flex-shrink-0 ${
                      log.SysL_Severity === 'critical' ? 'bg-venflo-red' :
                      log.SysL_Severity === 'warning' ? 'bg-venflo-accent' : 'bg-venflo-green'
                    }`} />
                    <div className="min-w-0">
                      <p className="text-[13px] text-venflo-gray-900">{log.SysL_Event}</p>
                      {log.SysL_Detail && (
                        <p className="text-[11.5px] text-venflo-gray-700 mt-0.5">{log.SysL_Detail}</p>
                      )}
                      <p className="text-[11px] text-venflo-text-soft mt-0.5">
                        {formatDateTime(log.SysL_CreatedAt, dtPrefs)} · {log.SysL_Module}{log.SysL_IP ? ` · ${log.SysL_IP}` : ''}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <>
                  {userLogsStatus === 'failed' && (
                    <p className="text-[11.5px] text-venflo-red">Could not load the audit trail.</p>
                  )}
                  {/* Accounts that predate account logging still get the two
                      facts the account row itself carries. */}
                  <div className="flex gap-3">
                    <span className="w-2.5 h-2.5 rounded-full bg-venflo-green mt-1 flex-shrink-0" />
                    <div>
                      <p className="text-[13px] text-venflo-gray-900">Status: {auditUser.User_Status === 'active' ? 'Active' : auditUser.User_Status}</p>
                      <p className="text-[11px] text-venflo-text-soft mt-0.5">Current account state</p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <span className="w-2.5 h-2.5 rounded-full bg-venflo-blue mt-1 flex-shrink-0" />
                    <div>
                      <p className="text-[13px] text-venflo-gray-900">Account created</p>
                      <p className="text-[11px] text-venflo-text-soft mt-0.5">
                        {auditUser.User_CreatedAt ? formatDate(auditUser.User_CreatedAt, dtPrefs) : '—'}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end">
              <button onClick={() => setAuditUser(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
