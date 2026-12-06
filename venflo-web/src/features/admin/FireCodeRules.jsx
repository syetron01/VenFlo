import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { fetchRules } from '../../store/complianceSlice';
import { commitRulesAsync, fetchPlatformHealth, rollbackRuleAsync } from '../../store/adminSlice';
import { fetchNotifications } from '../../store/notificationSlice';
import { adminApi } from '../../api/endpoints';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { toast } from '../../utils/toast';
import { resolveApiUrl } from '../../api/client';

/* Safety metric categories (prototype layout) */
const SAFETY_METRICS = [
  { icon: '🏛', name: 'Occupancy Classification Rules', sub: 'Load factors per venue and event type', key: 'Occupancy' },
  { icon: '🚪', name: 'Egress & Clearance Rules', sub: 'Exit widths, travel distance, aisle clearances', key: 'Egress' },
  { icon: '🏗', name: 'Structural & Load Rules', sub: 'Stage, platform, and temporary-structure limits', key: 'Structures' },
  { icon: '🎪', name: 'Assembly-Specific Overrides', sub: 'Custom thresholds for outdoor and mixed-use venues', key: 'Assembly' },
];

export default function FireCodeRules() {
  const dispatch = useDispatch();
  const { fireCodeRules } = useSelector((state) => state.compliance);
  const dtPrefs = useDateTimePrefs();

  /* Staged local changes: { [ruleId]: newValue }; `drafts` keeps the raw text
     the admin is typing so a half-typed number survives a re-render and
     Discard can put the input back. */
  const [stagedChanges, setStagedChanges] = useState({});
  const [drafts, setDrafts] = useState({});
  const [showCommitModal, setShowCommitModal] = useState(false);
  const [showRollbackModal, setShowRollbackModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showMetricsModal, setShowMetricsModal] = useState(false);
  const [historyPage,setHistoryPage]=useState(1);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState('');
  const [rollingBack, setRollingBack] = useState(false);
  const [rollbackError, setRollbackError] = useState('');
  const [selectedRollbackIds, setSelectedRollbackIds] = useState([]);
  const [verification, setVerification] = useState(null);
  const [verificationLoading, setVerificationLoading] = useState(true);
  const [intervalDraft, setIntervalDraft] = useState('90');
  const [updatingVerification, setUpdatingVerification] = useState(false);

  useEffect(() => {
    let active = true;
    adminApi.ruleVerification()
      .then((data) => {
        if (active) {
          setVerification(data);
          setIntervalDraft(String(data?.reviewIntervalDays ?? 90));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setVerificationLoading(false);
      });
    return () => { active = false; };
  }, []);

  const parsedInterval = Math.max(1, Math.min(365, parseInt(intervalDraft, 10) || 90));
  const intervalDirty = verification && parsedInterval !== (verification.reviewIntervalDays ?? 90);

  const handleSaveInterval = async () => {
    if (updatingVerification) return;
    setUpdatingVerification(true);
    try {
      const updated = await adminApi.updateRuleVerification({
        review_interval_days: parsedInterval,
      });
      setVerification(updated);
      setIntervalDraft(String(updated?.reviewIntervalDays ?? parsedInterval));
      dispatch(fetchPlatformHealth());
      toast.success(`Reminder interval set to ${parsedInterval} ${parsedInterval === 1 ? 'day' : 'days'}.`);
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Could not update reminder interval.');
    } finally {
      setUpdatingVerification(false);
    }
  };

  const handleMarkVerified = async () => {
    if (updatingVerification) return;
    setUpdatingVerification(true);
    try {
      const updated = await adminApi.updateRuleVerification({
        status: 'verified',
        review_interval_days: parsedInterval,
      });
      setVerification(updated);
      setIntervalDraft(String(updated?.reviewIntervalDays ?? parsedInterval));
      dispatch(fetchPlatformHealth());
      toast.success('Fire Code Rules marked as verified against BFP.');
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Could not update verification status.');
    } finally {
      setUpdatingVerification(false);
    }
  };

  const rollbackableRules = fireCodeRules.filter((r) => (r.Frcode_Version ?? 1) > 1);

  /* Frcode_ID is an API integer; Object.entries gives string keys, so both
     sides have to be compared as strings or the review list is always empty
     and the Commit button never enables. */
  const changedRules = Object.entries(stagedChanges)
    .map(([id, newValue]) => ({ rule: fireCodeRules.find((r) => String(r.Frcode_ID) === String(id)), newValue }))
    .filter((x) => x.rule);

  const handleValueChange = (rule, rawValue) => {
    setDrafts({ ...drafts, [rule.Frcode_ID]: rawValue });
    const val = parseFloat(rawValue);
    const next = { ...stagedChanges };
    if (Number.isFinite(val) && val !== rule.Frcode_CurrentValue) next[rule.Frcode_ID] = val;
    else delete next[rule.Frcode_ID];
    setStagedChanges(next);
  };

  const handleDiscard = () => {
    setStagedChanges({});
    setDrafts({});
    setCommitError('');
  };

  /* Commit every staged rule in one atomic request, then re-read the rules so
     the version number and timestamp come from the server. The server also
     fans out a regulatory notification to every active user, so on failure
     nothing is saved and everything stays staged with the error shown. */
  const handleConfirmCommit = async () => {
    if (committing) return;
    setCommitting(true);
    setCommitError('');
    try {
      const res = await dispatch(commitRulesAsync(
        changedRules.map(({ rule, newValue }) => ({ rule_id: rule.Frcode_ID, new_value: newValue }))
      )).unwrap();
      await dispatch(fetchRules());
      dispatch(fetchNotifications());
      setStagedChanges({});
      setDrafts({});
      setShowCommitModal(false);
      const n = res.rules.length;
      const users = res.notified;
      toast.success(`${n} rule change${n === 1 ? '' : 's'} committed — ${users} user${users === 1 ? '' : 's'} notified.`);
    } catch (err) {
      setCommitError(err || 'Could not commit the changes — nothing was saved.');
    } finally {
      setCommitting(false);
    }
  };

  const openRollbackModal = () => {
    setRollbackError('');
    setSelectedRollbackIds(rollbackableRules.map((r) => r.Frcode_ID));
    setShowRollbackModal(true);
  };

  const toggleRollbackId = (ruleId) => {
    setSelectedRollbackIds((prev) =>
      prev.includes(ruleId) ? prev.filter((id) => id !== ruleId) : [...prev, ruleId]
    );
  };

  const handleConfirmRollback = async () => {
    if (rollingBack || selectedRollbackIds.length === 0) return;
    setRollingBack(true);
    setRollbackError('');
    const succeeded = [];
    const failed = [];
    for (const ruleId of selectedRollbackIds) {
      try {
        await dispatch(rollbackRuleAsync(ruleId)).unwrap();
        succeeded.push(ruleId);
      } catch (err) {
        const title = fireCodeRules.find((r) => r.Frcode_ID === ruleId)?.Frcode_Title || `Rule #${ruleId}`;
        const msg = typeof err === 'string' ? err : err?.message || 'Rollback failed.';
        failed.push(`${title}: ${msg}`);
      }
    }
    try {
      if (succeeded.length > 0) {
        await dispatch(fetchRules());
        setStagedChanges({});
        setDrafts({});
        toast.success(
          `Rolled back ${succeeded.length} rule${succeeded.length === 1 ? '' : 's'} to the previous version.`
        );
      }
      if (failed.length > 0) {
        const errMsg = failed.join(' · ');
        setRollbackError(errMsg);
        toast.error(errMsg);
      } else {
        setShowRollbackModal(false);
      }
    } finally {
      setRollingBack(false);
    }
  };

  const formatUnit = (rule) => {
    const map = { meters: 'm', 'sqm/person': 'p/m²', 'sq.m': 'm²' };
    return map[rule.Frcode_Unit] || rule.Frcode_Unit || '';
  };

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Fire Code Rules Management</h1>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-navy-tint text-venflo-blue">RA 9514 Ruleset v4.2</span>
            </div>
            <p className="text-[13px] text-venflo-text-soft mt-0.5">Configure occupancy, clearance, and egress thresholds enforced across every live project.</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <a
              href={resolveApiUrl('/kb/source-documents/ra-9514')}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-venflo-border bg-white px-4 py-2.5 text-[12px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
            >
              RA 9514 Source PDF ↗
            </a>
            <button onClick={() => setShowMetricsModal(true)}
              className="rounded-full bg-venflo-blue px-4 py-2.5 text-[12px] font-semibold text-white transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
              Safety Metrics
            </button>
            <button onClick={() => setShowHistoryModal(true)}
              className="rounded-full bg-venflo-blue px-4 py-2.5 text-[12px] font-semibold text-white transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
              View History
            </button>
            <button onClick={openRollbackModal}
              className="rounded-full bg-venflo-red px-4 py-2.5 text-[12px] font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
              Rollback to Previous Version
            </button>
          </div>
        </div>
      </div>

      {/* BFP Source Verification bar */}
      {verificationLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading BFP verification status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-venflo-border bg-white px-5 py-3.5 animate-pulse"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="h-6 w-24 rounded-full bg-venflo-border" />
            <div className="h-4 w-64 rounded bg-venflo-border" />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-36 rounded-lg bg-venflo-border" />
            <div className="h-8 w-24 rounded-lg bg-venflo-border" />
          </div>
        </div>
      ) : verification && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-venflo-border bg-white px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                verification.effectiveStatus === 'verified'
                  ? 'bg-venflo-green-tint text-venflo-green'
                  : 'bg-venflo-accent-light text-[#8A5A00]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {verification.effectiveStatus === 'verified' ? 'BFP Verified' : 'Unverified'}
            </span>
            <div className="text-[12.5px] text-venflo-gray-700">
              <span className="font-semibold text-venflo-blue-dark">{verification.edition}</span>
              {verification.lastVerifiedAt && (
                <span className="ml-2 text-venflo-text-soft">
                  · Last verified {formatDate(verification.lastVerifiedAt, dtPrefs)}
                </span>
              )}
              <a
                href={verification.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-2 font-semibold text-venflo-blue hover:underline"
              >
                Check BFP page ↗
              </a>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-[12px] text-venflo-gray-700">
              <span>Remind every</span>
              <input
                type="number"
                min={1}
                max={365}
                aria-label="Reminder interval in days"
                value={intervalDraft}
                onChange={(e) => setIntervalDraft(e.target.value)}
                className="w-16 rounded-lg border border-venflo-border px-2 py-1 text-center text-[12px] font-semibold text-venflo-blue-dark outline-none focus:border-venflo-blue"
              />
              <span>days</span>
            </label>
            {intervalDirty && (
              <button
                type="button"
                disabled={updatingVerification}
                onClick={handleSaveInterval}
                className="rounded-lg border border-venflo-border px-3 py-1.5 text-[12px] font-semibold text-venflo-blue hover:bg-venflo-blue-tint disabled:opacity-50"
              >
                Save
              </button>
            )}
            <button
              type="button"
              disabled={updatingVerification}
              onClick={handleMarkVerified}
              className="rounded-lg bg-venflo-blue px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-venflo-blue-light disabled:opacity-50"
            >
              {updatingVerification ? 'Saving…' : 'Mark Verified'}
            </button>
          </div>
        </div>
      )}

      {/* Two-panel grid */}
      <div className="grid grid-cols-2 gap-4">
        {/* Left: Edit Parameters */}
        <div className="overflow-hidden rounded-xl border border-venflo-border bg-white">
          <div className="border-b border-venflo-border bg-venflo-blue-tint/70 px-5 py-4">
            <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Edit Parameters</h2>
            <p className="text-[11.5px] text-venflo-text-soft">Changes stage in Review before commit.</p>
          </div>
          <div className="p-5">
          <div className="space-y-4">
            {fireCodeRules.map((rule) => {
              const isChanged = stagedChanges[rule.Frcode_ID] !== undefined;
              return (
                <div key={rule.Frcode_ID} className="flex items-center justify-between gap-3 pb-4 border-b border-venflo-border last:border-b-0 last:pb-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-[13.5px] font-semibold text-venflo-gray-900">{rule.Frcode_Title}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-venflo-text-soft">
                      <span>{rule.Frcode_Section}</span>
                      <a
                        href={resolveApiUrl(rule.Frcode_SourceUrl || '/kb/source-documents/ra-9514')}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-venflo-blue hover:underline"
                      >
                        View source PDF ↗
                      </a>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <input
                      type="number"
                      step="0.01"
                      value={drafts[rule.Frcode_ID] ?? String(rule.Frcode_CurrentValue)}
                      onChange={(e) => handleValueChange(rule, e.target.value)}
                      className={`w-20 px-3 py-2 border rounded-lg text-[13px] text-right font-semibold outline-none transition-colors ${
                        isChanged ? 'border-venflo-accent bg-venflo-accent-light text-venflo-accent' : 'border-venflo-border text-venflo-gray-900'
                      }`}
                    />
                    <span className="text-[11.5px] font-semibold text-venflo-text-soft w-10">{formatUnit(rule)}</span>
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </div>

        {/* Right: Review & Commit */}
        <div className="flex flex-col overflow-hidden rounded-xl border border-venflo-border bg-white">
          <div className="border-b border-venflo-border bg-venflo-blue-tint/70 px-5 py-4">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-venflo-gray-900">Review &amp; Commit Changes</h2>
              <span className="text-[11px] font-bold text-venflo-text-soft">{changedRules.length} changes</span>
            </div>
            <p className="text-[11.5px] text-venflo-text-soft">Old vs new values appear here before you commit.</p>
          </div>
          <div className="flex flex-1 flex-col p-5">

          {changedRules.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center p-8">
              <p className="text-[13px] text-venflo-text-soft">No parameter changes yet. Edit a value on the left to see the old-vs-new diff here.</p>
            </div>
          ) : (
            <div className="space-y-3 flex-1">
              {changedRules.map(({ rule, newValue }) => (
                <div key={rule.Frcode_ID} className="border border-venflo-border rounded-lg p-3">
                  <p className="text-[13px] font-semibold text-venflo-gray-900 mb-1.5">{rule.Frcode_Title}</p>
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className="line-through text-venflo-red">{rule.Frcode_CurrentValue}{formatUnit(rule)}</span>
                    <span className="text-venflo-text-soft">→</span>
                    <span className="text-venflo-green font-bold">{newValue}{formatUnit(rule)}</span>
                  </div>
                </div>
              ))}
              <p className="text-[11.5px] text-venflo-text-soft leading-relaxed">
                All active planners and administrators will be notified to review and apply the update — applying re-checks a project against the new thresholds.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-venflo-border mt-4">
            <button onClick={handleDiscard} disabled={changedRules.length === 0}
              className={`px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold transition-colors ${
                changedRules.length > 0 ? 'text-venflo-text hover:bg-[#F7F8FC]' : 'text-venflo-gray-300 cursor-not-allowed'
              }`}>
              Discard Changes
            </button>
            <button onClick={() => setShowCommitModal(true)} disabled={changedRules.length === 0}
              className={`px-5 py-2 rounded-lg text-[12px] font-bold transition-colors ${
                changedRules.length > 0 ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
              }`}>
              Commit Changes
            </button>
          </div>
          </div>
        </div>
      </div>

      <p className="text-center text-[11.5px] text-venflo-text-soft">
        Last committed by <strong className="text-venflo-gray-900">System Administrator</strong> on Jul 2, 2026, 3:20 PM — {fireCodeRules.length} active rules currently enforced.
      </p>

      {/* Safety Metrics modal */}
      {showMetricsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowMetricsModal(false)}>
          <div className="w-[500px] max-w-[95vw] rounded-xl bg-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-venflo-border p-5">
              <div>
                <h3 className="text-[15px] font-bold text-venflo-gray-900">Safety Metrics</h3>
                <p className="mt-0.5 text-[11.5px] text-venflo-text-soft">Rule categories currently enforced across all venues.</p>
              </div>
              <button onClick={() => setShowMetricsModal(false)} aria-label="Close safety metrics" className="text-venflo-text-soft">✕</button>
            </div>
            <div className="space-y-3 p-5">
              {SAFETY_METRICS.map((m) => {
                const count = fireCodeRules.filter((r) => {
                  if (m.key === 'Egress') return r.Frcode_Category === 'Egress';
                  if (m.key === 'Occupancy') return r.Frcode_Category === 'Occupancy' || r.Frcode_Category === 'Building Design';
                  return true;
                }).length;
                return (
                  <div key={m.name} className="flex items-center gap-3">
                    <span className="w-7 text-center text-lg">{m.icon}</span>
                    <div className="flex-1">
                      <p className="text-[13.5px] font-semibold text-venflo-gray-900">{m.name}</p>
                      <p className="text-[11px] text-venflo-text-soft">{m.sub}</p>
                    </div>
                    <span className="text-[20px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{count}</span>
                    <span className="rounded-full bg-venflo-green-tint px-2.5 py-1 text-[11px] font-bold text-venflo-green">Enforced</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Commit modal */}
      {showCommitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowCommitModal(false)}>
          <div className="bg-white rounded-xl w-[500px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">Commit Changes</h3>
              <button onClick={() => setShowCommitModal(false)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-venflo-navy-tint rounded-lg p-4 text-center">
                <p className="text-[32px] font-bold text-venflo-blue" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{changedRules.length}</p>
                <p className="text-[12px] text-venflo-blue/70 font-semibold">parameter change{changedRules.length === 1 ? '' : 's'} — every active planner and administrator will be notified to review and apply them</p>
              </div>
              <div className="space-y-2">
                {changedRules.map(({ rule, newValue }) => (
                  <p key={rule.Frcode_ID} className="text-[13px]">
                    <span className="text-venflo-gray-900 font-semibold">{rule.Frcode_Title}:</span>{' '}
                    <span className="line-through text-venflo-red">{rule.Frcode_CurrentValue}</span>
                    {' → '}
                    <span className="text-venflo-green font-bold">{newValue}</span>
                  </p>
                ))}
              </div>
              <div className="bg-venflo-accent-light border border-venflo-accent/30 rounded-lg p-3.5 text-[12px] text-venflo-accent leading-relaxed">
                Projects currently passing may return new violations once the update is applied. This action is versioned — you can roll back afterward if needed.
              </div>
              {commitError && (
                <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-3.5 text-[12px] text-venflo-red leading-relaxed">
                  {commitError}
                </div>
              )}
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowCommitModal(false)} disabled={committing}
                className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-50">
                Cancel
              </button>
              <button onClick={handleConfirmCommit} disabled={committing}
                className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light disabled:opacity-60">
                {committing ? 'Committing…' : 'Confirm Commit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rollback modal */}
      {showRollbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => !rollingBack && setShowRollbackModal(false)}>
          <div role="dialog" aria-modal="true" aria-label="Rollback to Previous Version" className="bg-white rounded-xl w-[500px] max-w-[95vw]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Rollback to Previous Version</h3>
              <button onClick={() => !rollingBack && setShowRollbackModal(false)} disabled={rollingBack} className="text-venflo-text-soft disabled:opacity-50">✕</button>
            </div>
            <div className="p-5 space-y-3">
              {rollbackableRules.length === 0 ? (
                <div className="rounded-lg border border-venflo-border bg-[#F7F8FC] p-4 text-[12.5px] text-venflo-text-soft leading-relaxed">
                  No rules have a previous version to roll back to yet. Commit a rule change first to create a version checkpoint.
                </div>
              ) : (
                <>
                  <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-3.5 text-[12.5px] text-venflo-red leading-relaxed">
                    Select the rule(s) to revert to their previous committed value. This takes effect immediately across compliance checks.
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-venflo-border rounded-lg border border-venflo-border">
                    {rollbackableRules.map((rule) => {
                      const checked = selectedRollbackIds.includes(rule.Frcode_ID);
                      return (
                        <label
                          key={rule.Frcode_ID}
                          className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px] hover:bg-[#F7F8FC]"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={rollingBack}
                              onChange={() => toggleRollbackId(rule.Frcode_ID)}
                              className="h-3.5 w-3.5 accent-venflo-red"
                            />
                            <span className="truncate font-semibold text-venflo-gray-900">{rule.Frcode_Title}</span>
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold text-venflo-text-soft">
                            v{rule.Frcode_Version} → v{rule.Frcode_Version - 1}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
              {rollbackError && (
                <div role="alert" className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-3.5 text-[12px] text-venflo-red leading-relaxed">
                  {rollbackError}
                </div>
              )}
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowRollbackModal(false)} disabled={rollingBack} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-50">Cancel</button>
              <button
                onClick={handleConfirmRollback}
                disabled={rollingBack || selectedRollbackIds.length === 0}
                className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {rollingBack ? 'Rolling back…' : 'Confirm Rollback'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Version History modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowHistoryModal(false)}>
          <div className="bg-white rounded-xl w-[560px] max-h-[80vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">Version History</h3>
              <button onClick={() => setShowHistoryModal(false)} className="text-venflo-text-soft">✕</button>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-[#FBFBFD] border-b border-venflo-border">
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Editor</th>
                  <th className="px-4 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody>
                {pageSlice(fireCodeRules, historyPage).map((rule, i) => (
                  <tr key={rule.Frcode_ID} className="border-b border-venflo-border last:border-b-0">
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2">
                        <span className="text-[12.5px] font-bold text-venflo-gray-900">v{rule.Frcode_Version}.{i}</span>
                        {i === 0 && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-venflo-green-tint text-venflo-green">current</span>}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[12.5px] text-venflo-text-soft">{rule.Frcode_LastUpdated ? formatDate(rule.Frcode_LastUpdated, dtPrefs) : '—'}</td>
                    <td className="px-4 py-3 text-[12.5px] text-venflo-text-soft">System Administrator</td>
                    <td className="px-4 py-3 text-[12.5px] text-venflo-gray-900">{rule.Frcode_Description?.slice(0, 60)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination page={historyPage} total={fireCodeRules.length} onPageChange={setHistoryPage} />
            <div className="p-5 border-t border-venflo-border flex justify-end">
              <button onClick={() => setShowHistoryModal(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
