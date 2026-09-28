/**
 * The Layout Assistant, floating over whichever workflow screen the planner
 * is on. The Layout Editor is the exception: its Asset tab hosts the embedded
 * AssetPlacementChat, so this panel stands down there and the editor has
 * exactly one assistant.
 *
 * Mounted once in the planner shell rather than inside a screen, for two
 * reasons. It follows the planner across Constraint Analysis, Simulation and
 * Flow Analytics — and because it is never unmounted on the way, the
 * conversation goes with them. Docked inside a screen it would either eat the
 * canvas or die at the first navigation.
 *
 * What it does NOT do is change what the assistant is allowed to say. The
 * command grammar and the rule engine are identical on every screen; the screen
 * only decides which starter prompts are offered.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { assistantApi } from '../../api/endpoints';
import LayoutAssistant from '../planner/LayoutAssistant';
import {
  closePanel, minimizePanel, openPanel, resetForProject,
  setFocus, setPickMode, setPos, commitPos,
} from '../../store/assistantSlice';
import { defaultPosition, useDraggable } from './useDraggable';

const WIDTH = 360;
const MIN_HEIGHT = 420;
const MAX_HEIGHT = 560;

/* The screens the assistant is offered on, keyed by the last path segment.
   `layout` maps for completeness, but the `active` gate below excludes it: the
   Layout Editor hosts the Asset tab's AssetPlacementChat, so the floating
   panel must not add a second assistant there. Deliberately not
   PlannerLayout's `isWorkflowPage`, which is a substring match over a list
   that also includes `share` (Response Brief — out of scope) and `review`
   (which has its own docked panel and must not get a second one). */
const SCREENS = {
  editor: 'layout',
  compliance: 'compliance',
  simulation: 'simulation',
  'flow-analytics': 'flow',
};

function IconSpark({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
        stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function IconMinimize() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
}

function IconClose() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
}

function IconTarget() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.6" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /></svg>;
}

