import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { resolveViolation } from '../../store/complianceSlice';

export default function ConstraintAnalysis() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { projects } = useSelector((state) => state.projects);
  const { violations, fireCodeRules } = useSelector((state) => state.compliance);
  const { currentUser } = useSelector((state) => state.auth);

  const project = projects.find((p) => p.Proj_ID === id);
  const projectViolations = violations[id] || [];
  const isFree = currentUser?.User_Tier === 'free';

  const [nlpQuery, setNlpQuery] = useState('');
  const [nlpResponse, setNlpResponse] = useState('');
  const [showBfpExportLocked, setShowBfpExportLocked] = useState(false);

  const activeViolations = projectViolations.filter((v) => !v.CmpV_Resolved);
  const resolvedViolations = projectViolations.filter((v) => v.CmpV_Resolved);
  const complianceScore = project?.Proj_ComplianceScore || 0;

  const handleNlpQuery = () => {
    if (!nlpQuery.trim()) return;
    // Mock canned responses
    const responses = {
      'aisle': 'Per RA 9514 § 10.2.3, minimum aisle width is 1.2 meters. Your current aisle between Tables 3-4 measures 1.05m. Widen by at least 0.15m.',
      'exit': 'Per RA 9514 § 10.2.4, exit clearance zone must be at least 1.5m from any exit door. The registration desk is currently within that zone.',
      'extinguisher': 'Per RA 9514 § 10.3.1, fire extinguishers must be placed within 23m travel distance. The rear-right corner is 26m from the nearest extinguisher.',
    };
    let response = 'No specific match found. Try queries about: aisle width, exit clearance, extinguisher placement, or occupant load.';
    const lower = nlpQuery.toLowerCase();
    if (lower.includes('aisle')) response = responses.aisle;
    else if (lower.includes('exit')) response = responses.exit;
    else if (lower.includes('extinguisher') || lower.includes('fire ext')) response = responses.extinguisher;
    setNlpResponse(response);
  };

  if (!project) {
    return <div className="text-center py-12"><p className="text-venflo-gray-500">Project not found.</p></div>;
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to={`/planner/projects/${id}/editor`} className="text-sm text-venflo-blue hover:underline">← Back to Editor</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Constraint Analysis — {project.Proj_Name}</h1>
      </div>

      {/* Score banner */}
      <div className={`rounded-xl p-5 flex items-center justify-between ${
        complianceScore >= 80 ? 'bg-green-50 border border-green-200' :
        complianceScore >= 60 ? 'bg-yellow-50 border border-yellow-200' : 'bg-red-50 border border-red-200'
      }`}>
        <div>
          <h2 className="text-lg font-bold text-venflo-gray-900">Safety Compliance Score</h2>
          <p className="text-sm text-venflo-gray-500">{activeViolations.length} active violation{activeViolations.length !== 1 ? 's' : ''}</p>
        </div>
        <span className={`text-4xl font-bold ${
          complianceScore >= 80 ? 'text-venflo-green' : complianceScore >= 60 ? 'text-venflo-accent' : 'text-venflo-red'
        }`}>{complianceScore}%</span>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Canvas with markers (simplified) */}
        <div className="col-span-2 bg-white rounded-xl border border-venflo-gray-200 p-4">
          <h3 className="text-sm font-semibold text-venflo-gray-900 mb-3">Floor Plan — Violation Markers</h3>
          <div className="bg-venflo-gray-50 rounded-lg h-64 relative border border-venflo-gray-200">
            {/* Venue outline */}
            <div className="absolute inset-4 border-2 border-venflo-blue rounded" />
            {/* Violation markers */}
            {projectViolations.map((v) => (
              <div
                key={v.CmpV_ID}
                className={`absolute w-4 h-4 rounded-full border-2 border-white shadow-lg cursor-pointer transition-transform hover:scale-125 ${
                  v.CmpV_Resolved ? 'bg-venflo-green' : v.CmpV_Severity === 'critical' ? 'bg-venflo-red animate-pulse' : 'bg-venflo-accent'
                }`}
                style={{
                  left: `${(v.CmpV_X / 20) * 100}%`,
                  top: `${(v.CmpV_Y / 15) * 100}%`,
                }}
                title={v.CmpV_Message}
              />
            ))}
            {/* Exits */}
            <div className="absolute left-1 top-1/3 w-2 h-6 bg-venflo-green rounded-r" title="Exit A" />
            <div className="absolute right-1 top-1/3 w-2 h-6 bg-venflo-green rounded-l" title="Exit B" />
            {/* Legend */}
            <div className="absolute bottom-2 left-2 flex gap-3 text-[10px]">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-venflo-red rounded-full" /> Critical</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-venflo-accent rounded-full" /> Warning</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-venflo-green rounded-full" /> Resolved</span>
            </div>
          </div>
        </div>

        {/* Summary findings */}
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-venflo-gray-900">Summary Findings</h3>
          <div className="text-xs space-y-2">
            <div className="flex justify-between"><span>Total Exits</span><strong>2</strong></div>
            <div className="flex justify-between"><span>Occupant Load</span><strong>250</strong></div>
            <div className="flex justify-between"><span>Obstructions</span><strong>{activeViolations.length}</strong></div>
            <div className="flex justify-between"><span>Resolved</span><strong>{resolvedViolations.length}</strong></div>
          </div>
          <hr className="border-venflo-gray-200" />
          <h4 className="text-xs font-semibold text-venflo-gray-700">Active Rules Enforced</h4>
          <div className="text-[10px] text-venflo-gray-500 space-y-1">
            {fireCodeRules.slice(0, 5).map((r) => (
              <div key={r.Frcode_ID} className="flex justify-between">
                <span>{r.Frcode_Section}</span>
                <span>{r.Frcode_CurrentValue}{r.Frcode_Unit}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Violation list + NLP query */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-4">
          <h3 className="text-sm font-semibold text-venflo-gray-900 mb-3">Violations</h3>
          {projectViolations.length === 0 ? (
            <p className="text-sm text-venflo-gray-500">No violations detected. Layout is compliant!</p>
          ) : (
            <div className="space-y-2">
              {projectViolations.map((v) => {
                const rule = fireCodeRules.find((r) => r.Frcode_ID === v.CmpV_FrcodeID);
                return (
                  <div key={v.CmpV_ID} className={`p-3 rounded-lg text-xs ${
                    v.CmpV_Resolved ? 'bg-green-50 border border-green-200' :
                    v.CmpV_Severity === 'critical' ? 'bg-red-50 border border-red-200' : 'bg-yellow-50 border border-yellow-200'
                  }`}>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="font-semibold">{v.CmpV_Severity === 'critical' ? '🔴' : '🟡'} {rule?.Frcode_Title || 'Violation'}</p>
                        <p className="text-venflo-gray-500 mt-0.5">{v.CmpV_Message}</p>
                        <p className="text-[10px] text-venflo-gray-500 mt-1">{rule?.Frcode_Section}</p>
                      </div>
                      {!v.CmpV_Resolved && (
                        <button onClick={() => dispatch(resolveViolation({ projectId: id, violationId: v.CmpV_ID }))}
                          className="text-[10px] px-2 py-1 bg-venflo-green text-white rounded hover:bg-green-600 ml-2 whitespace-nowrap">
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* NLP Query */}
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-4">
          <h3 className="text-sm font-semibold text-venflo-gray-900 mb-3">Ask About Compliance (NLP)</h3>
          <div className="flex gap-2 mb-3">
            <input
              type="text"
              value={nlpQuery}
              onChange={(e) => setNlpQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleNlpQuery()}
              placeholder="e.g., &quot;Why is my aisle flagged?&quot;"
              className="flex-1 px-3 py-2 border border-venflo-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-venflo-blue"
            />
            <button onClick={handleNlpQuery}
              className="px-3 py-2 bg-venflo-blue text-white rounded-lg text-xs font-semibold hover:bg-venflo-blue-light">
              Ask
            </button>
          </div>
          {nlpResponse && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-900">
              {nlpResponse}
            </div>
          )}
          <div className="mt-3 text-[10px] text-venflo-gray-500">
            <p className="font-semibold mb-1">Try asking:</p>
            <p>• &quot;Why is my aisle too narrow?&quot;</p>
            <p>• &quot;What clearance do exits need?&quot;</p>
            <p>• &quot;Where should fire extinguishers go?&quot;</p>
          </div>
        </div>
      </div>

      {/* Action bar */}
      <div className="flex gap-3 justify-end">
        <button onClick={() => setShowBfpExportLocked(true)}
          className={`px-4 py-2 rounded-lg text-sm font-semibold ${
            isFree ? 'bg-venflo-gray-300 text-venflo-gray-500 cursor-not-allowed' : 'bg-venflo-green text-white hover:bg-green-600'
          }`}>
          {isFree ? '🔒 Export BFP Audit (PDF)' : 'Export BFP Audit (PDF)'}
        </button>
      </div>

      {showBfpExportLocked && isFree && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-sm text-center shadow-2xl">
            <div className="text-4xl mb-3">🔒</div>
            <h3 className="text-lg font-bold text-venflo-gray-900 mb-2">Premium Feature</h3>
            <p className="text-sm text-venflo-gray-500 mb-4">
              BFP Audit Export (PDF) is a Premium feature. Upgrade to generate official compliance reports for BFP submission.
            </p>
            <div className="flex gap-3 justify-center">
              <button onClick={() => setShowBfpExportLocked(false)}
                className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm">Close</button>
              <Link to="/planner/settings/account"
                className="px-4 py-2 bg-venflo-accent text-venflo-blue-dark rounded-lg text-sm font-semibold">Upgrade</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
