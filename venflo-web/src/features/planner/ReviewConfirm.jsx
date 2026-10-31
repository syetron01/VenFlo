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
  return location.state?.mode==='blueprint' || new URLSearchParams(location.search).get('source')==='blueprint'
    ? <BlueprintReview projectId={id}/> : <LayoutReviewConfirm/>;
}

function LayoutReviewConfirm() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const location = useLocation();
  const mode = location.state?.mode || 'photos'; // 'photos' | 'assist'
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
  const needsReview = failing.length + warnings.length;
  const guests = seating?.planned_guests ?? project?.Proj_Occupancy ?? 0;
  const seats = seating?.seats_placed ?? 0;
  const resolvedGeometry = resolveVenueGeometry(project, venueType);
  const dims = venue
    ? { width: venue.width, height: venue.height }
    : { width: resolvedGeometry.width, height: resolvedGeometry.height };
  const geometryLimitations = venue?.geometry_limitations?.length
    ? venue.geometry_limitations
    : resolvedGeometry.limitations;
  const area = Math.round(dims.width * dims.height * 10) / 10;

  return (
    <div className="space-y-4">
      {/* ---------- header ---------- */}
      <div className="flex items-end justify-between gap-4">
        <div>
          {isAssist ? (
            <Link to="/planner" className="text-sm text-venflo-blue hover:underline">← Back to Dashboard</Link>
          ) : (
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
            className="px-5 py-2.5 bg-venflo-green text-white rounded-lg text-sm font-bold hover:bg-green-600">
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
          {noRoom ? (
            /* No venue type was chosen, so no room exists and the solver has
               not run. Saying anything about a "generated layout" here would
               describe work that did not happen. */
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-[13px] text-blue-900">
              <span className="font-semibold">Start by describing your venue.</span>{' '}
              Tell the assistant how big the room is and where its doors are — for example
              “It&apos;s a 20 by 15 metre hall, entrance on the south wall”. Once the room exists
              it can arrange the layout and check it against RA 9514.
            </div>
          ) : isAssist ? (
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
                : 'Four corner photos, measured against a scale reference you confirmed.'}
            </div>
          )}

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
                  Describe your venue to get started
                </p>
                <p className="text-[12px] text-venflo-text-soft max-w-sm leading-relaxed">
                  The assistant needs the room&apos;s dimensions and doors before it can place
                  anything or run a fire-code check. Tell it in the panel on the right, or pick a
                  venue template in the Layout Editor.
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
                  maxHeight={440}
                />
              </div>
            )}
          </div>

          {/* ---------- live figures ---------- */}
          <div className="grid grid-cols-4 gap-3">
            {[
              noRoom
                ? { label: 'Room', value: '—', sub: 'not defined yet' }
                : { label: 'Room', value: `${dims.width} × ${dims.height} m`, sub: `${area} sqm` },
              {
                label: 'Seats placed',
                value: noRoom ? '—' : `${seats}`,
                sub: noRoom ? `${guests || 0} guests expected`
                  : guests ? `of ${guests} guests` : 'no headcount set',
              },
              { label: 'Assets', value: `${placedAssets.length}`, sub: 'on the plan' },
                {
                  label: 'RA 9514',
                  value: noRoom || score == null ? '—' : `${score}%`,
                  sub: noRoom ? 'needs a room first'
                    : score == null ? 'not checked'
                    : needsReview ? `${needsReview} check${needsReview === 1 ? '' : 's'} need review`
                    : 'all checks pass',
                  bad: !noRoom && failing.length > 0,
                },
            ].map((tile) => (
              <div key={tile.label} className="bg-white border border-venflo-border rounded-xl px-4 py-3">
                <p className="text-[10px] font-bold text-venflo-text-soft tracking-[0.06em] uppercase">{tile.label}</p>
                <p className={`text-[19px] font-bold mt-1 ${tile.bad ? 'text-venflo-red' : 'text-venflo-text'}`}>
                  {tile.value}
                </p>
                <p className="text-[10.5px] text-venflo-text-soft">{tile.sub}</p>
              </div>
            ))}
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

          {/* ---------- what is on the plan ---------- */}
          <div className="grid gap-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="bg-white rounded-xl border border-venflo-border p-4">
              <h2 className="text-[12.5px] font-bold text-venflo-text mb-2.5">Venue Summary</h2>
              <dl className="space-y-1.5 text-[12.5px]">
                {[
                  ['Project', project?.Proj_Name || '—'],
                  ['Venue', project?.Proj_VenueName || '—'],
                  /* Every row below this point is measured off geometry. With
                     no room there is nothing to measure, so the card asks for
                     one rather than printing dashes or zeroes that read as
                     findings. */
                  ...(noRoom ? [] : [
                    ['Shape', venueType?.VenuT_Shape === 'irregular' ? 'Irregular' : 'Rectangular'],
                    ['Occupancy Classification', summary?.occupancy_class_label || '—'],
                    ['Legal occupant load', summary?.max_occupant_load ? `${summary.max_occupant_load} people` : '—'],
                    ['Egress doors', `${((venue?.doors || resolvedGeometry.doors) || []).filter((d) => ['entrance', 'exit'].includes(d.type)).length}`],
                  ]),
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-venflo-text-soft">{k}</dt>
                    <dd className="font-semibold text-venflo-text text-right">{v}</dd>
                  </div>
                ))}
              </dl>
              {noRoom && (
                <p className="mt-2.5 pt-2.5 border-t border-venflo-gray-100 text-[12px] text-venflo-text-soft leading-relaxed">
                  Describe your venue to get started — its size, and where the doors are. The
                  assistant fills the rest of this in from the rule engine.
                </p>
              )}
            </div>

            <div className="bg-white rounded-xl border border-venflo-border p-4">
              <h2 className="text-[12.5px] font-bold text-venflo-text mb-2.5">
                Placed Assets ({placedAssets.length})
              </h2>
              {placedAssets.length > 0 ? (
                <div className="max-h-[196px] overflow-y-auto pr-1">
                  {placedAssets.map((p) => (
                    <div key={p.AsstP_ID}
                      className={`flex items-center justify-between text-[12px] py-1 border-b border-venflo-gray-100 last:border-b-0 ${
                        highlight.map(String).includes(String(p.AsstP_ID)) ? 'text-venflo-blue font-semibold' : ''
                      }`}>
                      <span>{p.AsstP_Label || `Asset ${p.AsstP_ID}`}</span>
                      <span className="text-[11px] text-venflo-text-soft font-mono">
                        {p.AsstP_X}m, {p.AsstP_Y}m
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12.5px] text-venflo-text-soft">
                  {noRoom
                    ? 'Nothing placed yet — the room has to exist first. Describe it to the assistant.'
                    : 'Nothing placed yet. Ask the assistant to arrange the room.'}
                </p>
              )}
            </div>
          </div>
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
            onTurn={handleTurn}
          />
        </div>
      </div>
    </div>
  );
}