export default function FloatingAssistant() {
  const dispatch = useDispatch();
  const location = useLocation();
  const { id } = useParams();          // resolves in the layout route — the
                                       // workflow tiles already rely on this
  const { currentUser } = useSelector((s) => s.auth);
  const { open, minimized, pos, focus, pickMode, unread } = useSelector((s) => s.assistant);

  const [ctx, setCtx] = useState(null);
  const [ctxError, setCtxError] = useState(null);
  const [loadedFor, setLoadedFor] = useState(null);   // project id the context belongs to

  const segment = location.pathname.split('/').filter(Boolean).pop();
  const screen = SCREENS[segment] || null;
  const isFree = currentUser?.User_Tier === 'free';

  /* The project the mounted conversation belongs to.
     Deliberately sticky. `id` is undefined on the dashboard, the project list
     and settings, so binding straight to it would treat a detour to any of
     them as a project switch and throw the conversation away on the way back.
     Adjusting state during render is React's own answer to this: it bails out
     and re-renders immediately, without a wasted commit. */
  const [boundId, setBoundId] = useState(id ?? null);
  if (id && id !== boundId) setBoundId(id);
  // The Layout Editor is served by the Asset-tab placement chat instead; the
  // floating panel stands down there so the editor has exactly one assistant.
  // Flow Analytics is replaced wholesale by PremiumGate for a free account.
  // A locked launcher floating over an upgrade screen is two prompts for one
  // thing, so the panel stands down there specifically.
  const active = Boolean(id && screen && screen !== 'layout' && !(isFree && screen === 'flow'));

  const height = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, window.innerHeight - 140));
  const size = useMemo(() => ({ width: WIDTH, height }), [height]);

  /* Place it bottom-right the first time, once the viewport is known. */
  useEffect(() => {
    if (active && !pos) dispatch(setPos(defaultPosition(WIDTH, height)));
  }, [active, pos, height, dispatch]);

  /* Changing project abandons the conversation about the old one. The chat
     itself is discarded by remounting LayoutAssistant on `boundId` (see `key`
     below); this clears the shared state that pointed into it. Keyed on
     `boundId`, not `id`, so it fires on a real project switch and not on a
     visit to a screen that has no project at all. */
  useEffect(() => {
    dispatch(resetForProject());
    setCtx(null);
    setCtxError(null);
    setLoadedFor(null);
  }, [boundId, dispatch]);

  /* Starter prompts and parsing mode, fetched the first time the panel is
     opened for a project rather than on every navigation: the endpoint runs a
     full compliance evaluation server-side. A free account never calls it —
     every assistant route answers a free user with a 402, and the thunks
     reduce that to a bare message, so the only honest gate is not to ask. */
  useEffect(() => {
    if (!active || isFree || !open || minimized || !boundId || loadedFor === boundId) return undefined;
    let cancelled = false;
    assistantApi.context(boundId, screen)
      .then((data) => {
        if (cancelled) return;
        setCtx(data);
        setCtxError(null);
        setLoadedFor(boundId);
      })
      .catch((err) => !cancelled && setCtxError(err.message));
    return () => { cancelled = true; };
  }, [active, isFree, open, minimized, loadedFor, boundId, screen]);

  /* Escape disarms the picker without picking, from any screen. */
  useEffect(() => {
    if (!pickMode) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') dispatch(setPickMode(false)); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickMode, dispatch]);

  const handleMove = useCallback((next) => dispatch(setPos(next)), [dispatch]);
  const handleEnd = useCallback(() => dispatch(commitPos()), [dispatch]);
  const drag = useDraggable({ pos, size, onMove: handleMove, onEnd: handleEnd });

  const handleTurn = useCallback((res) => {
    if (res.suggestions) setCtx((c) => ({ ...(c || {}), suggestions: res.suggestions }));
    if (typeof res.room_defined === 'boolean') {
      setCtx((c) => ({ ...(c || {}), room_defined: res.room_defined, venue: res.venue }));
    }
    // The screens reconcile themselves off `turnSeq` in the store; nothing
    // screen-specific belongs here.
  }, []);

  const at = pos || { x: 24, y: 24 };
  const roomDefined = ctx ? !!ctx.room_defined : true;
  const venue = ctx?.venue;

  /* The card is hidden with CSS, never unmounted — not when it is minimised,
     and not when the planner steps onto a screen the assistant does not serve.
     The conversation lives in the panel's own state and nothing persists it, so
     an unmount anywhere on that path would throw away the chat this whole
     feature exists to keep. `boundId` above is the other half of that promise. */
  const collapsed = !active || !open || minimized;

  return (
    <>
      {/* The launcher only exists on the screens the assistant serves; the card
          below stays mounted everywhere so the conversation survives the trip. */}
      {active && collapsed && (
        <button
          onClick={() => dispatch(openPanel())}
          title={isFree ? 'Premium feature — upgrade in Account Settings' : 'Layout Assistant'}
          className="fixed z-40 h-[52px] w-[52px] rounded-full bg-venflo-blue text-white shadow-[0_8px_24px_rgba(10,15,40,0.28)] flex items-center justify-center hover:bg-venflo-blue-light transition-colors"
          style={{ left: at.x + WIDTH - 52, top: at.y + height - 52 }}>
          <IconSpark size={20} />
          {isFree && <span className="absolute -top-0.5 -right-0.5 text-[11px]">🔒</span>}
          {unread && !isFree && (
            <span className="absolute top-0.5 right-0.5 h-2.5 w-2.5 rounded-full bg-venflo-accent border-2 border-venflo-blue" />
          )}
        </button>
      )}

      <div
        className={`fixed z-40 flex flex-col rounded-xl bg-white border border-venflo-border shadow-[0_12px_40px_rgba(10,15,40,0.22)] overflow-hidden ${
          collapsed ? 'hidden' : ''
        } ${pickMode ? 'pointer-events-none opacity-50' : ''}`}
        style={{ left: at.x, top: at.y, width: WIDTH, height }}>

        {/* ---------- drag handle ---------- */}
        <div {...drag}
          className="flex items-center gap-2 px-3 py-2.5 border-b border-venflo-border bg-[#F7F8FC] cursor-move flex-shrink-0">
          <span className="text-venflo-blue"><IconSpark /></span>
          <span className="text-[12.5px] font-bold text-venflo-text flex-1">Layout Assistant</span>
          {/* Stop the pointer here or every click on these starts a drag. */}
          <button onPointerDown={(e) => e.stopPropagation()}
            onClick={() => dispatch(minimizePanel())}
            title="Minimise" aria-label="Minimise"
            className="h-6 w-6 rounded flex items-center justify-center text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue">
            <IconMinimize />
          </button>
          <button onPointerDown={(e) => e.stopPropagation()}
            onClick={() => dispatch(closePanel())}
            title="Close" aria-label="Close"
            className="h-6 w-6 rounded flex items-center justify-center text-venflo-text-soft hover:bg-venflo-red-tint hover:text-venflo-red">
            <IconClose />
          </button>
        </div>

        {/* ---------- side-cars ---------- */}
        {ctxError && (
          <div className="flex-shrink-0 m-2 rounded-lg border border-red-200 bg-venflo-red-tint px-2.5 py-1.5 text-[11px] text-venflo-red">
            Could not load the assistant&apos;s starter prompts: {ctxError}
          </div>
        )}

        {!isFree && !roomDefined && (
          <div className="flex-shrink-0 m-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900">
            No room is defined for this project yet
            {venue?.width ? ` — the plan shows a ${venue.width} × ${venue.height} m placeholder` : ''}.
            Describe your venue below and it will be replaced.
          </div>
        )}

        {/* Picking a point is a Layout Editor gesture — there is no plan to
            click on the other three screens. */}
        {!isFree && screen === 'layout' && (
          <button
            onClick={() => dispatch(setPickMode(!pickMode))}
            className={`flex-shrink-0 mx-2 mt-2 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border flex items-center justify-center gap-1.5 ${
              pickMode ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'}`}>
            <IconTarget />
            {pickMode ? 'Click the plan — Esc to cancel'
              : focus ? `Target: ${focus[0]} m, ${focus[1]} m — pick again`
                : 'Pick a point on the plan'}
          </button>
        )}

        {/* ---------- the conversation ----------
            Keyed on the project: moving between this project's screens keeps
            the chat, switching project starts a new one. */}
        <div className="flex-1 min-h-0 p-2">
          <LayoutAssistant
            key={boundId}
            projectId={boundId}
            screen={screen}
            focus={focus}
            onClearFocus={() => dispatch(setFocus(null))}
            suggestions={ctx?.suggestions || []}
            aiParsing={!!ctx?.ai_parsing}
            roomDefined={roomDefined}
            locked={isFree}
            minHeight={0}
            onTurn={handleTurn}
          />
        </div>
      </div>

      {/* While the picker is armed the card is inert so clicks reach the plan
          underneath it. This says why, and stays clickable. */}
      {pickMode && !collapsed && (
        <div className="fixed z-40 left-1/2 -translate-x-1/2 bottom-24 rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-[11.5px] font-semibold text-amber-900 shadow">
          Click a spot on the plan to set the assistant&apos;s target — Esc to cancel
        </div>
      )}
    </>
  );
}
