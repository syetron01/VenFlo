import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { fetchRules } from '../../store/complianceSlice';
import { commitRulesAsync, fetchPlatformHealth, rollbackRuleAsync } from '../../store/adminSlice';
import { fetchNotifications } from '../../store/notificationSlice';
import { adminApi, complianceApi } from '../../api/endpoints';
import { formatDate, formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { toast } from '../../utils/toast';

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
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [invalidDrafts, setInvalidDrafts] = useState({});
  const [ruleMetrics, setRuleMetrics] = useState([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({
    title: '',
    section: '',
    category: 'Egress',
    metric: 'Min_Wall_Clearance',
    value: '0.5',
    compliance_level: 'mandatory',
    description: '',
  });
  const [addingRule, setAddingRule] = useState(false);
  const [addError, setAddError] = useState('');
  const [removingRuleId, setRemovingRuleId] = useState(null);
  const [archivedRules, setArchivedRules] = useState([]);
  const [showArchived, setShowArchived] = useState(true);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState('');
  const [restoringRuleId, setRestoringRuleId] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ title: '', section: '', description: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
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
    adminApi.ruleMetrics()
      .then((metrics) => {
        if (active && Array.isArray(metrics)) setRuleMetrics(metrics);
      })
      .catch(() => {});
    complianceApi.listRules(false)
      .then((all) => {
        if (active && Array.isArray(all)) {
          const customKeys = new Set([
            'Min_Wall_Clearance', 'Min_Exit_Count', 'Total_Exit_Width_Min',
            'Max_Floor_Coverage_Pct', 'Min_Stage_Exit_Distance', 'Max_Asset_Count',
            'Advisory_Checklist',
          ]);
          setArchivedRules(all.filter((r) => r.Frcode_IsActive === false && !customKeys.has(r.Frcode_Metric)));
        }
      })
      .catch(() => {});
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
    const nextInvalid = { ...invalidDrafts };
    if (rawValue.trim() === '' || !Number.isFinite(val) || val <= 0) {
      nextInvalid[rule.Frcode_ID] = 'Must be > 0';
      delete next[rule.Frcode_ID];
    } else {
      delete nextInvalid[rule.Frcode_ID];
      if (val !== rule.Frcode_CurrentValue) next[rule.Frcode_ID] = val;
      else delete next[rule.Frcode_ID];
    }
    setInvalidDrafts(nextInvalid);
    setStagedChanges(next);
  };

  const handleDiscard = () => {
    setStagedChanges({});
    setDrafts({});
    setInvalidDrafts({});
    setCommitError('');
  };

  const openHistoryModal = async () => {
    setShowHistoryModal(true);
    setHistoryPage(1);
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const rows = await adminApi.allRuleHistory();
      setHistoryRows(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setHistoryError(typeof err === 'string' ? err : err?.message || 'Could not load version history.');
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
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
    const map = { meters: 'm', 'sqm/person': 'm²/person', 'sq.m': 'm²' };
    return map[rule.Frcode_Unit] || rule.Frcode_Unit || '';
  };

  const openAddModal = () => {
    const first = ruleMetrics[0];
    setAddForm({
      title: '',
      section: '',
      category: 'Egress',
      metric: first?.metric || 'Min_Wall_Clearance',
      value: String(first?.default_value ?? 0.5),
      compliance_level: 'mandatory',
      description: '',
    });
    setAddError('');
    setShowAddModal(true);
  };

  const handleMetricSelect = (metricKey) => {
    const spec = ruleMetrics.find((m) => m.metric === metricKey);
    setAddForm((prev) => ({
      ...prev,
      metric: metricKey,
      value: String(spec?.default_value ?? prev.value ?? 1),
      compliance_level: metricKey === 'Advisory_Checklist' ? 'advisory' : prev.compliance_level,
    }));
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    if (addingRule) return;
    if (!addForm.title.trim() || !addForm.section.trim()) {
      setAddError('Rule title and RA 9514 section citation are required.');
      return;
    }
    const numVal = addForm.metric === 'Advisory_Checklist' ? 1 : parseFloat(addForm.value);
    if (!Number.isFinite(numVal) || numVal <= 0) {
      setAddError('Threshold value must be greater than 0.');
      return;
    }
    setAddingRule(true);
    setAddError('');
    try {
      await adminApi.createRule({
        title: addForm.title.trim(),
        section: addForm.section.trim(),
        category: addForm.category,
        metric: addForm.metric,
        value: numVal,
        compliance_level: addForm.compliance_level,
        description: addForm.description.trim() || null,
      });
      await dispatch(fetchRules());
      dispatch(fetchNotifications());
      setShowAddModal(false);
      toast.success(`Added rule "${addForm.title.trim()}".`);
    } catch (err) {
      setAddError(typeof err === 'string' ? err : err?.message || 'Could not create rule.');
    } finally {
      setAddingRule(false);
    }
  };

  const refreshArchivedRules = async () => {
    try {
      const all = await complianceApi.listRules(false);
      if (Array.isArray(all)) {
        const customKeys = new Set([
          'Min_Wall_Clearance', 'Min_Exit_Count', 'Total_Exit_Width_Min',
          'Max_Floor_Coverage_Pct', 'Min_Stage_Exit_Distance', 'Max_Asset_Count',
          'Advisory_Checklist',
        ]);
        setArchivedRules(all.filter((r) => r.Frcode_IsActive === false && !customKeys.has(r.Frcode_Metric)));
      }
    } catch {
      /* non-fatal */
    }
  };

  const openArchiveModal = (rule) => {
    setArchiveTarget(rule);
    setArchiveReason('');
    setArchiveError('');
  };

  const handleConfirmArchive = async (e) => {
    e.preventDefault();
    if (!archiveTarget || archiving) return;
    const reason = archiveReason.trim();
    if (reason.length < 5) {
      setArchiveError('Please enter a brief reason (at least 5 characters).');
      return;
    }
    setArchiving(true);
    setArchiveError('');
    try {
      await adminApi.setRuleStatus(archiveTarget.Frcode_ID, { is_active: false, reason });
      await dispatch(fetchRules());
      await refreshArchivedRules();
      dispatch(fetchNotifications());
      setStagedChanges((prev) => {
        const next = { ...prev };
        delete next[archiveTarget.Frcode_ID];
        return next;
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[archiveTarget.Frcode_ID];
        return next;
      });
      toast.success(`Archived rule "${archiveTarget.Frcode_Title}".`);
      setArchiveTarget(null);
    } catch (err) {
      setArchiveError(typeof err === 'string' ? err : err?.message || 'Could not archive rule.');
    } finally {
      setArchiving(false);
    }
  };

  const handleRestoreRule = async (rule) => {
    if (restoringRuleId !== null) return;
    setRestoringRuleId(rule.Frcode_ID);
    try {
      await adminApi.setRuleStatus(rule.Frcode_ID, { is_active: true });
      await dispatch(fetchRules());
      await refreshArchivedRules();
      dispatch(fetchNotifications());
      toast.success(`Restored rule "${rule.Frcode_Title}".`);
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Could not restore rule.');
    } finally {
      setRestoringRuleId(null);
    }
  };

  const openEditModal = (rule) => {
    setEditTarget(rule);
    setEditForm({
      title: rule.Frcode_Title || '',
      section: rule.Frcode_Section || '',
      description: rule.Frcode_Description || '',
    });
    setEditError('');
  };

  const handleSaveMetadata = async (e) => {
    e.preventDefault();
    if (!editTarget || savingEdit) return;
    const title = editForm.title.trim();
    const section = editForm.section.trim();
    if (title.length < 2 || section.length < 2) {
      setEditError('Rule title and RA 9514 section must each be at least 2 characters.');
      return;
    }
    setSavingEdit(true);
    setEditError('');
    try {
      await adminApi.updateRuleMetadata(editTarget.Frcode_ID, {
        title,
        section,
        description: editForm.description.trim() || null,
      });
      await dispatch(fetchRules());
      toast.success(`Updated details for "${title}".`);
      setEditTarget(null);
    } catch (err) {
      setEditError(typeof err === 'string' ? err : err?.message || 'Could not update rule details.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRemoveCustomRule = async (rule) => {
    if (removingRuleId !== null) return;
    setRemovingRuleId(rule.Frcode_ID);
    try {
      await adminApi.deleteRule(rule.Frcode_ID);
      await dispatch(fetchRules());
      toast.success(`Removed custom rule "${rule.Frcode_Title}".`);
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Could not remove rule.');
    } finally {
      setRemovingRuleId(null);
    }
  };

  const latestUpdatedAt = fireCodeRules
    .map((r) => r.Frcode_LastUpdated)
    .filter(Boolean)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null;
  const hasInvalidDrafts = Object.keys(invalidDrafts).length > 0;

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Fire Code Rules Management</h1>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-navy-tint text-venflo-blue">
                {verification?.edition || 'RA 9514 — 2019 RIRR'}
              </span>
            </div>
            <p className="text-[13px] text-venflo-text-soft mt-0.5">Configure occupancy, clearance, and egress thresholds enforced across every live project.</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <a
              href="https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-venflo-border bg-white px-4 py-2.5 text-[12px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
            >
              BFP RA 9514 Website ↗
            </a>
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-full bg-venflo-blue px-4 py-2.5 text-[12px] font-semibold text-white transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
            >
              + Add Rule
            </button>
            <button onClick={openHistoryModal}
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
                  : verification.effectiveStatus === 'outdated'
                    ? 'bg-venflo-red-tint text-venflo-red'
                    : 'bg-venflo-accent-light text-[#8A5A00]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {verification.effectiveStatus === 'verified'
                ? 'Verified'
                : verification.effectiveStatus === 'review_due'
                  ? 'Partially Verified'
                  : 'Outdated'}
            </span>
            <div className="text-[12.5px] text-venflo-gray-700">
              <span className="font-semibold text-venflo-blue-dark">{verification.edition}</span>
              {verification.lastVerifiedAt && (
                <span className="ml-2 text-venflo-text-soft">
                  · Last verified {formatDate(verification.lastVerifiedAt, dtPrefs)}
                </span>
              )}
              {verification.warning && (
                <span className="ml-2 font-medium text-[#8A5A00]">
                  · {verification.warning}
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
            {(() => {
              const activeLoadFactorCount = fireCodeRules.filter((r) => r.Frcode_Metric === 'Occupant_Load_Factor').length;
              return fireCodeRules.map((rule) => {
              const isChanged = stagedChanges[rule.Frcode_ID] !== undefined;
              const isCustomRule = ruleMetrics.some((m) => m.metric === rule.Frcode_Metric) ||
                ['Min_Wall_Clearance', 'Min_Exit_Count', 'Total_Exit_Width_Min', 'Max_Floor_Coverage_Pct', 'Min_Stage_Exit_Distance', 'Max_Asset_Count', 'Advisory_Checklist'].includes(rule.Frcode_Metric);
              const isChecklist = rule.Frcode_Metric === 'Advisory_Checklist';
              const isLastLoadFactor = rule.Frcode_Metric === 'Occupant_Load_Factor' && activeLoadFactorCount <= 1;
              return (
                <div key={rule.Frcode_ID} className="flex items-center justify-between gap-3 pb-4 border-b border-venflo-border last:border-b-0 last:pb-0">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-[13.5px] font-semibold text-venflo-gray-900">{rule.Frcode_Title}</p>
                      {isCustomRule && (
                        <span className="rounded-full bg-venflo-navy-tint px-2 py-0.5 text-[10px] font-bold text-venflo-blue">
                          {isChecklist ? 'Checklist' : 'Custom'}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-venflo-text-soft">
                      <span>{rule.Frcode_Section}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {isChecklist ? (
                      <span className="rounded-full bg-venflo-gray-100 px-3 py-1 text-[11px] font-semibold text-venflo-gray-700">
                        Manual Check
                      </span>
                    ) : (
                      <div className="flex flex-col items-end">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={drafts[rule.Frcode_ID] ?? String(rule.Frcode_CurrentValue)}
                            onChange={(e) => handleValueChange(rule, e.target.value)}
                            className={`w-20 px-3 py-2 border rounded-lg text-[13px] text-right font-semibold outline-none transition-colors ${
                              invalidDrafts[rule.Frcode_ID]
                                ? 'border-venflo-red bg-venflo-red-tint text-venflo-red'
                                : isChanged
                                  ? 'border-venflo-accent bg-venflo-accent-light text-venflo-accent'
                                  : 'border-venflo-border text-venflo-gray-900'
                            }`}
                          />
                          <span className="text-[11.5px] font-semibold text-venflo-text-soft w-16 whitespace-nowrap">{formatUnit(rule)}</span>
                        </div>
                        {invalidDrafts[rule.Frcode_ID] && (
                          <span className="mt-1 text-[10.5px] font-semibold text-venflo-red">
                            {invalidDrafts[rule.Frcode_ID]}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Edit Details"
                        title="Edit Details"
                        onClick={() => openEditModal(rule)}
                        className="rounded-lg p-1.5 text-venflo-text-soft transition-colors hover:bg-venflo-blue-tint hover:text-venflo-blue"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
                        </svg>
                      </button>
                      {isCustomRule ? (
                        <button
                          type="button"
                          aria-label="Remove"
                          title="Remove custom rule"
                          disabled={removingRuleId === rule.Frcode_ID}
                          onClick={() => handleRemoveCustomRule(rule)}
                          className="rounded-lg p-1.5 text-venflo-text-soft transition-colors hover:bg-venflo-red-tint hover:text-venflo-red disabled:opacity-50"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                            <path d="M10 11v6M14 11v6" />
                            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                          </svg>
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label="Archive"
                          disabled={isLastLoadFactor}
                          title={isLastLoadFactor ? 'At least one Occupant Load Factor rule must remain active.' : 'Archive this built-in rule (can be restored anytime)'}
                          onClick={() => openArchiveModal(rule)}
                          className="rounded-lg p-1.5 text-venflo-text-soft transition-colors hover:bg-venflo-red-tint hover:text-venflo-red disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-venflo-text-soft"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="21 8 21 21 3 21 3 8" />
                            <rect x="1" y="3" width="22" height="5" />
                            <line x1="10" y1="12" x2="14" y2="12" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            });
            })()}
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
            <button onClick={handleDiscard} disabled={changedRules.length === 0 && !hasInvalidDrafts}
              className={`px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold transition-colors ${
                changedRules.length > 0 || hasInvalidDrafts ? 'text-venflo-text hover:bg-[#F7F8FC]' : 'text-venflo-gray-300 cursor-not-allowed'
              }`}>
              Discard Changes
            </button>
            <button onClick={() => setShowCommitModal(true)} disabled={changedRules.length === 0 || hasInvalidDrafts}
              className={`px-5 py-2 rounded-lg text-[12px] font-bold transition-colors ${
                changedRules.length > 0 && !hasInvalidDrafts ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
              }`}>
              Commit Changes
            </button>
          </div>
          </div>
        </div>
      </div>

      {archivedRules.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-amber-200 bg-white">
          <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50/70 px-5 py-3.5">
            <div>
              <h2 className="text-[14px] font-bold text-venflo-gray-900">
                Archived Built-in Rules ({archivedRules.length})
              </h2>
              <p className="text-[11.5px] text-venflo-text-soft">
                Disabled rules are disclosed on planner compliance checks and can be restored anytime.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowArchived((prev) => !prev)}
              className="rounded-lg border border-venflo-border bg-white px-3 py-1.5 text-[11.5px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
            >
              {showArchived ? 'Hide' : 'Show'}
            </button>
          </div>
          {showArchived && (
            <div className="divide-y divide-venflo-border px-5">
              {archivedRules.map((rule) => (
                <div key={rule.Frcode_ID} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-[13px] font-semibold text-venflo-gray-700">{rule.Frcode_Title}</p>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Archived
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-venflo-text-soft">
                      {rule.Frcode_Section} · Stored threshold: {rule.Frcode_Value ?? rule.Frcode_CurrentValue} {formatUnit(rule)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={restoringRuleId === rule.Frcode_ID}
                    onClick={() => handleRestoreRule(rule)}
                    className="rounded-lg border border-venflo-blue/30 bg-venflo-navy-tint px-3.5 py-1.5 text-[12px] font-bold text-venflo-blue hover:bg-venflo-blue hover:text-white transition-colors disabled:opacity-50"
                  >
                    {restoringRuleId === rule.Frcode_ID ? 'Restoring…' : 'Restore'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="text-center text-[11.5px] text-venflo-text-soft">
        {latestUpdatedAt
          ? <>Last updated <strong className="text-venflo-gray-900">{formatDateTime(latestUpdatedAt, dtPrefs)}</strong> — </>
          : null}
        {fireCodeRules.length} active rule{fireCodeRules.length === 1 ? '' : 's'} currently enforced.
      </p>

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

      {/* Add Custom Rule modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => { if (!addingRule) setShowAddModal(false); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-rule-modal-title"
            onSubmit={handleCreateRule}
            className="w-full max-w-[520px] max-h-[90vh] overflow-auto rounded-xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-venflo-border p-5">
              <div>
                <h3 id="add-rule-modal-title" className="text-[15px] font-bold text-venflo-gray-900">
                  Add Fire Code Rule
                </h3>
                <p className="mt-0.5 text-[11.5px] text-venflo-text-soft">
                  Backed by the deterministic 2D compliance engine — evaluated on every layout check.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close add rule modal"
                disabled={addingRule}
                onClick={() => setShowAddModal(false)}
                className="text-venflo-text-soft hover:text-venflo-gray-900"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 p-5 text-[13px]">
              <div>
                <label htmlFor="add-rule-title" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  Rule Title *
                </label>
                <input
                  id="add-rule-title"
                  type="text"
                  value={addForm.title}
                  onChange={(e) => setAddForm({ ...addForm, title: e.target.value })}
                  placeholder="e.g. Minimum Stage-to-Exit Clearance"
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="add-rule-section" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                    RA 9514 Section *
                  </label>
                  <input
                    id="add-rule-section"
                    type="text"
                    value={addForm.section}
                    onChange={(e) => setAddForm({ ...addForm, section: e.target.value })}
                    placeholder="e.g. §10.2.8.2.E"
                    className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                  />
                </div>
                <div>
                  <label htmlFor="add-rule-category" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                    Category
                  </label>
                  <select
                    id="add-rule-category"
                    value={addForm.category}
                    onChange={(e) => setAddForm({ ...addForm, category: e.target.value })}
                    className="w-full rounded-lg border border-venflo-border px-3 py-2 text-[13px] outline-none focus:border-venflo-blue"
                  >
                    <option value="Egress">Egress</option>
                    <option value="Occupancy">Occupancy</option>
                    <option value="Building Design">Building Design</option>
                    <option value="Fire Systems">Fire Systems</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="add-rule-metric" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  Measured Metric
                </label>
                <select
                  id="add-rule-metric"
                  value={addForm.metric}
                  onChange={(e) => handleMetricSelect(e.target.value)}
                  className="w-full rounded-lg border border-venflo-border px-3 py-2 text-[13px] outline-none focus:border-venflo-blue"
                >
                  {(ruleMetrics.length > 0
                    ? ruleMetrics
                    : [{ metric: 'Min_Wall_Clearance', label: 'Minimum Asset-to-Wall Clearance', unit: 'meters', operator: '>=', description: 'Minimum clear distance from placed assets to perimeter walls.' }]
                  ).map((m) => (
                    <option key={m.metric} value={m.metric}>
                      {m.label} ({m.operator === 'info' ? 'Checklist' : `${m.operator} ${m.unit}`})
                    </option>
                  ))}
                </select>
                {(() => {
                  const selected = ruleMetrics.find((m) => m.metric === addForm.metric);
                  return selected ? (
                    <p className="mt-1 text-[11.5px] text-venflo-text-soft">{selected.description}</p>
                  ) : null;
                })()}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {addForm.metric !== 'Advisory_Checklist' && (
                  <div>
                    <label htmlFor="add-rule-value" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                      Threshold Value ({ruleMetrics.find((m) => m.metric === addForm.metric)?.unit || 'units'})
                    </label>
                    <input
                      id="add-rule-value"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={addForm.value}
                      onChange={(e) => setAddForm({ ...addForm, value: e.target.value })}
                      className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="add-rule-level" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                    Enforcement Level
                  </label>
                  <select
                    id="add-rule-level"
                    value={addForm.compliance_level}
                    onChange={(e) => setAddForm({ ...addForm, compliance_level: e.target.value })}
                    className="w-full rounded-lg border border-venflo-border px-3 py-2 text-[13px] outline-none focus:border-venflo-blue"
                  >
                    <option value="mandatory">Mandatory (Critical)</option>
                    <option value="advisory">Advisory (Warning)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="add-rule-desc" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  Description (Optional)
                </label>
                <textarea
                  id="add-rule-desc"
                  rows={2}
                  value={addForm.description}
                  onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
                  placeholder="Optional guidance shown to planners..."
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                />
              </div>

              {addError && (
                <p role="alert" className="text-[12px] font-semibold text-venflo-red">
                  {addError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2.5 border-t border-venflo-border p-5">
              <button
                type="button"
                disabled={addingRule}
                onClick={() => setShowAddModal(false)}
                className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addingRule}
                className="rounded-lg bg-venflo-blue px-4 py-2 text-[12px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50"
              >
                {addingRule ? 'Adding…' : 'Create Rule'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Rule Details modal */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => !savingEdit && setEditTarget(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Edit Rule Details"
            onSubmit={handleSaveMetadata}
            className="w-full max-w-[480px] rounded-xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-venflo-border p-5">
              <div>
                <h3 className="text-[15px] font-bold text-venflo-gray-900">Edit Rule Details</h3>
                <p className="mt-0.5 text-[11.5px] text-venflo-text-soft">
                  Metric: <span className="font-mono font-semibold text-venflo-gray-700">{editTarget.Frcode_Metric}</span> (locked to preserve engine checks)
                </p>
              </div>
              <button
                type="button"
                aria-label="Close edit details"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
                className="text-venflo-text-soft hover:text-venflo-gray-900"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3.5 p-5">
              <div>
                <label htmlFor="edit-rule-title" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  Rule Title *
                </label>
                <input
                  id="edit-rule-title"
                  type="text"
                  value={editForm.title}
                  onChange={(e) => { setEditForm({ ...editForm, title: e.target.value }); setEditError(''); }}
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                />
              </div>
              <div>
                <label htmlFor="edit-rule-section" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  RA 9514 Section *
                </label>
                <input
                  id="edit-rule-section"
                  type="text"
                  value={editForm.section}
                  onChange={(e) => { setEditForm({ ...editForm, section: e.target.value }); setEditError(''); }}
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                />
              </div>
              <div>
                <label htmlFor="edit-rule-desc" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  Description (Optional)
                </label>
                <textarea
                  id="edit-rule-desc"
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  placeholder="Optional guidance shown to planners..."
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                />
              </div>
              {editError && (
                <p role="alert" className="text-[12px] font-semibold text-venflo-red">
                  {editError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2.5 border-t border-venflo-border p-5">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-venflo-blue px-4 py-2 text-[12px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50"
              >
                {savingEdit ? 'Saving…' : 'Save Details'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Archive Built-in Rule modal */}
      {archiveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(14,23,64,0.55)' }}
          onClick={() => !archiving && setArchiveTarget(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Archive Fire Code Rule"
            onSubmit={handleConfirmArchive}
            className="w-full max-w-[480px] rounded-xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-venflo-border p-5">
              <div>
                <h3 className="text-[15px] font-bold text-venflo-gray-900">Archive Fire Code Rule</h3>
                <p className="mt-0.5 text-[11.5px] text-venflo-text-soft">
                  {archiveTarget.Frcode_Title} · {archiveTarget.Frcode_Section}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close archive dialog"
                disabled={archiving}
                onClick={() => setArchiveTarget(null)}
                className="text-venflo-text-soft hover:text-venflo-gray-900"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3.5 p-5">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-[12px] leading-relaxed text-amber-900">
                Archiving disables this built-in RA 9514 check across live compliance evaluations. Planners will be notified and see a disclosure banner noting it is disabled; you can restore it anytime without losing version history.
                {archiveTarget.Frcode_Metric === 'Occupant_Load_Factor' && (
                  <p className="mt-1.5 font-semibold">
                    Impact: This occupancy classification will be hidden from Violation Check until restored.
                  </p>
                )}
                {archiveTarget.Frcode_Metric === 'Aisle_Width_Min' && (
                  <p className="mt-1.5 font-semibold">
                    Impact: Evacuation route bottleneck width measurements will also be omitted while archived.
                  </p>
                )}
                {archiveTarget.Frcode_Metric === 'Travel_Dist_Max' && (
                  <p className="mt-1.5 font-semibold">
                    Impact: Evacuation travel-distance checks will not run while archived.
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="archive-rule-reason" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                  Reason for archiving *
                </label>
                <textarea
                  id="archive-rule-reason"
                  rows={2}
                  value={archiveReason}
                  onChange={(e) => { setArchiveReason(e.target.value); setArchiveError(''); }}
                  placeholder="e.g., Superseded by updated BFP RIRR guidance..."
                  className="w-full rounded-lg border border-venflo-border px-3.5 py-2 text-[13px] outline-none focus:border-venflo-blue"
                />
              </div>
              {archiveError && (
                <p role="alert" className="text-[12px] font-semibold text-venflo-red">
                  {archiveError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2.5 border-t border-venflo-border p-5">
              <button
                type="button"
                disabled={archiving}
                onClick={() => setArchiveTarget(null)}
                className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={archiving}
                className="rounded-lg bg-venflo-red px-4 py-2 text-[12px] font-bold text-white hover:bg-venflo-red/90 disabled:opacity-50"
              >
                {archiving ? 'Archiving…' : 'Archive Rule'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Version History modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowHistoryModal(false)}>
          <div role="dialog" aria-modal="true" className="bg-white rounded-xl w-full max-w-[640px] max-h-[80vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <div>
                <h3 className="text-[15px] font-bold text-venflo-gray-900">Version History</h3>
                <p className="text-[11.5px] text-venflo-text-soft mt-0.5">Archived rule thresholds recorded prior to each committed edit.</p>
              </div>
              <button type="button" aria-label="Close version history" onClick={() => setShowHistoryModal(false)} className="text-venflo-text-soft hover:text-venflo-gray-900">✕</button>
            </div>
            {historyLoading ? (
              <p className="py-10 text-center text-[13px] text-venflo-text-soft">Loading version history…</p>
            ) : historyError ? (
              <p role="alert" className="p-5 text-[12.5px] text-venflo-red">{historyError}</p>
            ) : historyRows.length === 0 ? (
              <p className="py-10 text-center text-[13px] text-venflo-text-soft">No rule edits have been committed yet.</p>
            ) : (
              <>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-[#FBFBFD] border-b border-venflo-border">
                      <th className="px-4 py-2.5">Rule</th>
                      <th className="px-4 py-2.5">Archived</th>
                      <th className="px-4 py-2.5">Previous Value</th>
                      <th className="px-4 py-2.5">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageSlice(historyRows, historyPage).map((row) => (
                      <tr key={row.FrcV_ID} className="border-b border-venflo-border last:border-b-0">
                        <td className="px-4 py-3 text-[12.5px] font-semibold text-venflo-gray-900">{row.Frcode_Title}</td>
                        <td className="px-4 py-3">
                          <span className="text-[12px] font-bold px-2 py-0.5 rounded-full bg-venflo-navy-tint text-venflo-blue">v{row.FrcV_Version}</span>
                        </td>
                        <td className="px-4 py-3 text-[12.5px] font-semibold tabular-nums text-venflo-gray-900">
                          {row.FrcV_Value} {formatUnit(row)}
                        </td>
                        <td className="px-4 py-3 text-[12px] text-venflo-text-soft whitespace-nowrap">
                          {row.FrcV_UpdatedAt ? formatDateTime(row.FrcV_UpdatedAt, dtPrefs) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <TablePagination page={historyPage} total={historyRows.length} onPageChange={setHistoryPage} />
              </>
            )}
            <div className="p-5 border-t border-venflo-border flex justify-end">
              <button type="button" onClick={() => setShowHistoryModal(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
