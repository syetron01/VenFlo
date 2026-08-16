import { Link, useParams } from 'react-router-dom';

/**
 * AI Venue Capture — NOT IMPLEMENTED.
 *
 * This screen previously simulated the 4-corner capture flow: clicking a tile
 * flipped a boolean and showed a ✅, and "Generate 2D Layout" navigated to a
 * confirmation page that announced "Layout generated from 4 photos. Room
 * outline detected successfully." No photo was ever taken, uploaded, or
 * processed — there is no file input, no camera access, no API call, and
 * neither Gemini nor OpenCV is wired up anywhere in the codebase.
 *
 * It is kept as an explicit placeholder rather than a convincing mock so the
 * flow cannot be mistaken for a working feature. The spec's mandatory
 * calibration step (tapping a known-length reference object to establish
 * real-world scale) is also still unimplemented and must land before any
 * captured geometry can be trusted.
 */
export default function UploadVenue() {
  const { id } = useParams();

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <Link to="/planner/projects" className="text-sm text-venflo-blue hover:underline">← Back to Projects</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">AI Venue Capture</h1>
        <p className="text-sm text-venflo-gray-500">
          Photograph the four corners of a room to derive a scaled 2D floor plan.
        </p>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
        <div className="flex items-start gap-3">
          <span className="text-xl leading-none mt-0.5">🚧</span>
          <div>
            <h2 className="text-sm font-bold text-amber-900">Not available yet</h2>
            <p className="text-[13px] text-amber-900/80 mt-1">
              The photo-to-floor-plan pipeline (Gemini segmentation + OpenCV
              geometry extraction) has not been built. Until it ships, create
              your venue by entering its dimensions directly in the Layout
              Editor.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h3 className="font-semibold text-sm text-venflo-gray-900 mb-3">Planned capture flow</h3>
        <ol className="text-xs text-venflo-gray-500 space-y-2 list-decimal list-inside">
          <li>Calibrate scale by tapping a visible object of known length.</li>
          <li>Stand at each corner, facing the opposite wall.</li>
          <li>Keep the floor and ceiling lines visible in frame.</li>
          <li>Shoot clockwise: front-left → front-right → back-right → back-left.</li>
          <li>Review the detected room outline before it becomes a project.</li>
        </ol>
      </div>

      <div className="flex gap-3 justify-end">
        <Link to="/planner/projects"
          className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
          Back
        </Link>
        <Link to={`/planner/projects/${id}/editor`}
          className="px-6 py-2 rounded-lg text-sm font-semibold bg-venflo-accent text-venflo-blue-dark hover:bg-venflo-accent-light">
          Set dimensions manually
        </Link>
      </div>
    </div>
  );
}
