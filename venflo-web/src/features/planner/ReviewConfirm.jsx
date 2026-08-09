import { Link, useParams } from 'react-router-dom';

export default function ReviewConfirm() {
  const { id } = useParams();

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Link to={`/planner/projects/${id}/upload`} className="text-sm text-venflo-blue hover:underline">← Back to Capture</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Review & Confirm</h1>
        <p className="text-sm text-venflo-gray-500">Review the AI-generated layout before creating your project.</p>
      </div>

      {/* Status banner */}
      <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-sm text-green-800">
        ✅ Layout generated from 4 photos. Room outline detected successfully.
      </div>

      {/* Venue Summary */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="font-semibold text-venflo-gray-900 mb-3">Venue Summary</h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><span className="text-venflo-gray-500">Estimated Dimensions:</span> <strong>20m × 15m</strong></div>
          <div><span className="text-venflo-gray-500">Area:</span> <strong>300 sqm</strong></div>
          <div><span className="text-venflo-gray-500">Shape:</span> <strong>Rectangular</strong></div>
          <div><span className="text-venflo-gray-500">Confidence:</span> <strong>92%</strong></div>
        </div>
      </div>

      {/* Placed Assets */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="font-semibold text-venflo-gray-900 mb-3">Placed Assets (via AI Chat)</h2>
        <p className="text-sm text-venflo-gray-500">No assets added yet. You can add them in the Layout Editor.</p>
      </div>

      {/* Info banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800">
        💡 Placement and compliance checks can be revisited later in the Layout Editor.
      </div>

      {/* Actions */}
      <div className="flex gap-3 justify-end">
        <Link to={`/planner/projects/${id}/upload`} className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
          Back to Capture
        </Link>
        <Link to={`/planner/projects/${id}/editor`}
          className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
          Continue to Layout Editor
        </Link>
        <Link to={`/planner/projects/${id}/editor`}
          className="px-6 py-2 bg-venflo-green text-white rounded-lg text-sm font-semibold hover:bg-green-600">
          Confirm & Create Project
        </Link>
      </div>
    </div>
  );
}
