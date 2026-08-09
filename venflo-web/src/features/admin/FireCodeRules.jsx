import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { stageRuleChange, commitRuleChange, rollbackRule, discardRuleChange } from '../../store/complianceSlice';

export default function FireCodeRules() {
  const dispatch = useDispatch();
  const { fireCodeRules, ruleVersionHistory, pendingRuleChanges } = useSelector((state) => state.compliance);
  const [expandedRule, setExpandedRule] = useState(null);

  const handleEdit = (rule) => {
    const newVal = prompt(`Enter new value for ${rule.Frcode_Title} (current: ${rule.Frcode_CurrentValue}${rule.Frcode_Unit}):`, rule.Frcode_CurrentValue);
    if (newVal !== null && !isNaN(parseFloat(newVal))) {
      dispatch(stageRuleChange({ ruleId: rule.Frcode_ID, newValue: parseFloat(newVal) }));
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-venflo-gray-900">Fire Code Rules Management</h1>
      <p className="text-sm text-venflo-gray-500">
        Configure the occupancy, clearance, and egress thresholds enforced across every live project.
        Changes re-validate all projects against the new ruleset.
      </p>

      {/* Pending changes */}
      {pendingRuleChanges && (
        <div className="bg-yellow-50 border border-yellow-300 rounded-xl p-5">
          <h2 className="font-semibold text-yellow-900 mb-2">⚠ Pending Rule Change — Review Diff</h2>
          {(() => {
            const rule = fireCodeRules.find((r) => r.Frcode_ID === pendingRuleChanges.ruleId);
            if (!rule) return null;
            return (
              <div className="space-y-2">
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-venflo-gray-700">{rule.Frcode_Title} ({rule.Frcode_Section}):</span>
                  <span className="line-through text-venflo-red">{pendingRuleChanges.oldValue}{rule.Frcode_Unit}</span>
                  <span>→</span>
                  <span className="text-venflo-green font-bold">{pendingRuleChanges.newValue}{rule.Frcode_Unit}</span>
                </div>
                <p className="text-xs text-yellow-700">This change will re-validate all active projects.</p>
                <div className="flex gap-3 mt-3">
                  <button onClick={() => dispatch(commitRuleChange())}
                    className="px-4 py-2 bg-venflo-green text-white rounded-lg text-sm font-semibold hover:bg-green-600">
                    Commit & Propagate
                  </button>
                  <button onClick={() => dispatch(discardRuleChange())}
                    className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
                    Discard
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Rules list */}
      <div className="space-y-3">
        {fireCodeRules.map((rule) => (
          <div key={rule.Frcode_ID} className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
            <div className="p-4 flex items-center justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold uppercase ${
                    rule.Frcode_ComplianceLevel === 'mandatory' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                  }`}>{rule.Frcode_ComplianceLevel}</span>
                  <span className="text-[10px] text-venflo-gray-500">{rule.Frcode_Category}</span>
                  <span className="text-[10px] text-venflo-gray-500">v{rule.Frcode_Version}</span>
                </div>
                <h3 className="text-sm font-semibold text-venflo-gray-900">{rule.Frcode_Section} — {rule.Frcode_Title}</h3>
                <p className="text-xs text-venflo-gray-500 mt-0.5">{rule.Frcode_Description}</p>
                <div className="mt-2 flex items-center gap-3 text-xs">
                  <span className="font-mono bg-venflo-gray-100 px-2 py-0.5 rounded">
                    {rule.Frcode_Metric} {rule.Frcode_Operator} {rule.Frcode_CurrentValue}{rule.Frcode_Unit}
                  </span>
                  <span className="text-venflo-gray-500">Last updated: {new Date(rule.Frcode_LastUpdated).toLocaleDateString()}</span>
                </div>
              </div>
              <div className="flex gap-2 ml-4">
                <button onClick={() => handleEdit(rule)}
                  className="px-3 py-1.5 bg-venflo-blue text-white rounded text-xs font-semibold hover:bg-venflo-blue-light">
                  Edit
                </button>
                <button onClick={() => setExpandedRule(expandedRule === rule.Frcode_ID ? null : rule.Frcode_ID)}
                  className="px-3 py-1.5 border border-venflo-gray-300 rounded text-xs hover:bg-venflo-gray-50">
                  History
                </button>
              </div>
            </div>

            {/* Version history */}
            {expandedRule === rule.Frcode_ID && (
              <div className="border-t border-venflo-gray-200 bg-venflo-gray-50 p-4">
                <h4 className="text-xs font-semibold text-venflo-gray-700 mb-2">Version History</h4>
                <div className="space-y-1">
                  {(ruleVersionHistory[rule.Frcode_ID] || []).slice().reverse().map((v, i, arr) => (
                    <div key={v.version} className="flex items-center justify-between text-xs">
                      <span>v{v.version}: {v.value}{rule.Frcode_Unit}</span>
                      <span className="text-venflo-gray-500">{new Date(v.updatedAt).toLocaleDateString()}</span>
                      {arr.length > 1 && i === 0 && (
                        <button onClick={() => dispatch(rollbackRule({ ruleId: rule.Frcode_ID }))}
                          className="text-venflo-red hover:underline text-[10px]">
                          Rollback
                        </button>
                      )}
                    </div>
                  ))}
                  {(ruleVersionHistory[rule.Frcode_ID] || []).length === 0 && (
                    <p className="text-xs text-venflo-gray-500">No version history available.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
