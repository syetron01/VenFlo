import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { stageRuleChange, commitRuleChange, rollbackRule, discardRuleChange } from '../../store/complianceSlice';
import { commitRuleAsync, rollbackRuleAsync } from '../../store/adminSlice';

/* Safety metric categories (prototype layout) */
const SAFETY_METRICS = [
  { icon: '🏛', name: 'Occupancy Classification Rules', sub: 'Load factors per venue and event type', key: 'Occupancy' },
  { icon: '🚪', name: 'Egress & Clearance Rules', sub: 'Exit widths, travel distance, aisle clearances', key: 'Egress' },
  { icon: '🏗', name: 'Structural & Load Rules', sub: 'Stage, platform, and temporary-structure limits', key: 'Structures' },
  { icon: '🎪', name: 'Assembly-Specific Overrides', sub: 'Custom thresholds for outdoor and mixed-use venues', key: 'Assembly' },
];

export default function FireCodeRules() {
  const dispatch = useDispatch();
  const { fireCodeRules, ruleVersionHistory } = useSelector((state) => state.compliance);

  /* Staged local changes: { [ruleId]: newValue } */
  const [stagedChanges, setStagedChanges] = useState({});
  const [showCommitModal, setShowCommitModal] = useState(false);
  const [showRollbackModal, setShowRollbackModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const changedRules = Object.entries(stagedChanges)
    .map(([id, newValue]) => ({ rule: fireCodeRules.find((r) => r.Frcode_ID === id), newValue }))
    .filter((x) => x.rule);

  const handleValueChange = (ruleId, rawValue) => {
    const val = parseFloat(rawValue);
    const rule = fireCodeRules.find((r) => r.Frcode_ID === ruleId);
    if (isNaN(val) || !rule) return;
    if (val === rule.Frcode_CurrentValue) {
      // Revert to unchanged
      const next = { ...stagedChanges };
      delete next[ruleId];
      setStagedChanges(next);
    } else {
      setStagedChanges({ ...stagedChanges, [ruleId]: val });
    }
  };

  const handleDiscard = () => {
    setStagedChanges({});
    dispatch(discardRuleChange());
  };

  const handleConfirmCommit = async () => {
    for (const { rule, newValue } of changedRules) {
      dispatch(stageRuleChange({ ruleId: rule.Frcode_ID, newValue }));
      dispatch(commitRuleChange());
      try {
        await dispatch(commitRuleAsync({ ruleId: rule.Frcode_ID, newValue })).unwrap();
      } catch {
        /* API offline — local commit already applied */
      }
    }
    setStagedChanges({});
    setShowCommitModal(false);
  };

  const handleConfirmRollback = async () => {
    dispatch(rollbackRule({ ruleId: fireCodeRules[0]?.Frcode_ID }));
    try {
      await dispatch(rollbackRuleAsync(fireCodeRules[0]?.Frcode_ID)).unwrap();
    } catch {
      /* API offline */
    }
    setShowRollbackModal(false);
  };

  const formatUnit = (rule) => {
    const map = { meters: 'm', 'sqm/person': 'p/m²', 'sq.m': 'm²' };
    return map[rule.Frcode_Unit] || rule.Frcode_Unit || '';
  };

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div>
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Fire Code Rules Management</h1>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-navy-tint text-venflo-blue">RA 9514 Ruleset v4.2</span>
        </div>
        <p className="text-[13px] text-venflo-text-soft mt-0.5">Configure occupancy, clearance, and egress thresholds enforced across every live project.</p>
        <div className="flex items-center gap-3 mt-3">
          <button onClick={() => setShowHistoryModal(true)}
            className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
            View History
          </button>
          <button onClick={() => setShowRollbackModal(true)}
            className="px-4 py-2 border border-[#F3C9C9] rounded-lg text-[12px] font-semibold text-venflo-red hover:bg-venflo-red-tint transition-colors">
            Rollback to Previous Version
          </button>
        </div>
        <p className="text-[11.5px] text-venflo-text-soft mt-2.5">
          Last committed by <strong className="text-venflo-gray-900">System Administrator</strong> on Jul 2, 2026, 3:20 PM — {fireCodeRules.length} active rules currently enforced.
        </p>
      </div>

      {/* Two-panel grid */}
      <div className="grid grid-cols-2 gap-4">
        {/* Left: Edit Parameters */}
        <div className="bg-white rounded-xl border border-venflo-border p-5">
          <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Edit Parameters</h2>
          <p className="text-[11.5px] text-venflo-text-soft mb-4">Changes stage in Review before commit.</p>
          <div className="space-y-4">
            {fireCodeRules.map((rule) => {
              const isChanged = stagedChanges[rule.Frcode_ID] !== undefined;
              return (
                <div key={rule.Frcode_ID} className="flex items-center justify-between gap-3 pb-4 border-b border-venflo-border last:border-b-0 last:pb-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-[13.5px] font-semibold text-venflo-gray-900">{rule.Frcode_Title}</p>
                    <p className="text-[11px] text-venflo-text-soft mt-0.5">{rule.Frcode_Section}</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <input
                      type="number"
                      step="0.01"
                      defaultValue={rule.Frcode_CurrentValue}
                      onChange={(e) => handleValueChange(rule.Frcode_ID, e.target.value)}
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

        {/* Right: Review & Commit */}
        <div className="bg-white rounded-xl border border-venflo-border p-5 flex flex-col">
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-[15px] font-bold text-venflo-gray-900">Review &amp; Commit Changes</h2>
            <span className="text-[11px] font-bold text-venflo-text-soft">{changedRules.length} changes</span>
          </div>
          <p className="text-[11.5px] text-venflo-text-soft mb-4">Old vs new values appear here before you commit.</p>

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
                Committing will propagate these changes to all active and future projects, and trigger automatic re-validation of live floor plans.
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
              Commit and Propagate
            </button>
          </div>
        </div>
      </div>

      {/* Safety Metrics panel */}
      <div className="bg-white rounded-xl border border-venflo-border p-5">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Safety Metrics</h2>
        <p className="text-[11.5px] text-venflo-text-soft mb-4">Rule categories currently enforced across all venues.</p>
        <div className="space-y-3">
          {SAFETY_METRICS.map((m) => {
            const count = fireCodeRules.filter((r) => {
              if (m.key === 'Egress') return r.Frcode_Category === 'Egress';
              if (m.key === 'Occupancy') return r.Frcode_Category === 'Occupancy' || r.Frcode_Category === 'Building Design';
              return true;
            }).length;
            return (
              <div key={m.name} className="flex items-center gap-3">
                <span className="text-lg w-7 text-center">{m.icon}</span>
                <div className="flex-1">
                  <p className="text-[13.5px] font-semibold text-venflo-gray-900">{m.name}</p>
                  <p className="text-[11px] text-venflo-text-soft">{m.sub}</p>
                </div>
                <span className="text-[20px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{count}</span>
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-green-tint text-venflo-green">Enforced</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Commit modal */}
      {showCommitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowCommitModal(false)}>
          <div className="bg-white rounded-xl w-[500px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-gray-900">Commit and Propagate</h3>
              <button onClick={() => setShowCommitModal(false)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-venflo-navy-tint rounded-lg p-4 text-center">
                <p className="text-[32px] font-bold text-venflo-blue" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>24</p>
                <p className="text-[12px] text-venflo-blue/70 font-semibold">live projects will be re-validated against the new parameters</p>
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
                Projects currently passing may return new violations once re-validated. This action is versioned — you can roll back afterward if needed.
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowCommitModal(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={handleConfirmCommit} className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light">Confirm Commit &amp; Propagate</button>
            </div>
          </div>
        </div>
      )}

      {/* Rollback modal */}
      {showRollbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setShowRollbackModal(false)}>
          <div className="bg-white rounded-xl w-[480px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Rollback to Previous Version</h3>
              <button onClick={() => setShowRollbackModal(false)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5">
              <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-4 text-[12.5px] text-venflo-red leading-relaxed">
                You&apos;re about to revert from <strong>v4.2</strong> to <strong>v4.1</strong>. All parameters will be restored to their prior values and 24 live projects will be re-validated immediately. This takes effect instantly and cannot be undone.
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setShowRollbackModal(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={handleConfirmRollback} className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700">Confirm Rollback</button>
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
                {fireCodeRules.slice(0, 4).map((rule, i) => (
                  <tr key={rule.Frcode_ID} className="border-b border-venflo-border last:border-b-0">
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2">
                        <span className="text-[12.5px] font-bold text-venflo-gray-900">v{rule.Frcode_Version}.{i}</span>
                        {i === 0 && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-venflo-green-tint text-venflo-green">current</span>}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[12.5px] text-venflo-text-soft">{rule.Frcode_LastUpdated ? new Date(rule.Frcode_LastUpdated).toLocaleDateString() : '—'}</td>
                    <td className="px-4 py-3 text-[12.5px] text-venflo-text-soft">System Administrator</td>
                    <td className="px-4 py-3 text-[12.5px] text-venflo-gray-900">{rule.Frcode_Description?.slice(0, 60)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="p-5 border-t border-venflo-border flex justify-end">
              <button onClick={() => setShowHistoryModal(false)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
