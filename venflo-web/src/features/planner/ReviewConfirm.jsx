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
import { fetchPlacementsAsync } from '../../store/projectSlice';
import LayoutPreview from '../canvas/LayoutPreview';
import LayoutAssistant from './LayoutAssistant';

export default function ReviewConfirm() {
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
        setAiParsing(!!ctx.ai_parsing);
      })
      .catch((err) => !cancelled && setContextError(err.message));
    return () => { cancelled = true; };
  }, [dispatch, id]);

  /* Every chat turn hands back the layout as stored plus a fresh verdict. */
  const handleTurn = useCallback((res) => {
    if (res.venue) setVenue(res.venue);
    if (res.seating) setSeating(res.seating);
    if (res.summary) setSummary(res.summary);
    // The undo list names exactly the rows the turn created or moved, so the
    // preview can mark them without guessing from the reply text.
    setHighlight((res.undo || [])
      .filter((u) => u.kind === 'remove_placement' || u.kind === 'move_placement')
      .map((u) => u.placement_id));
  }, []);

  const score = summary?.score ?? solved?.summary?.score ?? null;
  const failing = (summary?.checks || []).filter((c) => c.status === 'fail');
  const guests = seating?.planned_guests ?? project?.Proj_Occupancy ?? 0;
  const seats = seating?.seats_placed ?? 0;
  const dims = venue
    ? { width: venue.width, height: venue.height }
    : venueType?.VenuT_Dimensions || { width: 20, height: 15 };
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
            className="px-4 py-2.5 border border-venflo-border rounded-lg text-sm font-semibold text-venflo-text hover:bg-[#F7F8FC]">
            Continue to Layout Editor
          </Link>
          <Link to={`/planner/projects/${id}/editor`}
            className="px-5 py-2.5 bg-venflo-green text-white rounded-lg text-sm font-bold hover:bg-green-600">
            Confirm &amp; Open Editor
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
          {isAssist ? (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-[13px] text-blue-900">
              <span className="font-semibold">Layout generated by the heuristic constraint solver.</span>{' '}
              Assets were placed only at positions satisfying the RA 9514 aisle, exit-clearance
              and extinguisher-coverage rules, then re-checked by the rule engine
              {score != null && <> — it scores <strong>{score}%</strong></>}.
            </div>
          ) : (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-[13px] text-blue-900">
              Venue dimensions were entered manually. AI photo capture is not available yet.
            </div>
          )}

          {/* A room can be legally rated for more people than it can seat at
              banquet rounds with compliant aisles. Measured live from the
              layout as stored, so it stays true as the assistant changes it. */}
          {guests > 0 && seats < guests && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-[13px] text-amber-900">
              <span className="font-semibold">This layout seats {seats} of your {guests} guests.</span>{' '}
              The occupant-load limit counts standing capacity; seated capacity is lower. Ask the
              assistant to “seat the remaining {guests - seats} guests”, switch to rectangular
              tables, or use a larger venue.
            </div>
          )}

          {/* ---------- the plan ---------- */}
          <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-venflo-border">
              <h2 className="text-[12.5px] font-bold text-venflo-text">Proposed Floor Plan</h2>
              <span className="text-[11px] text-venflo-text-soft">
                {focus ? 'Click again to move the target, or outside the room to clear it'
                       : 'Click a spot to tell the assistant where “here” is'}
              </span>
            </div>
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
          </div>

          {/* ---------- live figures ---------- */}
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: 'Room', value: `${dims.width} × ${dims.height} m`, sub: `${area} sqm` },
              { label: 'Seats placed', value: `${seats}`, sub: guests ? `of ${guests} guests` : 'no headcount set' },
              { label: 'Assets', value: `${placedAssets.length}`, sub: 'on the plan' },
              {
                label: 'RA 9514',
                value: score == null ? '—' : `${score}%`,
                sub: score == null ? 'not checked'
                  : failing.length ? `${failing.length} check${failing.length === 1 ? '' : 's'} failing`
                  : 'all checks pass',
                bad: failing.length > 0,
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

          {/* ---------- what is on the plan ---------- */}
          <div className="grid gap-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="bg-white rounded-xl border border-venflo-border p-4">
              <h2 className="text-[12.5px] font-bold text-venflo-text mb-2.5">Venue Summary</h2>
              <dl className="space-y-1.5 text-[12.5px]">
                {[
                  ['Project', project?.Proj_Name || '—'],
                  ['Venue', project?.Proj_VenueName || '—'],
                  ['Shape', venueType?.VenuT_Shape === 'irregular' ? 'Irregular' : 'Rectangular'],
                  ['Occupancy class', summary?.occupancy_class_label || '—'],
                  ['Legal occupant load', summary?.max_occupant_load ? `${summary.max_occupant_load} people` : '—'],
                  ['Egress doors', venue ? `${(venue.doors || []).filter((d) => ['entrance', 'exit'].includes(d.type)).length}` : '—'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-venflo-text-soft">{k}</dt>
                    <dd className="font-semibold text-venflo-text text-right">{v}</dd>
                  </div>
                ))}
              </dl>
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
                  Nothing placed yet. Ask the assistant to arrange the room.
                </p>
              )}
            </div>
          </div>

          {failing.length > 0 && (
            <div className="bg-venflo-red-tint border border-red-200 rounded-lg p-3.5 text-[12.5px] text-venflo-red">
              <span className="font-semibold">Failing RA 9514 checks:</span>{' '}
              {failing.map((c) => `${c.title} (${c.detail})`).join('; ')}. Ask the assistant why,
              or resolve them on the Constraint Analysis screen.
            </div>
          )}
        </div>

        {/* ---------- the assistant ---------- */}
        <div className="sticky top-0" style={{ height: 'calc(100vh - 140px)' }}>
          <LayoutAssistant
            projectId={id}
            focus={focus}
            onClearFocus={() => setFocus(null)}
            suggestions={suggestions}
            aiParsing={aiParsing}
            onTurn={handleTurn}
          />
        </div>
      </div>
    </div>
  );
}
