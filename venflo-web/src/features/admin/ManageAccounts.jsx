import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { fetchUsers, updateUserAsync } from '../../store/authSlice';
import { fetchUserLogs, fetchUserGeminiUsage } from '../../store/adminSlice';
import { formatDate, formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { IconSearch } from '../../components/icons/Icons';
import TablePagination from '../../components/TablePagination';
import { toast } from '../../utils/toast';

const PAGE_SIZE = 10;

const BLOCK_DURATION_OPTIONS = [
  { value: '24', label: '24 Hours', hours: 24 },
  { value: '72', label: '3 Days', hours: 72 },
  { value: '168', label: '7 Days', hours: 168 },
  { value: '720', label: '30 Days', hours: 720 },
  { value: 'custom', label: 'Custom (days)', hours: null },
  { value: 'permanent', label: 'Permanent', hours: null },
];

const BLOCK_REASON_PRESETS = [
  'Terms of Service violation',
  'Suspicious or unauthorized activity',
  'Abusive or spam behavior',
  'Pending compliance investigation',
];

const UNBLOCK_REASON_PRESETS = [
  'Appeal approved',
  'Issue resolved',
  'Blocked in error',
  'Early reinstatement',
];

export default function ManageAccounts() {
  const dispatch = useDispatch();
  const { users, currentUser } = useSelector((state) => state.auth);
  const { userLogs, userLogsStatus, userGeminiUsage, userGeminiUsageStatus } = useSelector((state) => state.admin);
  const dtPrefs = useDateTimePrefs();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [page, setPage] = useState(1);
  const [auditUser, setAuditUser] = useState(null);
  const [auditFilter, setAuditFilter] = useState('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [blockTargets, setBlockTargets] = useState([]);
  const [blockDuration, setBlockDuration] = useState('168');
  const [customDays, setCustomDays] = useState('14');
  const [blockReason, setBlockReason] = useState('');
  const [blockNotes, setBlockNotes] = useState('');
  const [blockError, setBlockError] = useState('');
  const [blocking, setBlocking] = useState(false);
  const [unblockTargets, setUnblockTargets] = useState([]);
  const [unblockReason, setUnblockReason] = useState('');
  const [unblocking, setUnblocking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyBulk, setBusyBulk] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (blockTargets.length > 0 && !blocking) {
        setBlockTargets([]);
      } else if (unblockTargets.length > 0 && !unblocking) {
        setUnblockTargets([]);
      } else if (auditUser) {
        setAuditUser(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [auditUser, blockTargets.length, blocking, unblockTargets.length, unblocking]);

  // Only Event Planner accounts are managed here.
  const plannerAccounts = users.filter(
    (u) => u.User_ID !== currentUser?.User_ID && (u.User_Role || u.User_Type) === 'planner'
  );

  const filtered = plannerAccounts.filter((u) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const name = `${u.User_FirstName || ''} ${u.User_LastName || ''}`.toLowerCase();
      if (!name.includes(q) && !(u.User_Email || '').toLowerCase().includes(q)) return false;
    }
    if (statusFilter && u.User_Status !== statusFilter) return false;
    if (tierFilter && (u.User_Tier || 'free') !== tierFilter) return false;
    return true;
  });

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const updateFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
    setSelectedIds([]);
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const getInitials = (u) => {
    const f = u.User_FirstName?.[0] || '';
    const l = u.User_LastName?.[0] || '';
    return (f + l).toUpperCase() || '?';
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await dispatch(fetchUsers()).unwrap();
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Failed to refresh accounts.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleUpdateUser = async (userId, data, successMessage) => {
    try {
      await dispatch(updateUserAsync({ userId, data })).unwrap();
      if (successMessage) toast.success(successMessage);
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Could not update account.');
    }
  };

  const openBlockModal = (accounts) => {
    const list = (Array.isArray(accounts) ? accounts : [accounts]).filter(Boolean);
    if (list.length === 0) return;
    setBlockTargets(list);
    setBlockDuration('168');
    setCustomDays('14');
    setBlockReason('');
    setBlockNotes('');
    setBlockError('');
  };

  const handleConfirmBlock = async (e) => {
    e.preventDefault();
    if (blocking || blockTargets.length === 0) return;
    const trimmedReason = blockReason.trim();
    if (!trimmedReason) {
      setBlockError('Please provide a reason for blocking this account.');
      return;
    }
    let durationHours = null;
    if (blockDuration === 'custom') {
      const days = parseInt(customDays, 10);
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        setBlockError('Enter a valid custom duration between 1 and 3650 days.');
        return;
      }
      durationHours = days * 24;
    } else if (blockDuration !== 'permanent') {
      durationHours = parseInt(blockDuration, 10) || null;
    }

    setBlocking(true);
    setBlockError('');
    try {
      const payload = {
        User_Status: 'blocked',
        block_reason: trimmedReason,
        block_duration_hours: durationHours,
        block_notes: blockNotes.trim() || null,
      };
      const results = await Promise.allSettled(
        blockTargets.map((u) =>
          dispatch(updateUserAsync({ userId: u.User_ID, data: payload })).unwrap()
        )
      );
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.length - ok;
      if (ok > 0) {
        toast.success(
          ok === 1
            ? `Blocked ${blockTargets[0].User_FirstName} ${blockTargets[0].User_LastName}.`
            : `Blocked ${ok} accounts.`
        );
      }
      if (failed > 0) {
        toast.error(`${failed} account block${failed === 1 ? '' : 's'} failed.`);
      }
      setBlockTargets([]);
      setSelectedIds([]);
    } finally {
      setBlocking(false);
    }
  };

  const openUnblockModal = (accounts) => {
    const list = (Array.isArray(accounts) ? accounts : [accounts]).filter(Boolean);
    if (list.length === 0) return;
    setUnblockTargets(list);
    setUnblockReason('');
  };

  const handleConfirmUnblock = async (e) => {
    e.preventDefault();
    if (unblocking || unblockTargets.length === 0) return;
    setUnblocking(true);
    try {
      const payload = {
        User_Status: 'active',
        unblock_reason: unblockReason.trim() || null,
      };
      const results = await Promise.allSettled(
        unblockTargets.map((u) =>
          dispatch(updateUserAsync({ userId: u.User_ID, data: payload })).unwrap()
        )
      );
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.length - ok;
      if (ok > 0) {
        toast.success(
          ok === 1
            ? `Unblocked ${unblockTargets[0].User_FirstName} ${unblockTargets[0].User_LastName}.`
            : `Unblocked ${ok} accounts.`
        );
      }
      if (failed > 0) {
        toast.error(`${failed} account unblock${failed === 1 ? '' : 's'} failed.`);
      }
      setUnblockTargets([]);
      setSelectedIds([]);
    } finally {
      setUnblocking(false);
    }
  };

  const handleBulkStatus = async (targetStatus) => {
    if (busyBulk || selectedIds.length === 0) return;
    if (targetStatus === 'blocked') {
      const targets = selectedIds
        .map((id) => plannerAccounts.find((x) => x.User_ID === id))
        .filter((u) => u && u.User_Status !== 'blocked');
      if (targets.length === 0) {
        setSelectedIds([]);
        return;
      }
      openBlockModal(targets);
      return;
    }
    const blockedSelected = selectedIds
      .map((id) => plannerAccounts.find((x) => x.User_ID === id))
      .filter((u) => u && u.User_Status === 'blocked');
    const flaggedSelected = selectedIds
      .map((id) => plannerAccounts.find((x) => x.User_ID === id))
      .filter((u) => u && u.User_Status === 'flagged');
    if (blockedSelected.length > 0 && flaggedSelected.length === 0) {
      openUnblockModal(blockedSelected);
      return;
    }
    const targets = [...blockedSelected, ...flaggedSelected].map((u) => u.User_ID);
    if (targets.length === 0) {
      setSelectedIds([]);
      return;
    }
    setBusyBulk(true);
    try {
      const results = await Promise.allSettled(
        targets.map((id) => dispatch(updateUserAsync({ userId: id, data: { User_Status: 'active' } })).unwrap())
      );
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.length - ok;
      if (ok > 0) {
        toast.success(`Activated ${ok} account${ok === 1 ? '' : 's'}.`);
      }
      if (failed > 0) {
        toast.error(`${failed} account update${failed === 1 ? '' : 's'} failed.`);
      }
      setSelectedIds([]);
    } finally {
      setBusyBulk(false);
    }
  };

  /* The trail is fetched per account rather than carved out of the capped
     global log list, so admin actions on this account are included. */
  const openAudit = (u) => {
    setAuditUser(u);
    setAuditFilter('all');
    setAuditSearch('');
    dispatch(fetchUserLogs(u.User_ID));
    dispatch(fetchUserGeminiUsage(u.User_ID));
  };

  const refreshAudit = () => {
    if (!auditUser) return;
    dispatch(fetchUserLogs(auditUser.User_ID));
    dispatch(fetchUserGeminiUsage(auditUser.User_ID));
  };

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
            Manage Accounts
          </h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">
            Review flagged activity, manage subscription tiers, and control access for Event Planner accounts.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-60 transition-colors"
        >
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Bulk action bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-venflo-border bg-venflo-blue-tint px-4 py-3">
          <span className="text-[13px] font-semibold text-venflo-blue-dark">
            {selectedIds.length} account(s) selected
          </span>
          <div className="flex flex-wrap gap-2 ml-auto">
            <button
              type="button"
              disabled={busyBulk}
              onClick={() => handleBulkStatus('active')}
              className="rounded-full bg-venflo-green-tint px-3 py-1.5 text-[11.5px] font-bold text-venflo-green disabled:opacity-50"
            >
              ✓ Activate Selected
            </button>
            <button
              type="button"
              disabled={busyBulk}
              onClick={() => handleBulkStatus('blocked')}
              className="rounded-full bg-venflo-red-tint px-3 py-1.5 text-[11.5px] font-bold text-venflo-red disabled:opacity-50"
            >
              ⛔ Block Selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-venflo-blue hover:bg-white/60"
            >
              Clear selection
            </button>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex gap-3 items-center flex-wrap">
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => updateFilter(setStatusFilter)(e.target.value)}
          className="h-11 rounded-full border border-venflo-border px-4 text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="flagged">Flagged</option>
          <option value="blocked">Blocked</option>
        </select>
        <select
          aria-label="Filter by tier"
          value={tierFilter}
          onChange={(e) => updateFilter(setTierFilter)(e.target.value)}
          className="h-11 rounded-full border border-venflo-border px-4 text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
        >
          <option value="">All Tiers</option>
          <option value="free">Free</option>
          <option value="premium">Premium</option>
        </select>
        <div className="relative ml-auto w-80 max-w-full">
          <IconSearch size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
          <input
            type="text"
            value={search}
            onChange={(e) => updateFilter(setSearch)(e.target.value)}
            placeholder="Search event planners by name or email..."
            className="h-11 w-full rounded-full border border-venflo-border py-2 pl-9 pr-4 text-[13px] outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          />
        </div>
      </div>

      {/* Table */}
      <div
        className="overflow-hidden rounded-[20px] border border-venflo-border bg-white"
        style={{ boxShadow: '0 1px 2px rgba(15,40,100,0.05), 0 8px 24px rgba(15,40,100,0.05)' }}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[#F4F8FF] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
                <th className="pl-5 pr-2 py-3 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all accounts on page"
                    checked={paged.length > 0 && paged.every((u) => selectedIds.includes(u.User_ID))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds((prev) => Array.from(new Set([...prev, ...paged.map((u) => u.User_ID)])));
                      } else {
                        const pageIds = new Set(paged.map((u) => u.User_ID));
                        setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
                      }
                    }}
                    className="h-4 w-4 rounded border-venflo-border text-venflo-blue focus:ring-venflo-blue"
                  />
                </th>
                <th className="px-4 py-3 w-10">#</th>
                <th className="px-6 py-3">Account</th>
                <th className="px-6 py-3">Tier</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3">Last Active</th>
                <th className="px-6 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((u, idx) => {
                const isPremium = (u.User_Tier || 'free') === 'premium';
                const rowNumber = (page - 1) * PAGE_SIZE + idx + 1;
                return (
                  <tr
                    key={u.User_ID}
                    className="border-t border-venflo-border transition-colors hover:bg-[#F5F9FF]"
                    style={u.User_Status === 'flagged' ? { background: '#FFFBF4' } : undefined}
                  >
                    <td className="pl-5 pr-2 py-3.5">
                      <input
                        type="checkbox"
                        aria-label={`Select ${u.User_FirstName} ${u.User_LastName}`}
                        checked={selectedIds.includes(u.User_ID)}
                        onChange={() => toggleSelect(u.User_ID)}
                        className="h-4 w-4 rounded border-venflo-border text-venflo-blue focus:ring-venflo-blue"
                      />
                    </td>
                    <td className="px-4 py-3.5 text-[12.5px] font-semibold text-venflo-text-soft tabular-nums">
                      {rowNumber}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-venflo-blue-tint text-[12px] font-bold text-venflo-blue">
                          {getInitials(u)}
                        </div>
                        <div>
                          <p className="text-[13.5px] font-semibold text-venflo-blue-dark">
                            {u.User_FirstName} {u.User_LastName}
                          </p>
                          <p className="text-[11px] text-venflo-text-soft">{u.User_Email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                          isPremium
                            ? 'bg-venflo-accent-light text-[#8A5A00]'
                            : 'bg-venflo-gray-100 text-venflo-gray-700'
                        }`}
                      >
                        {isPremium ? 'Premium' : 'Free'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                          u.User_Status === 'active'
                            ? 'bg-venflo-green-tint text-venflo-green'
                            : u.User_Status === 'flagged'
                              ? 'bg-venflo-accent-light text-[#8A5A00]'
                              : 'bg-venflo-red-tint text-venflo-red'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            u.User_Status === 'active'
                              ? 'bg-venflo-green'
                              : u.User_Status === 'flagged'
                                ? 'bg-venflo-accent'
                                : 'bg-venflo-red'
                          }`}
                        />
                        <span className="capitalize">{u.User_Status}</span>
                      </span>
                      {u.User_Status === 'flagged' && (
                        <p className="mt-0.5 text-[10.5px] text-venflo-text-soft">Needs review</p>
                      )}
                      {u.User_Status === 'blocked' && (
                        <p
                          className="mt-0.5 text-[10.5px] text-venflo-text-soft"
                          title={u.User_BlockReason || undefined}
                        >
                          {u.User_BlockedUntil
                            ? `Until ${formatDate(u.User_BlockedUntil, dtPrefs)}`
                            : 'Permanent'}
                        </p>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-[12.5px] text-venflo-text-soft">
                      {u.User_LastLogin ? formatDate(u.User_LastLogin, dtPrefs) : '—'}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex flex-wrap gap-2">
                        {u.User_Status === 'flagged' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUser(u.User_ID, { User_Status: 'active' }, 'Account approved.')
                            }
                            className="rounded-full bg-venflo-green-tint px-3 py-1 text-[11px] font-semibold text-venflo-green hover:underline"
                          >
                            Approve
                          </button>
                        )}
                        {u.User_Status === 'blocked' ? (
                          <button
                            type="button"
                            onClick={() => openUnblockModal(u)}
                            className="rounded-full bg-venflo-green-tint px-3 py-1 text-[11px] font-semibold text-venflo-green hover:underline"
                          >
                            Unblock
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openBlockModal(u)}
                            className="rounded-full bg-venflo-red-tint px-3 py-1 text-[11px] font-semibold text-venflo-red hover:underline"
                          >
                            Block
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openAudit(u)}
                          className="rounded-full bg-venflo-blue-tint px-3 py-1 text-[11px] font-semibold text-venflo-blue hover:underline"
                        >
                          Audit Trail
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <p className="text-center py-8 text-venflo-text-soft text-sm">
            No event planner accounts match the current filters.
          </p>
        )}

        <TablePagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </div>

      {/* Block Account modal */}
      {blockTargets.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => { if (!blocking) setBlockTargets([]); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="block-account-modal-title"
            onSubmit={handleConfirmBlock}
            className="w-full max-w-[480px] overflow-hidden rounded-xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-venflo-border p-5">
              <div>
                <h3 id="block-account-modal-title" className="text-[15px] font-bold text-venflo-red">
                  {blockTargets.length === 1 ? 'Block Account' : `Block ${blockTargets.length} Accounts`}
                </h3>
                <p className="mt-0.5 text-[12px] text-venflo-text-soft">
                  {blockTargets.length === 1
                    ? `${blockTargets[0].User_FirstName} ${blockTargets[0].User_LastName} (${blockTargets[0].User_Email})`
                    : `${blockTargets.length} selected Event Planner accounts`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close block modal"
                disabled={blocking}
                onClick={() => setBlockTargets([])}
                className="text-venflo-text-soft hover:text-venflo-gray-900"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 p-5 text-[13px]">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  Suspension Duration
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {BLOCK_DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setBlockDuration(opt.value)}
                      className={`rounded-lg border px-2.5 py-2 text-[12px] font-semibold transition-colors ${
                        blockDuration === opt.value
                          ? 'border-venflo-red bg-venflo-red-tint text-venflo-red'
                          : 'border-venflo-border bg-white text-venflo-gray-700 hover:bg-venflo-gray-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {blockDuration === 'custom' && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      aria-label="Custom duration in days"
                      value={customDays}
                      onChange={(e) => setCustomDays(e.target.value)}
                      className="w-24 rounded-lg border border-venflo-border px-3 py-1.5 text-[13px] outline-none focus:border-venflo-blue"
                    />
                    <span className="text-[12px] text-venflo-text-soft">days</span>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="block-reason-input"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft"
                >
                  Reason <span className="text-venflo-red">*</span>
                </label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {BLOCK_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setBlockReason(preset);
                        setBlockError('');
                      }}
                      className="rounded-full border border-venflo-border bg-venflo-gray-50 px-2.5 py-1 text-[11px] font-medium text-venflo-gray-700 hover:bg-venflo-blue-tint hover:text-venflo-blue"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  id="block-reason-input"
                  type="text"
                  value={blockReason}
                  onChange={(e) => {
                    setBlockReason(e.target.value);
                    if (blockError) setBlockError('');
                  }}
                  placeholder="Explain why this account is being blocked..."
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2.5 text-[13px] outline-none focus:border-venflo-red"
                />
              </div>

              <div>
                <label
                  htmlFor="block-notes-input"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft"
                >
                  Additional Notes (Optional)
                </label>
                <textarea
                  id="block-notes-input"
                  rows={3}
                  value={blockNotes}
                  onChange={(e) => setBlockNotes(e.target.value)}
                  placeholder="Optional instructions or appeal contact shown to the user..."
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                />
              </div>

              {blockError && (
                <p role="alert" className="text-[12px] font-semibold text-venflo-red">
                  {blockError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2.5 border-t border-venflo-border p-5">
              <button
                type="button"
                disabled={blocking}
                onClick={() => setBlockTargets([])}
                className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={blocking}
                className="rounded-lg bg-venflo-red px-4 py-2 text-[12px] font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                {blocking ? 'Blocking...' : 'Confirm Block'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unblock Account modal */}
      {unblockTargets.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => { if (!unblocking) setUnblockTargets([]); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="unblock-account-modal-title"
            onSubmit={handleConfirmUnblock}
            className="w-full max-w-[460px] overflow-hidden rounded-xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-venflo-border p-5">
              <div>
                <h3 id="unblock-account-modal-title" className="text-[15px] font-bold text-venflo-green">
                  {unblockTargets.length === 1 ? 'Unblock Account' : `Unblock ${unblockTargets.length} Accounts`}
                </h3>
                <p className="mt-0.5 text-[12px] text-venflo-text-soft">
                  {unblockTargets.length === 1
                    ? `${unblockTargets[0].User_FirstName} ${unblockTargets[0].User_LastName} (${unblockTargets[0].User_Email})`
                    : `${unblockTargets.length} suspended Event Planner accounts`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close unblock modal"
                disabled={unblocking}
                onClick={() => setUnblockTargets([])}
                className="text-venflo-text-soft hover:text-venflo-gray-900"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 p-5 text-[13px]">
              {unblockTargets.length === 1 && (
                <div className="rounded-xl border border-venflo-border bg-venflo-gray-50 p-3.5 space-y-2">
                  <p className="font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                    Current Suspension
                  </p>
                  <p className="font-semibold text-venflo-blue-dark">
                    {unblockTargets[0].User_BlockReason || 'No reason recorded.'}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-venflo-text-soft">
                    <span>
                      Duration:{' '}
                      <strong className="text-venflo-gray-900">
                        {unblockTargets[0].User_BlockedUntil
                          ? `Until ${formatDateTime(unblockTargets[0].User_BlockedUntil, dtPrefs)}`
                          : 'Permanent'}
                      </strong>
                    </span>
                    {unblockTargets[0].User_BlockedAt && (
                      <span>
                        Blocked on:{' '}
                        <strong className="text-venflo-gray-900">
                          {formatDate(unblockTargets[0].User_BlockedAt, dtPrefs)}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="unblock-reason-input"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft"
                >
                  Reason for Lifting Suspension (Optional)
                </label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {UNBLOCK_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setUnblockReason(preset)}
                      className="rounded-full border border-venflo-border bg-venflo-gray-50 px-2.5 py-1 text-[11px] font-medium text-venflo-gray-700 hover:bg-venflo-green-tint hover:text-venflo-green"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  id="unblock-reason-input"
                  type="text"
                  value={unblockReason}
                  onChange={(e) => setUnblockReason(e.target.value)}
                  placeholder="Optional note recorded in the account's audit trail..."
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2.5 text-[13px] outline-none focus:border-venflo-green"
                />
              </div>

              <p className="text-[12px] text-venflo-text-soft">
                This account will immediately be able to sign in and access VenFlo again.
              </p>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-venflo-border p-5">
              <button
                type="button"
                disabled={unblocking}
                onClick={() => setUnblockTargets([])}
                className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={unblocking}
                className="rounded-lg bg-venflo-green px-4 py-2 text-[12px] font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                {unblocking ? 'Unblocking...' : 'Confirm Unblock'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Audit Trail modal */}
      {auditUser && (() => {
        const currentAuditUser = users.find((u) => u.User_ID === auditUser.User_ID) || auditUser;
        const isBlocked = currentAuditUser.User_Status === 'blocked';
        const isFlagged = currentAuditUser.User_Status === 'flagged';
        const isPremium = currentAuditUser.User_Tier === 'premium';

        const classifyLog = (log) => {
          const mod = (log.SysL_Module || '').toLowerCase();
          if (
            mod.includes('security') ||
            mod.includes('manage accounts') ||
            mod.includes('admin') ||
            log.SysL_Severity === 'critical' ||
            log.SysL_Severity === 'error'
          ) {
            return 'security';
          }
          if (mod.includes('project') || mod.includes('capture') || mod.includes('simulation') || mod.includes('gemini')) {
            return 'projects';
          }
          return 'account';
        };

        const counts = {
          all: userLogs.length,
          security: userLogs.filter((l) => classifyLog(l) === 'security').length,
          projects: userLogs.filter((l) => classifyLog(l) === 'projects').length,
          account: userLogs.filter((l) => classifyLog(l) === 'account').length,
        };

        const q = auditSearch.trim().toLowerCase();
        const filteredAuditLogs = userLogs.filter((log) => {
          if (auditFilter !== 'all' && classifyLog(log) !== auditFilter) return false;
          if (!q) return true;
          return [log.SysL_Event, log.SysL_Detail, log.SysL_Module, log.SysL_IP]
            .some((field) => field && String(field).toLowerCase().includes(q));
        });

        const hasGeminiUsage =
          Number(userGeminiUsage?.allTime?.requests || 0) > 0 ||
          Number(userGeminiUsage?.allTime?.totalTokens || 0) > 0;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(14,23,64,0.55)' }}
            onClick={() => setAuditUser(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="audit-trail-modal-title"
              className="flex w-full max-w-[680px] max-h-[85vh] flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header with account identity, badges, and quick moderation */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-venflo-border p-5">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-venflo-navy-tint text-[14px] font-bold text-venflo-blue">
                    {getInitials(currentAuditUser)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 id="audit-trail-modal-title" className="truncate text-[15.5px] font-bold text-venflo-gray-900">
                        {currentAuditUser.User_FirstName} {currentAuditUser.User_LastName}
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          isBlocked
                            ? 'bg-venflo-red-tint text-venflo-red'
                            : isFlagged
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-venflo-green-tint text-venflo-green'
                        }`}
                      >
                        {currentAuditUser.User_Status}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          isPremium
                            ? 'bg-venflo-navy-tint text-venflo-blue'
                            : 'bg-venflo-gray-100 text-venflo-gray-700'
                        }`}
                      >
                        {isPremium ? 'Premium' : 'Free'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[12px] text-venflo-text-soft">
                      {currentAuditUser.User_Email}
                    </p>
                    <p className="mt-1 text-[11px] text-venflo-text-soft">
                      Joined {currentAuditUser.User_CreatedAt ? formatDate(currentAuditUser.User_CreatedAt, dtPrefs) : '—'}
                      {' · '}
                      Last login {currentAuditUser.User_LastLogin ? formatDate(currentAuditUser.User_LastLogin, dtPrefs) : '—'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {isFlagged && (
                    <button
                      type="button"
                      onClick={() => handleUpdateUser(currentAuditUser.User_ID, { User_Status: 'active' }, 'Account approved.')}
                      className="rounded-lg bg-venflo-green-tint px-3 py-1.5 text-[11.5px] font-bold text-venflo-green hover:underline"
                    >
                      Approve
                    </button>
                  )}
                  {isBlocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAuditUser(null);
                        openUnblockModal(currentAuditUser);
                      }}
                      className="rounded-lg bg-venflo-green-tint px-3 py-1.5 text-[11.5px] font-bold text-venflo-green hover:underline"
                    >
                      Unblock
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAuditUser(null);
                        openBlockModal(currentAuditUser);
                      }}
                      className="rounded-lg bg-venflo-red-tint px-3 py-1.5 text-[11.5px] font-bold text-venflo-red hover:underline"
                    >
                      Block
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Close audit trail"
                    onClick={() => setAuditUser(null)}
                    className="ml-1 rounded-md p-1 text-venflo-text-soft hover:bg-venflo-gray-100 hover:text-venflo-gray-900"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Scrollable body */}
              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {/* Active suspension summary if blocked */}
                {isBlocked && (
                  <div className="rounded-xl border border-venflo-red/25 bg-venflo-red-tint/60 p-3.5 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-venflo-red">
                      <span>Account Suspended</span>
                      <span className="text-[11px] font-semibold">
                        {currentAuditUser.User_BlockedUntil
                          ? `Until ${formatDateTime(currentAuditUser.User_BlockedUntil, dtPrefs)}`
                          : 'Permanent suspension'}
                      </span>
                    </div>
                    {currentAuditUser.User_BlockReason && (
                      <p className="mt-1 text-venflo-gray-900">
                        <span className="font-semibold">Reason:</span> {currentAuditUser.User_BlockReason}
                      </p>
                    )}
                    {currentAuditUser.User_BlockNotes && (
                      <p className="mt-0.5 text-venflo-text-soft">{currentAuditUser.User_BlockNotes}</p>
                    )}
                  </div>
                )}

                {/* Compact Gemini API Consumption summary */}
                <div className="rounded-xl border border-venflo-border bg-venflo-gray-50/70 px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-['IBM_Plex_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700">
                      Gemini API Consumption
                    </span>
                    {userGeminiUsageStatus === 'loading' ? (
                      <span className="text-[11.5px] text-venflo-text-soft">Loading usage…</span>
                    ) : userGeminiUsageStatus === 'failed' ? (
                      <span className="text-[11.5px] text-venflo-red">Could not load usage</span>
                    ) : userGeminiUsage ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] tabular-nums">
                        <span>
                          <strong className="text-venflo-blue-dark">{Number(userGeminiUsage.today?.requests || 0).toLocaleString()} req</strong>{' '}
                          <span className="text-venflo-text-soft">today ({Number(userGeminiUsage.today?.totalTokens || 0).toLocaleString()} tok)</span>
                        </span>
                        <span>
                          <strong className="text-venflo-blue-dark">{Number(userGeminiUsage.month?.requests || 0).toLocaleString()} req</strong>{' '}
                          <span className="text-venflo-text-soft">month</span>
                        </span>
                        <span>
                          <strong className="text-venflo-blue-dark">{Number(userGeminiUsage.allTime?.requests || 0).toLocaleString()} req</strong>{' '}
                          <span className="text-venflo-text-soft">all-time ({Number(userGeminiUsage.allTime?.totalTokens || 0).toLocaleString()} tok)</span>
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11.5px] text-venflo-text-soft">No usage recorded</span>
                    )}
                  </div>
                  {hasGeminiUsage && (userGeminiUsage?.byFeature || []).length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-venflo-border/70 pt-2">
                      {userGeminiUsage.byFeature.map((f) => (
                        <span
                          key={f.feature}
                          className="rounded-md border border-venflo-border bg-white px-2 py-0.5 text-[10.5px] font-medium text-venflo-gray-700"
                        >
                          {f.feature}: {Number(f.requests || 0).toLocaleString()} req ({Number(f.totalTokens || 0).toLocaleString()} tok)
                        </span>
                      ))}
                      {userGeminiUsage?.lastCallAt && (
                        <span className="ml-auto text-[10.5px] text-venflo-text-soft">
                          Last call {formatDateTime(userGeminiUsage.lastCallAt, dtPrefs)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Activity filter & search toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter audit events">
                    {[
                      { key: 'all', label: `All (${counts.all})` },
                      { key: 'security', label: `Security & Admin (${counts.security})` },
                      { key: 'projects', label: `Projects (${counts.projects})` },
                      { key: 'account', label: `Account (${counts.account})` },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={auditFilter === tab.key}
                        onClick={() => setAuditFilter(tab.key)}
                        className={`rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                          auditFilter === tab.key
                            ? 'bg-venflo-blue text-white'
                            : 'border border-venflo-border bg-white text-venflo-text-soft hover:text-venflo-gray-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter events or details…"
                    aria-label="Filter audit events"
                    className="w-full sm:w-52 rounded-lg border border-venflo-border px-3 py-1.5 text-[12px] outline-none focus:border-venflo-blue"
                  />
                </div>

                {/* Timeline */}
                {userLogsStatus === 'loading' ? (
                  <p className="py-8 text-center text-[12.5px] text-venflo-text-soft">Loading the audit trail…</p>
                ) : userLogsStatus === 'failed' ? (
                  <p role="alert" className="rounded-lg border border-venflo-red/30 bg-venflo-red-tint p-3 text-[12px] text-venflo-red">
                    Could not load the audit trail. Try refreshing.
                  </p>
                ) : filteredAuditLogs.length > 0 ? (
                  <div className="relative space-y-3 pl-5 before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-venflo-border">
                    {filteredAuditLogs.map((log) => {
                      const isCrit = log.SysL_Severity === 'critical' || log.SysL_Severity === 'error';
                      const isWarn = log.SysL_Severity === 'warning';
                      return (
                        <div key={log.SysL_ID} className="relative rounded-lg border border-venflo-border bg-white px-3.5 py-2.5">
                          <span
                            aria-hidden="true"
                            className={`absolute -left-5 top-3.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                              isCrit ? 'bg-venflo-red' : isWarn ? 'bg-venflo-accent' : 'bg-venflo-green'
                            }`}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[13px] font-semibold text-venflo-gray-900">{log.SysL_Event}</p>
                            <div className="flex items-center gap-1.5">
                              {log.SysL_Module && (
                                <span className="rounded-md bg-venflo-gray-100 px-2 py-0.5 text-[10px] font-semibold text-venflo-gray-700">
                                  {log.SysL_Module}
                                </span>
                              )}
                              {(isCrit || isWarn) && (
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    isCrit ? 'bg-venflo-red-tint text-venflo-red' : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {log.SysL_Severity}
                                </span>
                              )}
                            </div>
                          </div>
                          {log.SysL_Detail && (
                            <p className="mt-1 text-[12px] leading-relaxed text-venflo-gray-700">{log.SysL_Detail}</p>
                          )}
                          <p className="mt-1 text-[11px] text-venflo-text-soft">
                            {formatDateTime(log.SysL_CreatedAt, dtPrefs)}
                            {log.SysL_IP ? ` · IP ${log.SysL_IP}` : ''}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : userLogs.length > 0 ? (
                  <div className="rounded-xl border border-dashed border-venflo-border py-8 text-center">
                    <p className="text-[12.5px] text-venflo-text-soft">No audit events match your filter.</p>
                    <button
                      type="button"
                      onClick={() => { setAuditFilter('all'); setAuditSearch(''); }}
                      className="mt-1.5 text-[12px] font-semibold text-venflo-blue hover:underline"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="relative space-y-3 pl-5 before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-venflo-border">
                    <div className="relative rounded-lg border border-venflo-border bg-white px-3.5 py-2.5">
                      <span className="absolute -left-5 top-3.5 h-2.5 w-2.5 rounded-full bg-venflo-green ring-2 ring-white" />
                      <p className="text-[13px] font-semibold text-venflo-gray-900">
                        Status: {currentAuditUser.User_Status === 'active' ? 'Active' : currentAuditUser.User_Status}
                      </p>
                      <p className="mt-0.5 text-[11px] text-venflo-text-soft">Current account state</p>
                    </div>
                    <div className="relative rounded-lg border border-venflo-border bg-white px-3.5 py-2.5">
                      <span className="absolute -left-5 top-3.5 h-2.5 w-2.5 rounded-full bg-venflo-blue ring-2 ring-white" />
                      <p className="text-[13px] font-semibold text-venflo-gray-900">Account created</p>
                      <p className="mt-0.5 text-[11px] text-venflo-text-soft">
                        {currentAuditUser.User_CreatedAt ? formatDate(currentAuditUser.User_CreatedAt, dtPrefs) : '—'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-venflo-border bg-[#FBFBFD] px-5 py-3.5">
                <span className="text-[11.5px] text-venflo-text-soft">
                  Showing {filteredAuditLogs.length} of {userLogs.length} event{userLogs.length === 1 ? '' : 's'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={refreshAudit}
                    disabled={userLogsStatus === 'loading'}
                    className="rounded-lg border border-venflo-border bg-white px-3.5 py-1.5 text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-50"
                  >
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuditUser(null)}
                    className="rounded-lg bg-venflo-blue px-4 py-1.5 text-[12px] font-bold text-white hover:bg-venflo-blue-light"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
