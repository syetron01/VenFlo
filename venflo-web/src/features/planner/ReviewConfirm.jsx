/**
 * Review & Confirm — the last step of project creation, and the first place
 * the planner can push back on what the solver proposed.
 *
 * The AI-Assisted flow (Dashboard → questionnaire → heuristic constraint
 * solver) used to land here on a read-only summary: a list of coordinates and
 * two buttons. The validation board's finding was that planners want AI output
 * they can refine rather than accept, so the screen is now a working pair —
 * the plan on the left, the Layout Assistant on the right. "Add four tables
 * here", "move the buffet off the exit wall", "why is this failing?".
 *
 * Everything on this screen reports the rule engine's own verdict on the
 * layout as stored. The seat count, the score and the plan all come from
 * GET /assistant/projects/:id/context and are refreshed by every chat turn, so
 * none of it can describe a layout the planner no longer has.
 */

import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { assistantApi } from '../../api/endpoints';
import { fetchPlacementsAsync, fetchProjects } from '../../store/projectSlice';
import LayoutPreview from '../canvas/LayoutPreview';
import LayoutAssistant from './LayoutAssistant';
import ReviewNotices from './ReviewNotices';
import { resolveVenueGeometry } from '../../utils/venueGeometry';
import BlueprintReview from './BlueprintReview';

export default function ReviewConfirm() {
  const {id}=useParams();
  const location=useLocation();
  const { assets } = useSelector((state) => state.assets);
  return location.state?.mode==='blueprint' || new URLSearchParams(location.search).get('source')==='blueprint'
    ? <BlueprintReview projectId={id} assets={assets}/> : <LayoutReviewConfirm/>;
}

