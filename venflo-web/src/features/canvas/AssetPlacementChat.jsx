/**
 * The Layout Assistant, embedded in the Layout Editor's Asset tab.
 *
 * The Asset tab is where placement happens, so this is where the placement
 * chat belongs: a toggle that reveals a compact conversation below it, with a
 * maximise control that lets it take over the whole panel. A placement made
 * here lands on the canvas through the same solver and rule engine the rest of
 * the workflow uses (the editor reconciles through turnSeq).
 *
 * The transcript is local to this component and the editor unmounts on
 * navigation, so returning to the editor starts a fresh transcript. The
 * layout changes themselves are persisted server-side and remain.
 */

import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { assistantApi } from '../../api/endpoints';
import { clearFocus, setPickMode } from '../../store/assistantSlice';
import LayoutAssistant from '../planner/LayoutAssistant';

const COMPACT_HEIGHT = 'min(340px, 45vh)';

function IconSpark({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
        stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function IconChevron() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconExpand() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <path d="M4 10V4h6M20 14v6h-6M4 4l6 6M20 20l-6-6" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconCollapse() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <path d="M10 4v6H4M14 20v-6h6M10 10L4 4M14 14l6 6" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconTarget() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}

export default function AssetPlacementChat({
  projectId,
  locked = false,
  open,
  onToggle,
  maximized,
  onToggleMaximize,
}) {
  const dispatch = useDispatch();
  const focus = useSelector((s) => s.assistant.focus);
  const pickMode = useSelector((s) => s.assistant.pickMode);

  const [ctx, setCtx] = useState(null);
  const [ctxError, setCtxError] = useState(null);
  const [loadedFor, setLoadedFor] = useState(null);

  /* Starter prompts and parsing mode, fetched the first time the panel is
     opened for a project. A free account never calls it — every assistant
     route answers 402 — the locked card is the only honest gate.

     The project reset lives in this effect rather than a separate one: a
     separate [projectId] effect fired in the same commit and the fetch below
     still saw the old `loadedFor`, so switching project with the panel open
     sent two requests — the first immediately cancelled. Stale context is
     dropped here before the new project's request goes out. */
  useEffect(() => {
    if (!open || locked || !projectId || loadedFor === projectId) return undefined;
    if (loadedFor !== null) {
      setCtx(null);
      setCtxError(null);
    }
    let cancelled = false;
    assistantApi.context(projectId, 'layout')
      .then((data) => {
        if (cancelled) return;
        setCtx(data);
        setCtxError(null);
        setLoadedFor(projectId);
      })
      .catch((err) => !cancelled && setCtxError(err.message));
    return () => { cancelled = true; };
  }, [open, locked, projectId, loadedFor]);

  /* Escape disarms the picker without picking. The pick button lives here, so
     the key handler does too — an armed crosshair with no way to cancel is a
     trap. */
  useEffect(() => {
    if (!pickMode) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') dispatch(setPickMode(false)); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickMode, dispatch]);

  const handleTurn = (res) => {
    if (res.suggestions) setCtx((c) => ({ ...(c || {}), suggestions: res.suggestions }));
    if (typeof res.room_defined === 'boolean') {
      setCtx((c) => ({ ...(c || {}), room_defined: res.room_defined, venue: res.venue }));
    }
  };

  const expanded = open && maximized;
  const roomDefined = ctx ? !!ctx.room_defined : true;

  return (
    <div className={`flex flex-col min-h-0 ${expanded ? 'flex-1' : 'shrink-0'}`}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="asset-placement-chat-region"
        className={`w-full flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
          open ? 'border-venflo-blue bg-venflo-navy-tint'
            : 'border-venflo-border bg-white hover:border-venflo-blue hover:bg-venflo-navy-tint'
        }`}
      >
        <span className="text-venflo-blue flex-shrink-0"><IconSpark /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[12.5px] font-bold text-venflo-text">AI Asset Placement</span>
          <span className="block text-[10.5px] text-venflo-text-soft leading-snug">
            Describe what to place — checked against RA 9514
          </span>
        </span>
        <span className={`text-venflo-text-soft flex-shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}>
          <IconChevron />
        </span>
      </button>

      {/* Height reveal: grid-template-rows 0fr -> 1fr animates to the
          content's natural height without measuring it. `inert` keeps the
          collapsed transcript out of the tab order and the accessibility
          tree — opacity and clipped grid rows alone do not. */}
      <div id="asset-placement-chat-region" inert={!open} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
        open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
      } ${expanded ? 'flex-1 min-h-0' : ''}`}>
        <div className="overflow-hidden min-h-0">
          <div className={`flex flex-col pt-2 min-h-0 ${expanded ? 'h-full' : ''}`}>
            {ctxError && !locked && (
              <div className="mb-2 rounded-lg border border-red-200 bg-venflo-red-tint px-2.5 py-1.5 text-[11px] text-venflo-red">
                Could not load the assistant&apos;s starter prompts: {ctxError}
              </div>
            )}

            {!locked && (
              <button
                onClick={() => dispatch(setPickMode(!pickMode))}
                className={`shrink-0 mb-2 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border flex items-center justify-center gap-1.5 ${
                  pickMode ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-white border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'}`}>
                <IconTarget />
                {pickMode ? 'Click the plan — Esc to cancel'
                  : focus ? `Target: ${focus[0]} m, ${focus[1]} m — pick again`
                    : 'Pick a point on the plan'}
              </button>
            )}

            <div className={expanded ? 'flex-1 min-h-0' : 'shrink-0'}
              style={expanded ? undefined : { height: COMPACT_HEIGHT }}>
              <LayoutAssistant
                key={projectId}
                compact
                projectId={projectId}
                screen="layout"
                focus={focus}
                onClearFocus={() => dispatch(clearFocus())}
                suggestions={ctx?.suggestions || []}
                aiParsing={!!ctx?.ai_parsing}
                roomDefined={roomDefined}
                locked={locked}
                minHeight={0}
                onTurn={handleTurn}
                headerActions={(
                  <button
                    onClick={onToggleMaximize}
                    title={expanded ? 'Restore to compact' : 'Expand to fill panel'}
                    aria-label={expanded ? 'Restore to compact' : 'Expand to fill panel'}
                    className="h-6 w-6 rounded flex items-center justify-center text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue">
                    {expanded ? <IconCollapse /> : <IconExpand />}
                  </button>
                )}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
