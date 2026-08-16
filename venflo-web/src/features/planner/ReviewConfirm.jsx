import { Link, useParams, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';

export default function ReviewConfirm() {
  const { id } = useParams();
  const location = useLocation();
  const mode = location.state?.mode || 'photos'; // 'photos' | 'assist'

  const { projects, placements } = useSelector((state) => state.projects);
  const { venueTypes } = useSelector((state) => state.assets);

  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const placedAssets = placements[id] || [];
  const venueType = project?.Proj_VenueTypeID
    ? venueTypes.find((vt) => String(vt.VenuT_ID) === String(project.Proj_VenueTypeID))
    : null;

  const dims = venueType?.VenuT_Dimensions || { width: 20, height: 15 };
  const area = venueType?.VenuT_Area || dims.width * dims.height;

  const isAssist = mode === 'assist';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        {isAssist ? (
          <Link to="/planner" className="text-sm text-venflo-blue hover:underline">← Back to Dashboard</Link>
        ) : (
          <Link to={`/planner/projects/${id}/upload`} className="text-sm text-venflo-blue hover:underline">← Back to Capture</Link>
        )}
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Review &amp; Confirm</h1>
        <p className="text-sm text-venflo-gray-500">
          {isAssist
            ? 'Review the AI-proposed layout before opening the editor.'
            : 'Review the AI-generated layout before creating your project.'}
        </p>
      </div>

      {/* Status banner.
          The photo variant previously read "✅ Layout generated from 4 photos.
          Room outline detected successfully." unconditionally — no photo has
          ever been processed, so that claim was always false. The assist
          variant overstated the placement step too: auto-arrange applies a
          parametric template scaled to the room, not a constraint solver. */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-900">
        {isAssist
          ? 'Starting layout applied from a template scaled to your venue dimensions and occupancy. Review and adjust it, then run a compliance check.'
          : 'Venue dimensions were entered manually. AI photo capture is not available yet.'}
      </div>

      {/* Venue Summary */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="font-semibold text-venflo-gray-900 mb-3">Venue Summary</h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><span className="text-venflo-gray-500">Project:</span> <strong>{project?.Proj_Name || '—'}</strong></div>
          <div><span className="text-venflo-gray-500">Venue:</span> <strong>{project?.Proj_VenueName || '—'}</strong></div>
          <div><span className="text-venflo-gray-500">Estimated Dimensions:</span> <strong>{dims.width}m × {dims.height}m</strong></div>
          <div><span className="text-venflo-gray-500">Area:</span> <strong>{area} sqm</strong></div>
          <div><span className="text-venflo-gray-500">Shape:</span> <strong>{venueType?.VenuT_Shape === 'irregular' ? 'Irregular' : 'Rectangular'}</strong></div>
          <div><span className="text-venflo-gray-500">Occupancy:</span> <strong>{project?.Proj_Occupancy || '—'} guests</strong></div>
        </div>
      </div>

      {/* Placed Assets */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="font-semibold text-venflo-gray-900 mb-3">
          {isAssist ? `Placed Assets (AI Solver — ${placedAssets.length})` : 'Placed Assets (via AI Chat)'}
        </h2>
        {placedAssets.length > 0 ? (
          <div className="space-y-1.5">
            {placedAssets.map((p) => (
              <div key={p.AsstP_ID} className="flex items-center justify-between text-sm py-1.5 border-b border-venflo-gray-100 last:border-b-0">
                <span className="text-venflo-gray-700 font-medium">{p.AsstP_Label || `Asset ${p.AsstP_ID}`}</span>
                <span className="text-xs text-venflo-gray-500 font-mono">
                  ({p.AsstP_X}m, {p.AsstP_Y}m)
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-venflo-gray-500">No assets added yet. You can add them in the Layout Editor.</p>
        )}
      </div>

      {/* Info banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800">
        💡 Placement and compliance checks can be revisited later in the Layout Editor.
      </div>

      {/* Actions */}
      <div className="flex gap-3 justify-end">
        {isAssist ? (
          <Link to="/planner" className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
            Back to Dashboard
          </Link>
        ) : (
          <Link to={`/planner/projects/${id}/upload`} className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
            Back to Capture
          </Link>
        )}
        <Link to={`/planner/projects/${id}/editor`}
          className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
          Continue to Layout Editor
        </Link>
        <Link to={`/planner/projects/${id}/editor`}
          className="px-6 py-2 bg-venflo-green text-white rounded-lg text-sm font-semibold hover:bg-green-600">
          Confirm &amp; Open Editor
        </Link>
      </div>
    </div>
  );
}
