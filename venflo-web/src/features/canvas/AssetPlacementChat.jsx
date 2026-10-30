/**
 * The Layout Assistant, embedded in the Layout Editor's Asset tab (Place with AI mode).
 *
 * Shows only when Place with AI is selected, occupying full inspector height.
 * The nested expand/maximize controls and duplicate headers have been removed
 * in favor of a clean, dedicated view that leaves the canvas visible.
 */

import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { assistantApi } from '../../api/endpoints';
import { clearFocus } from '../../store/assistantSlice';
import LayoutAssistant from '../planner/LayoutAssistant';

export default function AssetPlacementChat({
  projectId,
  locked = false,
  onBeforeChange,
  currentLayoutRevision = 0,
  onAiApplied = null,
  onUndoTurn = null,
  onPreview = null,
  onTurn = null,
}) {
  const dispatch = useDispatch();
  const focus = useSelector((s) => s.assistant.focus);

  const [ctx, setCtx] = useState(null);
  const [ctxError, setCtxError] = useState(null);
  const [loadedFor, setLoadedFor] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (locked || !projectId || loadedFor === projectId) return undefined;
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
      .catch((err) => {
        if (!cancelled) setCtxError(err?.message || 'Could not load assistant context.');
      });
    return () => { cancelled = true; };
  }, [locked, projectId, loadedFor, retryCount]);

  const handleRetryContext = useCallback(() => {
    setCtxError(null);
    setLoadedFor(null);
    setRetryCount((c) => c + 1);
  }, []);

  const handleTurn = (res) => {
    if (res.suggestions) setCtx((c) => ({ ...(c || {}), suggestions: res.suggestions }));
    if (typeof res.room_defined === 'boolean') {
      setCtx((c) => ({ ...(c || {}), room_defined: res.room_defined, venue: res.venue }));
    }
    if (res.session) {
      setCtx((c) => ({ ...(c || {}), session: res.session }));
    }
    if (res.layout_fingerprint) {
      setCtx((c) => ({ ...(c || {}), layout_fingerprint: res.layout_fingerprint }));
    }
    if (onTurn) onTurn(res);
  };

  const roomDefined = ctx ? !!ctx.room_defined : true;

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full h-full overflow-hidden">
      {ctxError && !locked && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-venflo-red-tint px-2.5 py-1.5 text-[11px] text-venflo-red shrink-0">
          <span>Could not load the assistant&apos;s starter prompts: {ctxError}</span>
          <button
            type="button"
            onClick={handleRetryContext}
            className="shrink-0 rounded border border-red-300 bg-white px-2 py-0.5 text-[10.5px] font-bold text-venflo-red hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 h-full">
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
          initialSession={ctx?.session || null}
          layoutFingerprint={ctx?.layout_fingerprint || null}
          locked={locked}
          minHeight={0}
          currentLayoutRevision={currentLayoutRevision}
          onPreview={onPreview}
          onAiApplied={onAiApplied}
          onUndoTurn={onUndoTurn}
          onTurn={handleTurn}
          onBeforeChange={onBeforeChange}
        />
      </div>
    </div>
  );
}
