import { useSelector, useDispatch } from 'react-redux';
import { toggleChecklistStage } from '../../store/complianceSlice';

export default function ComplianceGuidelines() {
  const dispatch = useDispatch();
  const { complianceChecklist } = useSelector((state) => state.compliance);

  const completedCount = complianceChecklist.filter((s) => s.completed).length;
  const progress = Math.round((completedCount / complianceChecklist.length) * 100);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-bold text-venflo-gray-900">Compliance Guidelines</h1>
      <p className="text-sm text-venflo-gray-500">
        Step-by-step submission checklist from initial layout through final fire marshal sign-off.
      </p>

      {/* Progress */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-venflo-gray-900">Overall Progress</h2>
          <span className="text-2xl font-bold text-venflo-blue">{progress}%</span>
        </div>
        <div className="w-full bg-venflo-gray-200 rounded-full h-3">
          <div className="bg-venflo-green h-3 rounded-full transition-all" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-xs text-venflo-gray-500 mt-2">{completedCount} of {complianceChecklist.length} stages completed</p>
        <p className="text-xs text-venflo-gray-500">Target filing date: <strong>September 10, 2026</strong></p>
      </div>

      {/* Checklist */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        {complianceChecklist.map((stage, idx) => (
          <div key={idx} className={`p-4 flex items-start gap-4 border-b border-venflo-gray-100 last:border-b-0 ${
            stage.completed ? 'bg-green-50/50' : ''
          }`}>
            <input
              type="checkbox"
              checked={stage.completed}
              onChange={() => dispatch(toggleChecklistStage(idx))}
              className="mt-0.5 rounded"
            />
            <div className="flex-1">
              <h3 className={`text-sm font-semibold ${stage.completed ? 'text-venflo-green line-through' : 'text-venflo-gray-900'}`}>
                {idx + 1}. {stage.stage}
              </h3>
              <p className="text-xs text-venflo-gray-500 mt-0.5">{stage.description}</p>
            </div>
            <span className={`text-lg ${stage.completed ? '' : 'opacity-30'}`}>
              {stage.completed ? '✅' : '⬜'}
            </span>
          </div>
        ))}
      </div>

      {/* Actions */}
      <div className="flex gap-3 justify-end">
        <button className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
          Download Checklist (PDF)
        </button>
        <button className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          View RA 9514 Reference Guide
        </button>
      </div>
    </div>
  );
}
