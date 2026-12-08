/**
 * LayoutAssistant — the conversational event-planning assistant over the
 * heuristic constraint solver and RA 9514 compliance rule engine.
 *
 * Provides AI-assisted layout generation and adjustments with:
 *  - Mode switch support (full height in inspector)
 *  - Up to 3 example prompts that populate composer on click
 *  - Persistent point picker beside composer with clear cancel
 *  - Preview step for layout-changing turns (additions, moves, removals)
 *  - Stale proposal detection and automatic preview regeneration
 *  - Expected compliance impact and failing checks
 *  - Safe, revision-aware Undo
 *  - Conversation persistence across navigation and browser refresh
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { assistantChatAsync, assistantUndoAsync } from '../../store/projectSlice';
import { setPickMode } from '../../store/assistantSlice';
import { assistantApi } from '../../api/endpoints';
import { getCachedAiConversation, setCachedAiConversation } from '../canvas/editorCache';

const HISTORY_SENT = 8;
const PREMIUM_HINT = 'Premium feature — upgrade in Account Settings';

const PLANNING_KEYWORDS_RE = /\b(?:add|place|put|set\s*up|arrange|plan|draft|board|meeting|conference|seminar|workshop|banquet|gala|cocktail|exhibition|table|chair|stage|booth|buffet|registration|seat|official|guest|attendee|\d+)\b/i;

function IconSpark({ size = 14, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
        stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function IconSend({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M4 12l16-8-6 8 6 8-16-8z" stroke="currentColor" strokeWidth="1.6"
        strokeLinejoin="round" />
    </svg>
  );
}

function IconUndo({ size = 12 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M9 7L4 12l5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
        strokeLinejoin="round" />
      <path d="M4 12h9a6 6 0 010 12h-2" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" />
    </svg>
  );
}

function IconTarget({ size = 15, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}

function normalizeServerMessages(rawMessages = [], currentLayoutRevision = 0) {
  return rawMessages.map((m, idx) => {
    const text = m.text ?? m.content ?? '';
    if (m.role === 'user') {
      return {
        id: m.id || `u-restored-${idx}`,
        role: 'user',
        text,
      };
    }
    const isPendingPreview = Boolean(m.preview && m.previewStatus === 'pending');
    const pd = m.previewData || {};
    return {
      id: m.id || `a-restored-${idx}`,
      role: 'assistant',
      text,
      detail: m.detail || [],
      understoodBy: m.understoodBy ?? m.understood_by ?? null,
      score: m.score ?? null,
      failingChecks: m.failingChecks ?? m.failing_checks ?? [],
      preview: Boolean(m.preview),
      previewStatus: m.previewStatus || (m.preview ? 'pending' : null),
      previewData: isPendingPreview
        ? {
            diff: pd.diff || { additions: [], moves: [], removals: [] },
            summary: pd.summary || null,
            beforeSummary: pd.beforeSummary ?? pd.before_summary ?? null,
            placements: pd.placements || [],
            failingChecks: pd.failingChecks ?? pd.failing_checks ?? [],
            partial: Boolean(pd.partial),
            unsupported: Boolean(pd.unsupported),
            userPrompt: pd.userPrompt ?? pd.originalMessage ?? '',
            history: pd.history || [],
            previous: pd.previous || null,
            focus: pd.focus || null,
            proposalId: pd.proposalId ?? pd.proposal_id ?? m.proposal_id,
            layoutFingerprint: pd.layoutFingerprint ?? pd.layout_fingerprint ?? m.layout_fingerprint,
            baseRevision: pd.baseRevision ?? currentLayoutRevision,
          }
        : undefined,
    };
  });
}

export default function LayoutAssistant({
  projectId,
  focus = null,
  selectedPlacementId = null,
  onClearFocus,
  suggestions = [],
  aiParsing = false,
  roomDefined = true,
  initialSession = null,
  layoutFingerprint = null,
  locked = false,
  minHeight = 0,
  screen = null,
  onTurn,
  onBeforeChange,
  compact = false,
  headerActions = null,
  currentLayoutRevision = 0,
  onPreview = null,
  onAiApplied = null,
  onUndoTurn = null,
  initialPrompt = '',
  onInitialComplete = null,
}) {
  const dispatch = useDispatch();
  const pickMode = useSelector((s) => s.assistant?.pickMode ?? false);

  const [messages, setMessages] = useState(() => {
    const cached = getCachedAiConversation(projectId);
    if (cached?.messages?.length > 0) return cached.messages;
    if (initialSession?.messages?.length > 0) {
      return normalizeServerMessages(initialSession.messages, currentLayoutRevision);
    }
    return [];
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [thinkingStage, setThinkingStage] = useState('Thinking through your request…');
  const [applying, setApplying] = useState(null);
  const [undoing, setUndoing] = useState(null);
  const [previous, setPrevious] = useState(() => getCachedAiConversation(projectId)?.previous || null);
  const [followUps, setFollowUps] = useState([]);

  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const inFlightRef = useRef(false);

  // Restore messages when projectId changes
  useEffect(() => {
    const cached = getCachedAiConversation(projectId);
    if (cached?.messages?.length > 0) {
      setMessages(cached.messages);
      setPrevious(cached.previous || null);
      const pending = [...cached.messages].reverse().find((m) => m.preview && m.previewStatus === 'pending');
      if (onPreview) {
        onPreview(
          pending?.previewData
            ? {
                placements: pending.previewData.placements,
                diff: pending.previewData.diff,
                summary: pending.previewData.summary,
              }
            : null
        );
      }
      return;
    }
    if (initialSession?.messages?.length > 0) {
      const hydrated = normalizeServerMessages(initialSession.messages, currentLayoutRevision);
      setMessages(hydrated);
      const pending = [...hydrated].reverse().find((m) => m.preview && m.previewStatus === 'pending');
      if (onPreview) {
        onPreview(
          pending?.previewData
            ? {
                placements: pending.previewData.placements,
                diff: pending.previewData.diff,
                summary: pending.previewData.summary,
              }
            : null
        );
      }
      return;
    }
    setMessages([]);
    setPrevious(null);
    if (onPreview) onPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Hydrate from backend session if context resolved after initial mount and server has newer history
  useEffect(() => {
    if (initialSession?.messages?.length > messages.length) {
      const hydrated = normalizeServerMessages(initialSession.messages, currentLayoutRevision);
      setMessages(hydrated);
      const pending = [...hydrated].reverse().find((m) => m.preview && m.previewStatus === 'pending');
      if (pending?.previewData && onPreview) {
        onPreview({
          placements: pending.previewData.placements,
          diff: pending.previewData.diff,
          summary: pending.previewData.summary,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSession]);

  // Persist messages per project
  useEffect(() => {
    if (projectId) {
      setCachedAiConversation(projectId, { messages, previous });
    }
  }, [projectId, messages, previous]);

  // Auto-scroll on new messages
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending, applying]);

  // Escape key disarms point picker
  useEffect(() => {
    if (!pickMode) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') dispatch(setPickMode(false));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickMode, dispatch]);

  const handleSend = async (text, retryErrorId = null, options = {}) => {
    const message = (text ?? input).trim();
    if (!message || sending || applying || locked || inFlightRef.current) return;
    const preview = options.preview ?? true;

    inFlightRef.current = true;
    const isPlanningTurn = PLANNING_KEYWORDS_RE.test(message);
    setThinkingStage(isPlanningTurn ? 'Planning a layout…' : 'Thinking through your request…');

    const baseMessages = retryErrorId
      ? messages.filter((m) => m.id !== retryErrorId)
      : messages;

    const history = baseMessages
      .filter((m) => !m.error && m.previewStatus !== 'cancelled')
      .slice(-HISTORY_SENT)
      .map((m) => ({ role: m.role, content: m.text }));

    if (retryErrorId) {
      setMessages(baseMessages);
    } else {
      const userMsgId = `u${Date.now()}`;
      const userMsg = { id: userMsgId, role: 'user', text: message };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
    }
    setSending(true);

    try {
      if (onBeforeChange && await onBeforeChange() === false) {
        throw new Error('Save the current layout changes before continuing.');
      }

      const res = await dispatch(assistantChatAsync({
        projectId,
        message,
        history,
        focus,
        previous,
        screen,
        preview,
        ...(selectedPlacementId != null ? { selected_placement_id: selectedPlacementId } : {}),
      })).unwrap();

      if (Array.isArray(res.follow_ups)) {
        setFollowUps(res.follow_ups);
      }

      if (res.changed && res.preview !== false) {
        // Layout-changing proposal: render preview card and notify canvas
        const assistantMsgId = `a${Date.now()}`;
        const previewMsg = {
          id: assistantMsgId,
          role: 'assistant',
          text: res.reply,
          detail: res.detail || [],
          understoodBy: res.understood_by,
          needsFocus: res.needs === 'focus',
          preview: true,
          previewStatus: 'pending',
          staleRegenerated: Boolean(res.stale_regenerated),
          previewData: {
            diff: res.diff,
            summary: res.summary,
            beforeSummary: res.before_summary,
            placements: res.placements,
            failingChecks: res.failing_checks || [],
            partial: Boolean(res.partial),
            unsupported: Boolean(res.unsupported),
            undo: res.undo,
            userPrompt: message,
            history,
            previous,
            focus,
            proposalId: res.proposal_id,
            layoutFingerprint: res.layout_fingerprint || layoutFingerprint,
            baseRevision: currentLayoutRevision,
          },
        };
        setMessages((prev) => [
          ...prev.map((m) => (m.preview && m.previewStatus === 'pending'
            ? { ...m, previewStatus: 'superseded' }
            : m)),
          previewMsg,
        ]);
        if (onPreview) {
          onPreview({
            placements: res.placements,
            diff: res.diff,
            summary: res.summary,
          });
        }
      } else if (res.changed && res.preview === false) {
        // Proposal approved via chat (e.g. "Looks good, apply it.") and committed!
        const activePending = [...baseMessages].reverse().find(
          (m) => m.preview && m.previewStatus === 'pending'
        );
        const appliedDiff = activePending?.previewData?.diff || res.diff || {
          additions: [], moves: [], removals: [],
        };
        if (Array.isArray(res.follow_ups)) {
        setFollowUps(res.follow_ups);
      }

      if (onPreview) onPreview(null);
        if (focus && onClearFocus) onClearFocus();
        setPrevious(res.intent || null);

        const appliedRevision = (currentLayoutRevision || 0) + 1;
        const assistantMsgId = `a${Date.now()}`;
        setMessages((prev) => [
          ...prev.map((m) => (m.preview && m.previewStatus === 'pending'
            ? { ...m, previewStatus: 'applied' }
            : m)),
          {
            id: assistantMsgId,
            role: 'assistant',
            text: res.reply,
            detail: res.detail || [],
            understoodBy: res.understood_by,
            score: res.summary?.score,
            failingChecks: res.failing_checks || [],
            undo: res.undo,
            undone: false,
            appliedRevision,
          },
        ]);

        if (onAiApplied) {
          onAiApplied({
            messageId: assistantMsgId,
            undo: res.undo,
            placements: res.placements,
            diff: appliedDiff,
            summary: res.summary,
            appliedRevision,
          });
        }
        if (onTurn) onTurn(res);
      } else {
        // Conversational clarification, greeting, or read-only question
        if (res.intent && ['add', 'remove', 'move'].includes(res.intent.action)) {
          setPrevious(res.intent);
        }
        setMessages((prev) => [...prev, {
          id: `a${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          detail: res.detail || [],
          understoodBy: res.understood_by,
          score: null,
          needsFocus: res.needs === 'focus',
        }]);
        if (onPreview && !res.session?.pending_proposal) onPreview(null);
        if (onTurn) onTurn(res);
      }
    } catch (err) {
      setMessages((prev) => [...prev, {
        id: `e${Date.now()}`,
        role: 'assistant',
        error: true,
        retryMessage: message,
        text: err?.message || err || 'The assistant could not be reached. Your layout is unchanged.',
      }]);
      if (onPreview) onPreview(null);
    } finally {
      inFlightRef.current = false;
      setSending(false);
      inputRef.current?.focus();
    }
  };

  // Auto-run an initial event description passed from Create Project -> /review
  const sentInitialRef = useRef(null);
  useEffect(() => {
    const trimmed = (initialPrompt || '').trim();
    if (!trimmed || !projectId || locked) return;
    const key = `${projectId}:${trimmed}`;
    if (sentInitialRef.current === key || messages.length > 0) return;
    sentInitialRef.current = key;
    handleSend(trimmed, null, { preview: false }).finally(() => {
      onInitialComplete?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, initialPrompt, locked]);

  const handleApplyPreview = async (msg, retryErrorId = null) => {
    if (applying || sending || !msg?.previewData || inFlightRef.current) return;
    inFlightRef.current = true;
    setApplying(msg.id);
    if (retryErrorId) {
      setMessages((prev) => prev.filter((m) => m.id !== retryErrorId));
    }

    try {
      if (onBeforeChange && await onBeforeChange() === false) {
        throw new Error('Save the current layout changes before continuing.');
      }

      const revisionChanged = (
        msg.previewData.baseRevision != null &&
        currentLayoutRevision !== msg.previewData.baseRevision
      );

      // If the canvas layout changed since the proposal was created, regenerate
      // the preview instead of silently overwriting the newer layout.
      const extraArgs = {};
      if (msg.previewData.proposalId !== undefined) {
        extraArgs.proposal_id = msg.previewData.proposalId;
      }
      if (msg.previewData.layoutFingerprint !== undefined) {
        extraArgs.layout_fingerprint = revisionChanged
          ? 'stale-client-revision'
          : msg.previewData.layoutFingerprint;
      }

      const res = await dispatch(assistantChatAsync({
        projectId,
        message: msg.previewData.userPrompt,
        history: msg.previewData.history,
        focus: msg.previewData.focus,
        previous: msg.previewData.previous,
        screen,
        preview: revisionChanged ? true : false,
        ...extraArgs,
      })).unwrap();

      if (revisionChanged || res.preview === true || res.stale_regenerated) {
        const refreshedText = res.stale_regenerated
          ? res.reply
          : 'The layout changed since this proposal was created, so I refreshed the preview for the current floor plan. Review the updated preview and apply when ready.';
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? {
          ...m,
          text: refreshedText,
          detail: res.detail || m.detail || [],
          preview: true,
          previewStatus: 'pending',
          staleRegenerated: true,
          previewData: {
            ...m.previewData,
            diff: res.diff || m.previewData.diff,
            summary: res.summary || m.previewData.summary,
            beforeSummary: res.before_summary || m.previewData.beforeSummary,
            placements: res.placements || m.previewData.placements,
            failingChecks: res.failing_checks || [],
            proposalId: res.proposal_id || m.previewData.proposalId,
            layoutFingerprint: res.layout_fingerprint || m.previewData.layoutFingerprint,
            baseRevision: currentLayoutRevision,
          },
        } : m)));
        if (onPreview) {
          onPreview({
            placements: res.placements || msg.previewData.placements,
            diff: res.diff || msg.previewData.diff,
            summary: res.summary || msg.previewData.summary,
          });
        }
        return;
      }

      if (Array.isArray(res.follow_ups)) {
        setFollowUps(res.follow_ups);
      }

      if (onPreview) onPreview(null);
      if (focus && onClearFocus) onClearFocus();
      setPrevious(res.intent || null);

      const appliedRevision = (currentLayoutRevision || 0) + 1;
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? {
        ...m,
        previewStatus: 'applied',
        appliedRevision,
        undo: res.undo,
        undone: false,
        score: res.summary?.score,
        failingChecks: res.failing_checks || [],
        text: res.reply,
        detail: res.detail || [],
      } : m)));

      if (onAiApplied) {
        onAiApplied({
          messageId: msg.id,
          undo: res.undo,
          placements: res.placements,
          diff: msg.previewData.diff,
          summary: res.summary,
          appliedRevision,
        });
      }
      if (onTurn) onTurn(res);
    } catch (err) {
      setMessages((prev) => [...prev, {
        id: `e${Date.now()}`,
        role: 'assistant',
        error: true,
        retryApplyMsgId: msg.id,
        text: err?.message || err || 'Failed to apply layout changes.',
      }]);
    } finally {
      inFlightRef.current = false;
      setApplying(null);
    }
  };

  const handleAdjustPreview = (msg) => {
    setInput(msg.previewData?.userPrompt || '');
    handleCancelPreview(msg);
    inputRef.current?.focus();
  };

  const handleCancelPreview = (msg) => {
    if (onPreview) onPreview(null);
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? {
      ...m,
      previewStatus: 'cancelled',
    } : m)));
  };

  const handleUndo = async (msg) => {
    if (!msg.undo || undoing) return;
    setUndoing(msg.id);
    try {
      if (onBeforeChange && await onBeforeChange() === false) {
        throw new Error('Save the current layout changes before continuing.');
      }
      const res = await dispatch(assistantUndoAsync({ projectId, undo: msg.undo })).unwrap();
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, undone: true } : m)));
      setMessages((prev) => [...prev, {
        id: `a${Date.now()}`, role: 'assistant',
        text: res.room_defined === false
          ? 'Reverted — this project has no room defined again. Describe it and I will set it up.'
          : `Reverted. The rule engine now scores this layout ${res.summary?.score}%.`,
      }]);
      if (onUndoTurn) onUndoTurn(msg);
      if (onTurn) onTurn(res);
    } catch (err) {
      setMessages((prev) => [...prev, {
        id: `e${Date.now()}`, role: 'assistant', error: true,
        text: err?.message || err || 'Could not undo that change.',
      }]);
    } finally {
      setUndoing(null);
    }
  };

  return (
    <div
      className="bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden w-full h-full min-h-0"
      style={{ height: '100%', minHeight }}
    >
      {/* Header */}
      <div className={`${compact ? 'px-3 py-2' : 'px-4 py-3'} border-b border-venflo-border flex items-start justify-between gap-2 shrink-0 bg-white`}>
        <div>
          <div className="flex items-center gap-2 text-[13px] font-bold text-venflo-text">
            <span className="text-venflo-blue"><IconSpark /></span>
            Layout Assistant
          </div>
          {!compact && (
            <p className="text-[11px] text-venflo-text-soft mt-0.5 leading-snug">
              Ask for changes in plain English. Every placement is checked against RA 9514 before applying.
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {!locked && messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setPrevious(null);
                setFollowUps([]);
                if (onPreview) onPreview(null);
                if (projectId) {
                  setCachedAiConversation(projectId, { messages: [], previous: null });
                  assistantApi.resetSession?.(projectId)?.catch?.(() => {});
                }
              }}
              title="Start a fresh conversation"
              aria-label="New chat"
              className="text-[10.5px] font-semibold px-2 py-1 rounded-md text-venflo-text-soft hover:text-venflo-blue hover:bg-venflo-navy-tint transition-colors"
            >
              New chat
            </button>
          )}
          {!compact && <span
            className={`text-[9.5px] font-bold px-2 py-1 rounded-full whitespace-nowrap ${
              aiParsing ? 'bg-venflo-navy-tint text-venflo-blue' : 'bg-venflo-gray-100 text-venflo-text-soft'
            }`}
            title={aiParsing
              ? 'Gemini interprets phrasing; the solver and rule engine decide positions.'
              : 'No Gemini key is configured; phrasing is matched against built-in patterns. Placement and compliance remain rule-based.'}
          >
            {aiParsing ? 'Gemini available' : 'Pattern matching'}
          </span>}
          {headerActions}
        </div>
      </div>

      {/* Conversation Area */}
      <div
        ref={scrollRef}
        aria-live="polite"
        className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0"
      >
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="bg-venflo-navy-tint rounded-lg p-3 text-[12px] text-venflo-blue leading-relaxed">
              {locked ? (
                <>
                  The Layout Assistant places assets, re-runs the solver and answers questions
                  about this room against the Fire Code — in plain sentences, with every change
                  checked by the rule engine and reversible.
                </>
              ) : roomDefined ? (
                <>
                  Describe what you want to add, move, or adjust. Every placement is checked
                  against Fire Code (RA 9514) and previewed before applying.
                </>
              ) : (
                <>
                  Start by telling me about the room — how big it is, and where the doors are.
                  Once it exists I can place assets in it, re-run the solver, and check the
                  whole plan against the Fire Code.
                </>
              )}
            </div>

            {locked && (
              <div className="rounded-lg border border-venflo-blue/20 bg-white p-3 text-center">
                <div className="mb-1.5 text-[20px] leading-none">🔒</div>
                <p className="text-[12px] font-bold text-venflo-text">A Premium feature</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-venflo-text-soft">
                  Your plan includes the manual editor. Upgrade to design by conversation.
                </p>
                <Link to="/planner/settings/account"
                  className="mt-3 inline-block rounded-lg bg-venflo-accent px-4 py-2 text-[12px] font-bold text-venflo-blue-dark transition-colors hover:bg-venflo-accent-light">
                  Upgrade to Premium
                </Link>
              </div>
            )}

            {!locked && suggestions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase">
                  Suggested Prompts
                </p>
                {suggestions.slice(0, 3).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setInput(s);
                      inputRef.current?.focus();
                    }}
                    className="block w-full text-left text-[11.5px] px-2.5 py-2 rounded-lg border border-venflo-border text-venflo-text hover:border-venflo-blue hover:bg-blue-50/40 transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((m) => {
          if (m.role === 'user') {
            return (
              <div key={m.id} className="flex justify-end">
                <div className="bg-venflo-blue text-white rounded-xl rounded-br-sm px-3 py-2 text-[12px] max-w-[85%] leading-relaxed shadow-sm">
                  {m.text}
                </div>
              </div>
            );
          }

          // Assistant message with pending preview
          if (m.preview && m.previewStatus === 'pending') {
            const additions = m.previewData?.diff?.additions || [];
            const moves = m.previewData?.diff?.moves || [];
            const removals = m.previewData?.diff?.removals || [];
            const updates = m.previewData?.diff?.updates || [];
            const failingChecks = m.previewData?.failingChecks || [];
            const score = m.previewData?.summary?.score;

            return (
              <div key={m.id} className="flex justify-start w-full">
                <div className="w-full rounded-xl border border-venflo-blue/30 bg-venflo-navy-tint/50 p-3 text-[12px] space-y-2.5 shadow-sm">
                  <div className="flex items-center justify-between gap-1.5 border-b border-venflo-border/40 pb-2">
                    <div className="flex items-center gap-1.5 font-bold text-venflo-blue text-[12px]">
                      <IconSpark size={13} />
                      <span>Here&apos;s what I can change</span>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-venflo-blue bg-white/80 px-1.5 py-0.5 rounded border border-venflo-blue/20">
                      Preview layout
                    </span>
                  </div>

                  {m.staleRegenerated && !/changed since this proposal/i.test(m.text || '') && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 leading-snug">
                      The layout changed since this proposal was created — preview refreshed for the current floor plan.
                    </div>
                  )}

                  <p className="text-[12px] text-venflo-text leading-snug">{m.text}</p>

                  {/* Additions, Moves, Removals chips */}
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {additions.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                        +{additions.length} to add
                      </span>
                    )}
                    {moves.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200">
                        {moves.length} to move
                      </span>
                    )}
                    {removals.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200">
                        -{removals.length} to remove
                      </span>
                    )}
                    {updates.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
                        {updates.length} to update
                      </span>
                    )}
                  </div>

                  {updates.length > 0 && (
                    <ul className="text-[10.5px] text-venflo-text-soft space-y-0.5 pl-3 list-disc">
                      {updates.slice(0, 4).map((u) => (
                        <li key={u.id}>
                          <span className="font-semibold text-venflo-text">{u.label || u.name}:</span>{' '}
                          {(u.changes || []).join(', ')}
                        </li>
                      ))}
                      {updates.length > 4 && (
                        <li>+{updates.length - 4} more updated</li>
                      )}
                    </ul>
                  )}

                  {/* Expected Compliance Impact */}
                  <div className="bg-white/90 border border-venflo-border/60 rounded-lg p-2 text-[11px] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-venflo-text">Expected Compliance:</span>
                      {score != null && (
                        <span className={`font-bold px-1.5 py-0.5 rounded text-[10.5px] ${
                          score >= 80 ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-red-tint text-venflo-red'
                        }`}>
                          {score}%
                        </span>
                      )}
                    </div>
                    {failingChecks.length > 0 ? (
                      <p className="text-venflo-red text-[10.5px] leading-tight">
                        Failing: {failingChecks.join(', ')}
                      </p>
                    ) : (
                      <p className="text-venflo-green text-[10.5px] leading-tight">
                        All checked rules pass
                      </p>
                    )}
                  </div>

                  {/* Partial or unsupported note */}
                  {(m.previewData?.partial || m.previewData?.unsupported) && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-[10.5px] text-amber-900 leading-tight space-y-0.5">
                      {m.previewData.partial && (
                        <p>⚠️ Partial placement: Some assets could not fit with required aisle widths.</p>
                      )}
                      {m.previewData.unsupported && (
                        <p>⚠️ One or more requested actions were unsupported and skipped.</p>
                      )}
                    </div>
                  )}

                  {/* Technical Details */}
                  {(m.detail?.length > 0 || m.understoodBy) && (
                    <details className="text-[10.5px] text-venflo-text-soft">
                      <summary className="cursor-pointer font-semibold hover:text-venflo-text">
                        Details
                      </summary>
                      <div className="mt-1 pl-2 border-l border-venflo-border space-y-0.5 text-[10px]">
                        <div>{m.understoodBy === 'gemini' ? 'Gemini interpreted the request' : 'Built-in patterns interpreted the request'}. The solver chose positions; the rule engine checked them.</div>
                        {m.detail?.map((d) => <div key={d} className="font-mono">{d}</div>)}
                      </div>
                    </details>
                  )}

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 pt-1 border-t border-venflo-border/40">
                    <button
                      type="button"
                      onClick={() => handleApplyPreview(m)}
                      disabled={applying === m.id}
                      className="flex-1 bg-venflo-blue hover:bg-venflo-blue-light text-white font-bold py-1.5 px-3 rounded-lg text-[11.5px] transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none"
                    >
                      {applying === m.id ? 'Applying…' : 'Apply'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdjustPreview(m)}
                      disabled={applying === m.id}
                      className="bg-white hover:bg-gray-50 border border-venflo-border text-venflo-text font-semibold py-1.5 px-3 rounded-lg text-[11.5px] transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none"
                    >
                      Adjust
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCancelPreview(m)}
                      disabled={applying === m.id}
                      className="text-venflo-red hover:bg-red-50 py-1.5 px-2.5 rounded-lg text-[11.5px] font-semibold transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-red-500 outline-none"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          // Cancelled preview
          if (m.preview && m.previewStatus === 'cancelled') {
            return (
              <div key={m.id} className="flex justify-start w-full">
                <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] text-venflo-text-soft italic w-full">
                  Preview cancelled — layout was not modified.
                </div>
              </div>
            );
          }

          // Standard assistant response (read-only question, clarification, error, or applied turn)
          const canUndo = m.appliedRevision != null && currentLayoutRevision === m.appliedRevision;

          return (
            <div key={m.id} className="flex justify-start w-full">
              <div className={`rounded-xl rounded-bl-sm px-3 py-2 text-[12px] max-w-[95%] leading-relaxed ${
                m.error ? 'bg-venflo-red-tint text-venflo-red' : 'bg-venflo-gray-100 text-venflo-text'
              }`}>
                <div className={`whitespace-pre-line ${m.undone ? 'line-through opacity-60' : ''}`}>
                  {m.text}
                </div>

                {m.error && (m.retryMessage || m.retryApplyMsgId) && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (m.retryMessage) {
                          handleSend(m.retryMessage, m.id);
                        } else if (m.retryApplyMsgId) {
                          const targetMsg = messages.find((item) => item.id === m.retryApplyMsgId);
                          if (targetMsg) handleApplyPreview(targetMsg, m.id);
                        }
                      }}
                      className="rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-venflo-red hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-500 outline-none"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {/* Scannable post-apply compliance verdict with specific failed checks */}
                {m.score != null && !m.undone && (
                  <div className="mt-2 p-2 rounded-lg bg-white/90 border border-venflo-border/60 text-[11px] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-venflo-text">Fire Code Compliance:</span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        m.score >= 80 ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-red-tint text-venflo-red'
                      }`}>
                        {m.score}% compliant
                      </span>
                    </div>
                    {m.failingChecks?.length > 0 ? (
                      <p className="text-venflo-red text-[10.5px]">
                        Failing: {m.failingChecks.join(', ')}
                      </p>
                    ) : (
                      <p className="text-venflo-green text-[10.5px]">
                        All checked rules pass
                      </p>
                    )}
                  </div>
                )}

                {/* Technical details behind <details> */}
                {(m.detail?.length > 0 || m.understoodBy) && (
                  <details className="mt-1.5 text-[10.5px] text-venflo-text-soft">
                    <summary className="cursor-pointer font-semibold hover:text-venflo-text">
                      Details
                    </summary>
                    <div className="mt-1 pl-2 border-l border-venflo-border space-y-0.5 text-[10px]">
                      <div>{m.understoodBy === 'gemini' ? 'Gemini interpreted the request' : 'Built-in patterns interpreted the request'}. The solver chose positions; the rule engine checked them.</div>
                      {m.detail?.map((d) => <div key={d} className="font-mono">{d}</div>)}
                    </div>
                  </details>
                )}

                {m.needsFocus && !focus && (
                  <p className="mt-1.5 text-[10.5px] text-venflo-text-soft">
                    Click the floor plan to set target coordinates.
                  </p>
                )}

                {/* Inline Undo with revision safety */}
                {m.undo && (
                  <div className="mt-2 flex items-center gap-2.5">
                    {!m.undone ? (
                      canUndo ? (
                        <button
                          type="button"
                          onClick={() => handleUndo(m)}
                          disabled={undoing === m.id}
                          className="flex items-center gap-1 text-[11px] font-bold text-venflo-text-soft hover:text-venflo-blue disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none"
                        >
                          <IconUndo /> {undoing === m.id ? 'Undoing…' : 'Undo'}
                        </button>
                      ) : (
                        <span
                          title="Layout has been modified since this turn. Use the editor Undo button (Ctrl+Z) to safely step back."
                          className="flex items-center gap-1 text-[10.5px] font-medium text-venflo-text-soft/60 cursor-not-allowed"
                        >
                          <IconUndo /> Undo (superseded)
                        </span>
                      )
                    ) : (
                      <span className="text-[10.5px] font-semibold text-venflo-text-soft">Undone</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {(sending || applying) && (
          <div className="flex justify-start">
            <div role="status" aria-live="polite" className="bg-venflo-gray-100 rounded-xl rounded-bl-sm px-3 py-2.5 text-[12px] text-venflo-text-soft flex items-center gap-2.5">
              <span className="flex items-end gap-1 h-4" aria-hidden="true">
                {[0, 1, 2].map((dot) => (
                  <span key={dot} className="h-1.5 w-1.5 rounded-full bg-venflo-blue animate-pulse motion-reduce:animate-none"
                    style={{ animationDelay: `${dot * 160}ms` }} />
                ))}
              </span>
              <span>
                {applying ? (
                  'Applying your changes…'
                ) : thinkingStage === 'Planning a layout…' ? (
                  <>
                    <span>Planning a layout…</span>
                    <span className="sr-only"> Thinking through your request…</span>
                  </>
                ) : (
                  'Thinking through your request…'
                )}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Composer Area */}
      <div className="border-t border-venflo-border p-3 shrink-0 bg-white">
        {!locked && roomDefined && !sending && !applying && (
          <div className="flex flex-wrap gap-1.5 mb-2" aria-label="Quick actions">
            {(selectedPlacementId != null
              ? [
                  { label: 'Rotate 90°', prompt: 'rotate this 90 degrees' },
                  { label: 'Duplicate', prompt: 'duplicate this' },
                  { label: 'Move clear of exit', prompt: 'move this away from the exit' },
                  { label: 'Delete selected', prompt: 'remove this' },
                ]
              : followUps.length > 0
                ? followUps.slice(0, 3).map((prompt) => ({ label: prompt, prompt }))
                : [
                    { label: 'Organize assets', prompt: 'organize the current assets properly' },
                    { label: 'Fix violations', prompt: 'fix all compliance violations' },
                  ]
            ).map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleSend(chip.prompt)}
                className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full border border-venflo-border bg-venflo-gray-50 text-venflo-text-soft hover:text-venflo-blue hover:border-venflo-blue hover:bg-venflo-navy-tint transition-colors"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        {focus && (
          <div className="flex items-center justify-between gap-2 mb-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
            <span className="text-[11px] font-semibold flex items-center gap-1.5">
              <IconTarget size={13} className="text-amber-700" />
              Target: {focus[0]} m, {focus[1]} m — “here” means this spot
            </span>
            <button
              type="button"
              onClick={onClearFocus}
              title="Clear target coordinates (Esc)"
              aria-label="Clear target coordinates"
              className="text-[11px] text-amber-900/70 hover:text-amber-900 p-0.5 rounded focus-visible:ring-2 focus-visible:ring-amber-500 outline-none"
            >
              ✕
            </button>
          </div>
        )}

        {pickMode && !focus && (
          <div className="flex items-center justify-between gap-2 mb-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 animate-pulse">
            <span className="text-[11px] font-semibold flex items-center gap-1.5">
              <IconTarget size={13} className="text-amber-700" />
              Click the plan to set target point (Esc to cancel)
            </span>
            <button
              type="button"
              onClick={() => dispatch(setPickMode(false))}
              title="Cancel picking (Esc)"
              aria-label="Cancel picking"
              className="text-[11px] text-amber-900/70 hover:text-amber-900 p-0.5 rounded focus-visible:ring-2 focus-visible:ring-amber-500 outline-none"
            >
              ✕
            </button>
          </div>
        )}

        <div className="flex items-end gap-1.5">
          {!locked && (
            <button
              type="button"
              onClick={() => dispatch(setPickMode(!pickMode))}
              aria-label={pickMode ? 'Cancel point picking' : focus ? `Target point set: ${focus[0]}m, ${focus[1]}m. Click to pick new point` : 'Pick a point on the canvas'}
              title={pickMode ? 'Cancel point picking (Esc)' : focus ? `Target: ${focus[0]} m, ${focus[1]} m — click to pick new point` : 'Pick a point on the plan'}
              className={`h-9 w-9 shrink-0 flex items-center justify-center rounded-lg border transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none ${
                pickMode
                  ? 'bg-amber-500 border-amber-600 text-white animate-pulse'
                  : focus
                    ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                    : 'bg-white border-venflo-border text-venflo-text-soft hover:text-venflo-blue hover:border-venflo-blue hover:bg-venflo-navy-tint'
              }`}
            >
              <IconTarget size={16} />
            </button>
          )}

          <textarea
            ref={inputRef}
            rows={2}
            disabled={locked}
            title={locked ? PREMIUM_HINT : undefined}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={locked ? 'Upgrade to Premium to chat' : focus ? 'e.g. add 4 tables here' : 'e.g. add 4 tables near the stage'}
            className="flex-1 resize-none px-3 py-2 border border-venflo-border rounded-lg text-[12px] outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent disabled:bg-venflo-gray-100 disabled:cursor-not-allowed"
          />

          <button
            type="button"
            onClick={() => handleSend()}
            disabled={locked || sending || applying || !input.trim()}
            title={locked ? PREMIUM_HINT : 'Send message'}
            aria-label="Send message"
            className="h-9 w-9 shrink-0 flex items-center justify-center rounded-lg bg-venflo-blue text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-venflo-blue-light focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none"
          >
            <IconSend />
          </button>
        </div>

        <p className="text-[10px] text-venflo-text-soft mt-1.5">
          {locked ? `🔒 ${PREMIUM_HINT}` : 'Enter to send · Shift+Enter for a new line'}
        </p>
      </div>
    </div>
  );
}
