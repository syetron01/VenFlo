/**
 * LayoutAssistant — the chat side panel over the heuristic constraint solver.
 *
 * The AI-Assisted create flow proposes a layout; this is how the planner
 * refines it in words instead of dragging: "add 4 tables near the stage",
 * "move the buffet off the exit wall", "how many people can this room hold?".
 *
 * What the panel is careful about:
 *  - It never claims a change it did not make. Every reply is the server's
 *    account of what was actually written, including "only 4 of the 6 fit".
 *  - It shows which reading understood the sentence — a Gemini parse or the
 *    built-in pattern parser — because "AI" and "keyword match" are different
 *    claims and the planner is entitled to know which one they got.
 *  - Every turn that changed the layout can be undone from the message itself.
 *  - "Here" is disabled until the planner clicks the plan; the assistant asks
 *    for a point rather than choosing one.
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { assistantChatAsync, assistantUndoAsync } from '../../store/projectSlice';

const HISTORY_SENT = 8;

// Wording shared with every other premium-gated control in the app
// (ConstraintAnalysis.jsx, Dashboard.jsx, ProjectList.jsx).
const PREMIUM_HINT = 'Premium feature — upgrade in Account Settings';

function IconSpark({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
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

export default function LayoutAssistant({
  projectId,
  focus = null,              // [x, y] the planner clicked, or null
  onClearFocus,
  suggestions = [],
  aiParsing = false,         // is a Gemini key configured on the server?
  roomDefined = true,        // false until the planner has described the room
  // The assistant is Premium-only and every one of its endpoints answers a
  // free account with a 402. `assistantChatAsync` reduces that to a bare
  // message string, so a free planner who typed a sentence would get a red
  // bubble indistinguishable from the server being down. Locking the composer
  // means the request is never made and the reason is stated up front.
  locked = false,
  // Review gives this panel most of the viewport, so a floor keeps it from
  // collapsing to nothing. The Layout Editor gives it a flex row shortened by
  // a toolbar and a page header, where the same floor would push the composer
  // out of the column on a laptop screen — so that caller passes 0 and lets
  // flex decide.
  minHeight = 520,
  // Which workflow screen the planner is on. Passed through to the server so
  // the starter prompts fit what they are looking at; it does not change what
  // the assistant can be asked to do.
  screen = null,
  onTurn,                    // (payload) => void — parent updates seating/highlight
  // The Asset tab renders this panel at sidebar width, where the full header
  // wraps and eats the transcript. Compact drops the description, tightens
  // paddings and shortens the parser badge; nothing about behaviour changes.
  compact = false,
  // Extra header controls (the placement chat's maximise/restore toggle).
  headerActions = null,
}) {
  const dispatch = useDispatch();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [previous, setPrevious] = useState(null);   // last parsed command
  const [undoing, setUndoing] = useState(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  const send = async (text) => {
    const message = (text ?? input).trim();
    if (!message || sending || locked) return;

    // The server keeps no session, so the conversation it reasons over is the
    // one on screen — what the planner can see is exactly what it was sent.
    const history = messages
      .slice(-HISTORY_SENT)
      .map((m) => ({ role: m.role, content: m.text }));

    setMessages((prev) => [...prev, { id: `u${Date.now()}`, role: 'user', text: message }]);
    setInput('');
    setSending(true);
    try {
      const res = await dispatch(assistantChatAsync({
        projectId, message, history, focus, previous, screen,
      })).unwrap();

      setPrevious(res.intent || null);
      setMessages((prev) => [...prev, {
        id: `a${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        detail: res.detail || [],
        undo: res.changed ? res.undo : null,
        undone: false,
        understoodBy: res.understood_by,
        score: res.changed ? res.summary?.score : null,
        needsFocus: res.needs === 'focus',
      }]);
      // A point is consumed by the turn that used it: leaving the pin behind
      // would silently target the next instruction at the same spot.
      if (res.changed && focus && onClearFocus) onClearFocus();
      if (onTurn) onTurn(res);
    } catch (err) {
      setMessages((prev) => [...prev, {
        id: `e${Date.now()}`, role: 'assistant', error: true,
        text: err || 'The assistant could not be reached. Your layout is unchanged.',
      }]);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const undo = async (msg) => {
    if (!msg.undo || undoing) return;
    setUndoing(msg.id);
    try {
      const res = await dispatch(assistantUndoAsync({ projectId, undo: msg.undo })).unwrap();
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, undone: true } : m)));
      setMessages((prev) => [...prev, {
        id: `a${Date.now()}`, role: 'assistant',
        // Undoing the turn that defined the room leaves nothing to score, so
        // there is no percentage to quote — say what happened instead.
        text: res.room_defined === false
          ? 'Reverted — this project has no room defined again. Describe it and I will set it up.'
          : `Reverted. The rule engine now scores this layout ${res.summary?.score}%.`,
      }]);
      if (onTurn) onTurn(res);
    } catch (err) {
      setMessages((prev) => [...prev, {
        id: `e${Date.now()}`, role: 'assistant', error: true,
        text: err || 'Could not undo that change.',
      }]);
    } finally {
      setUndoing(null);
    }
  };

  return (
    <div className="bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden"
      style={{ height: '100%', minHeight }}>

      {/* ---------- header ---------- */}
      <div className={`${compact ? 'px-3 py-2' : 'px-4 py-3'} border-b border-venflo-border flex items-start justify-between gap-2`}>
        <div>
          <div className="flex items-center gap-2 text-[13px] font-bold text-venflo-text">
            <span className="text-venflo-blue"><IconSpark /></span>
            Layout Assistant
          </div>
          {!compact && (
            <p className="text-[11px] text-venflo-text-soft mt-0.5 leading-snug">
              Ask for changes in plain English. Every placement is checked against RA 9514
              before it is written.
            </p>
          )}
        </div>
        {/* Which reading the planner is getting. A pattern match presented as
            AI would be a claim about how the answer was reached. Compact
            shortens the label; the tooltip keeps the full disclosure. */}
        <div className="flex items-center gap-1.5">
          <span className={`text-[9.5px] font-bold px-2 py-1 rounded-full whitespace-nowrap ${
            aiParsing ? 'bg-venflo-navy-tint text-venflo-blue' : 'bg-venflo-gray-100 text-venflo-text-soft'
          }`} title={aiParsing
            ? 'Gemini interprets your phrasing; the solver and rule engine decide positions.'
            : 'No Gemini key is configured, so phrasing is matched against built-in patterns. Placement and compliance are unaffected — those are always rule-based.'}>
            {aiParsing ? (compact ? 'Gemini' : 'Gemini + rule engine') : (compact ? 'Pattern' : 'Pattern matching')}
          </span>
          {headerActions}
        </div>
      </div>

      {/* ---------- conversation ---------- */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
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
                  I can add, move and remove assets, re-run the solver, and answer questions
                  about this room against the Fire Code. Click anywhere on the plan first and
                  I will place things exactly there.
                </>
              ) : (
                <>
                  Start by telling me about the room — how big it is, and where the doors are.
                  Once it exists I can place assets in it, re-run the solver, and check the
                  whole plan against the Fire Code.
                </>
              )}
            </div>
            {/* A locked panel shows what the feature is and where to enable it,
                never example prompts it would refuse to run. */}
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
                  Try
                </p>
                {suggestions.map((s) => (
                  <button key={s} onClick={() => send(s)}
                    className="block w-full text-left text-[11.5px] px-2.5 py-2 rounded-lg border border-venflo-border text-venflo-text hover:border-venflo-blue hover:bg-blue-50/40 transition-colors">
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((m) => (
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="bg-venflo-blue text-white rounded-xl rounded-br-sm px-3 py-2 text-[12px] max-w-[85%] leading-relaxed">
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex justify-start">
              <div className={`rounded-xl rounded-bl-sm px-3 py-2 text-[12px] max-w-[92%] leading-relaxed ${
                m.error ? 'bg-venflo-red-tint text-venflo-red' : 'bg-venflo-gray-100 text-venflo-text'
              }`}>
                {/* A message asking for several things is answered a line per
                    instruction, so the newlines the server sent have to survive
                    rather than collapsing into one run-on paragraph. */}
                <div className={`whitespace-pre-line ${m.undone ? 'line-through opacity-60' : ''}`}>
                  {m.text}
                </div>

                {m.detail?.length > 0 && (
                  <details className="mt-1.5">
                    <summary className="text-[10.5px] text-venflo-text-soft cursor-pointer font-semibold">
                      {m.detail.length} placement{m.detail.length === 1 ? '' : 's'} — show coordinates
                    </summary>
                    <div className="mt-1 space-y-0.5 font-mono text-[10.5px] text-venflo-text-soft">
                      {m.detail.map((d) => <div key={d}>{d}</div>)}
                    </div>
                  </details>
                )}

                {m.needsFocus && !focus && (
                  <p className="mt-1.5 text-[10.5px] text-venflo-text-soft">
                    Click the floor plan on the left to set a point.
                  </p>
                )}

                {(m.undo || m.score != null) && (
                  <div className="mt-2 flex items-center gap-2.5">
                    {m.score != null && !m.undone && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        m.score >= 80 ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-red-tint text-venflo-red'
                      }`}>
                        {m.score}% compliant
                      </span>
                    )}
                    {m.undo && !m.undone && (
                      <button onClick={() => undo(m)} disabled={undoing === m.id}
                        className="flex items-center gap-1 text-[10.5px] font-bold text-venflo-text-soft hover:text-venflo-blue disabled:opacity-50">
                        <IconUndo /> {undoing === m.id ? 'Undoing…' : 'Undo'}
                      </button>
                    )}
                    {m.undone && (
                      <span className="text-[10.5px] font-semibold text-venflo-text-soft">Undone</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="bg-venflo-gray-100 rounded-xl rounded-bl-sm px-3 py-2 text-[12px] text-venflo-text-soft">
              Checking the layout against the rule engine…
            </div>
          </div>
        )}
      </div>

      {/* ---------- composer ---------- */}
      <div className="border-t border-venflo-border p-3">
        {focus && (
          <div className="flex items-center justify-between gap-2 mb-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200">
            <span className="text-[11px] text-amber-900 font-semibold">
              Target set: {focus[0]} m, {focus[1]} m — “here” means this spot
            </span>
            <button onClick={onClearFocus} className="text-[11px] text-amber-900/70 hover:text-amber-900">✕</button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={2}
            disabled={locked}
            title={locked ? PREMIUM_HINT : undefined}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
            }}
            placeholder={locked ? 'Upgrade to Premium to chat'
              : focus ? 'e.g. add 4 tables here' : 'e.g. add 4 tables near the stage'}
            className="flex-1 resize-none px-3 py-2 border border-venflo-border rounded-lg text-[12px] outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent disabled:bg-venflo-gray-100 disabled:cursor-not-allowed"
          />
          <button onClick={() => send()} disabled={locked || sending || !input.trim()}
            title={locked ? PREMIUM_HINT : undefined}
            className="h-9 w-9 flex items-center justify-center rounded-lg bg-venflo-blue text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-venflo-blue-light">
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