function LayoutReviewConfirm() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const location = useLocation();
  const mode = location.state?.mode || 'photos'; // 'photos' | 'assist'
  const initialPrompt = location.state?.initialPrompt || '';
  const isAssist = mode === 'assist';

  const { projects, placements, solverResult } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);

  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const placedAssets = placements[id] || [];
  const venueType = project?.Proj_VenueTypeID
    ? venueTypes.find((vt) => String(vt.VenuT_ID) === String(project.Proj_VenueTypeID))
    : null;

  // Only trust the solver verdict if it belongs to the project on screen.
  const solved = solverResult && String(solverResult.projectId) === String(id)
    ? solverResult : null;

  const [venue, setVenue] = useState(null);
  const [seating, setSeating] = useState(null);
  const [summary, setSummary] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  /* Null until the context call answers. An AI-Assisted project created without
     a venue type has no room at all until the planner describes one to the
     assistant, and there is nothing truthful to show about it until then. */
  const [roomDefined, setRoomDefined] = useState(null);
  const [generatingInitial, setGeneratingInitial] = useState(Boolean(initialPrompt));
  const [aiParsing, setAiParsing] = useState(false);
  const [contextError, setContextError] = useState(null);
  const [focus, setFocus] = useState(null);       // [x, y] in metres
  const [highlight, setHighlight] = useState([]); // AsstP_IDs the last turn touched

  /* The plan, the seat count and the score all come from the compliance
     engine's own view of this project — the same loader the checker uses. */
  useEffect(() => {
    let cancelled = false;
    dispatch(fetchPlacementsAsync(Number(id)));
    assistantApi.context(id)
      .then((ctx) => {
        if (cancelled) return;
        setVenue(ctx.venue);
        setSeating(ctx.seating);
        setSummary(ctx.summary);
        setSuggestions(ctx.suggestions || []);
        setRoomDefined(!!ctx.room_defined);
        setAiParsing(!!ctx.ai_parsing);
      })
      .catch((err) => !cancelled && setContextError(err.message));
    return () => { cancelled = true; };
  }, [dispatch, id]);

  /* Every chat turn hands back the layout as stored plus a fresh verdict. */
  const handleTurn = useCallback((res) => {
    setGeneratingInitial(false);
    // A `set_room` turn is what turns "no room" into a room — and undoing one
    // turns it back — so the screen enters and leaves its empty state on the
    // same response that changed the geometry.
    if (typeof res.room_defined === 'boolean') {
      setRoomDefined(res.room_defined);
      if (res.suggestions) setSuggestions(res.suggestions);
      if (!res.room_defined) { setVenue(null); setSeating(null); setSummary(null); }
      // A turn that writes the room writes Proj_CustomDimensions, and the store
      // is only hydrated once per layout mount — without this the Layout Editor
      // opens on the stale default instead of the room just described. Same
      // refresh UploadVenue does after a capture writes the same column.
      if (res.changed) dispatch(fetchProjects());
    }
    if (res.venue) setVenue(res.venue);
    if (res.seating) setSeating(res.seating);
    if (res.summary) setSummary(res.summary);
    // The undo list names exactly the rows the turn created or moved, so the
    // preview can mark them without guessing from the reply text.
    setHighlight((res.undo || [])
      .filter((u) => u.kind === 'remove_placement' || u.kind === 'move_placement')
      .map((u) => u.placement_id));
  }, [dispatch]);

  /* Explicitly false, not merely falsy: null still means "the context call has
     not answered yet", and the screen must not claim an empty room before it
     knows. */
  const noRoom = roomDefined === false;

  const score = summary?.score ?? solved?.summary?.score ?? null;
  const failing = (summary?.checks || []).filter((c) => c.status === 'fail');
  // Warnings are real findings too — the extinguisher check reports the RIRR
  // limits it cannot evaluate as a warning, so "all checks pass" is only true
  // when nothing at all is non-passing.
  const warnings = (summary?.checks || []).filter((c) => c.status === 'warn');
  const guests = seating?.planned_guests ?? project?.Proj_Occupancy ?? 0;
  const seats = seating?.seats_placed ?? 0;
  const resolvedGeometry = resolveVenueGeometry(project, venueType);
  const geometryLimitations = venue?.geometry_limitations?.length
    ? venue.geometry_limitations
    : resolvedGeometry.limitations;

  return (
    <div className="space-y-4">
      {/* ---------- header ---------- */}
      <div className="flex items-end justify-between gap-4">
        <div>
          {!isAssist && (
            <Link to={`/planner/projects/${id}/upload`} className="text-sm text-venflo-blue hover:underline">← Back to Capture</Link>
          )}
          <h1 className="text-xl font-bold text-venflo-gray-900 mt-1">Review &amp; Refine</h1>
          <p className="text-sm text-venflo-gray-500">
            {isAssist
              ? 'Refine the proposed layout with the assistant, then open the editor.'
              : 'Check the layout and refine it with the assistant before opening the editor.'}
          </p>
        </div>
        <div className="flex gap-2.5">
          <Link to={`/planner/projects/${id}/editor`}
            className="px-5 py-2.5 bg-venflo-blue text-white rounded-lg text-sm font-bold hover:bg-venflo-blue-light transition-colors">
            Continue to Layout Editor
          </Link>
        </div>
      </div>

      {contextError && (
        <div className="bg-venflo-red-tint border border-red-200 rounded-lg p-3 text-[12.5px] text-venflo-red">
          Could not load this project&apos;s floor plan: {contextError}
        </div>
      )}

      {/* ---------- workspace: plan + assistant ---------- */}
      <div className="grid gap-4 items-start" style={{ gridTemplateColumns: 'minmax(0,1fr) 372px' }}>
        <div className="space-y-4">
          {/* Status banner. The photo variant used to read "Layout generated
              from 4 photos" unconditionally; the assist variant claimed a
              solver verdict it had not been given. Both now state only what
              the engine actually reported. */}
          {/* No banner before the room exists — the Floor Plan empty state
              already tells the planner what to do next. */}
          {!noRoom && (isAssist ? (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-[13px] text-blue-900">
              <span className="font-semibold">Layout generated by the heuristic constraint solver.</span>{' '}
              Assets were placed only at positions satisfying the RA 9514 aisle, exit-clearance
              and extinguisher-coverage rules, then re-checked by the rule engine
              {score != null && <> — it scores <strong>{score}%</strong></>}.
            </div>
          ) : (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-[13px] text-blue-900">
              <span className="font-semibold">{mode==='blueprint' || project?.Proj_CustomDimensions?.capture_provenance?.kind==='blueprint'
                ? 'Floor plan created from your reviewed blueprint.' : 'Room dimensions came from AI venue capture.'}</span>{' '}
              {mode==='blueprint' || project?.Proj_CustomDimensions?.capture_provenance?.kind==='blueprint'
                ? 'Structure and scale were confirmed in capture. Add event assets here or continue to the Layout Editor.'
                : 'Four wall photos, measured against a scale reference you confirmed.'}
            </div>
          ))}

          {/* A room can be legally rated for more people than it can seat at
              banquet rounds with compliant aisles. Measured live from the
              layout as stored, so it stays true as the assistant changes it. */}
          {!noRoom && guests > 0 && seats < guests && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-[13px] text-amber-900">
              <span className="font-semibold">This layout seats {seats} of your {guests} guests.</span>{' '}
              The occupant-load limit is an area-based calculation under RA 9514; seated capacity is determined by tables and chairs. Ask the
              assistant to “seat the remaining {guests - seats} guests”, switch to rectangular
              tables, or use a larger venue.
            </div>
          )}

          {/* ---------- the plan ---------- */}
          <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-venflo-border">
              <h2 className="text-[12.5px] font-bold text-venflo-text">
                {noRoom ? 'Floor Plan' : 'Proposed Floor Plan'}
              </h2>
              <span className="text-[11px] text-venflo-text-soft">
                {noRoom ? 'No room defined yet'
                  : focus ? 'Click again to move the target, or outside the room to clear it'
                    : 'Click a spot to tell the assistant where “here” is'}
              </span>
            </div>
            {noRoom ? (
              /* Drawing the engine's 20 × 15 m placeholder here would look like
                 a room the planner had been given. An empty frame that says so
                 is the honest version. */
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <p className="text-[13.5px] font-semibold text-venflo-text">
                  {generatingInitial ? 'Generating your proposed floor plan…' : 'Describe your venue to get started'}
                </p>
                <p className="text-[12px] text-venflo-text-soft max-w-sm leading-relaxed">
                  {generatingInitial
                    ? 'Applying your event details and checking RA 9514 clearances. The layout will appear here shortly.'
                    : 'The assistant needs the room\u2019s dimensions and doors before it can place anything or run a fire-code check. Tell it in the panel on the right, or pick a venue template in the Layout Editor.'}
                </p>
              </div>
            ) : (
              <div className="p-2">
                <LayoutPreview
                  venue={venue}
                  placements={placedAssets}
                  assets={assets}
                  focus={focus}
                  onPickPoint={setFocus}
                  highlight={highlight}
                  maxHeight={640}
                />
              </div>
            )}
          </div>

          {/* What Auto-Arrange could not do safely, the placement limits it
              could not verify, and any check that needs review. */}
          {/* Where the room came from and what about it is unverified. */}
          {geometryLimitations.length > 0 && (
            <div className="bg-venflo-accent-light border border-venflo-accent rounded-lg p-3.5 text-[12px] leading-relaxed text-venflo-accent">
              {geometryLimitations.join(' ')}
            </div>
          )}

          <ReviewNotices notes={solved?.notes} failing={failing} warnings={warnings} />
        </div>

        {/* ---------- the assistant ---------- */}
        <div className="sticky top-0" style={{ height: 'calc(100vh - 140px)' }}>
          <LayoutAssistant
            projectId={id}
            focus={focus}
            onClearFocus={() => setFocus(null)}
            suggestions={suggestions}
            aiParsing={aiParsing}
            roomDefined={!noRoom}
            initialPrompt={initialPrompt}
            onInitialComplete={() => setGeneratingInitial(false)}
            onTurn={handleTurn}
          />
        </div>
      </div>
    </div>
  );
}
