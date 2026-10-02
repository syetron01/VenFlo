import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { nlpQueryAsync } from '../../store/complianceSlice';

/**
 * AI Chatbot for Fire Code Compliance — the Violation Check screen's Q&A
 * panel. Same collapsible structure as the editor's AI Asset Placement chat,
 * but it only answers: questions map to a live FireCodeRule and, when the
 * layout currently breaks that rule, to this project's unresolved violations.
 *
 * The transcript is local and keyed to the project: switching projects starts
 * a new conversation. Every answer carries the enforced threshold and its
 * RA 9514 citation, so nothing here is generated from an unstated rule.
 */

const COMPACT_HEIGHT = 'min(300px, 45vh)';
const EXPANDED_HEIGHT = 'min(560px, 70vh)';

const SUGGESTIONS = [
  'What is the minimum aisle width?',
  'Pwede ba ang food station malapit sa exit?',
  'How far can a fire extinguisher be?',
  'What is the maximum travel distance to an exit?',
];

function IconSpark({ size = 15 }) {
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

export default function ComplianceChat({ projectId, open, onToggle, maximized, onToggleMaximize }) {
  const dispatch = useDispatch();
  const [messages, setMessages] = useState([]);   // { id, role, text }
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const nextId = useRef(1);
  const transcriptRef = useRef(null);

  /* A new project is a new conversation — the previous answers cited rules as
     they applied to a different layout. */
  useEffect(() => {
    setMessages([]);
    setInput('');
    setError('');
  }, [projectId]);

  /* Keep the newest exchange in view as the transcript grows. */
  useEffect(() => {
    const el = transcriptRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, open, maximized]);

  const send = async (text) => {
    const question = (text ?? input).trim();
    if (!question || loading) return;
    setInput('');
    setError('');
    // Recent turns give follow-ups their referent ("and travel distance?").
    // Capped like the backend's own HISTORY_TURNS so a long chat costs no
    // more per question than a short one.
    const history = messages.slice(-4).map((message) => ({
      role: message.role,
      content: message.text,
    }));
    setMessages((list) => [...list, { id: nextId.current++, role: 'user', text: question }]);
    setLoading(true);
    try {
      const res = await dispatch(nlpQueryAsync({
        projId: Number(projectId), query: question, history,
      })).unwrap();
      setMessages((list) => [...list, {
        id: nextId.current++,
        role: 'assistant',
        text: res.response,
        source: res.answerSource,
        citations: res.citations,
      }]);
    } catch (err) {
      setError(typeof err === 'string' && err
        ? err
        : 'Could not reach the rule engine. Check the backend and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-venflo-border rounded-xl p-4">
      <div className="flex items-center gap-1">
        <button
          onClick={onToggle}
          aria-expanded={open}
          aria-controls="compliance-chat-region"
          className={`flex-1 min-w-0 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
            open ? 'bg-venflo-navy-tint' : 'hover:bg-[#F7F8FC]'
          }`}
        >
          <span className="text-venflo-blue flex-shrink-0"><IconSpark /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-[12.5px] font-bold text-venflo-text">AI Chatbot for Fire Code Compliance</span>
            <span className="block text-[10.5px] text-venflo-text-soft leading-snug">
              Ask about RA 9514 — answers cite the live rules
            </span>
          </span>
          <span className={`text-venflo-text-soft flex-shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}>
            <IconChevron />
          </span>
        </button>
        {open && onToggleMaximize && (
          <button
            onClick={onToggleMaximize}
            title={maximized ? 'Restore to compact' : 'Expand the transcript'}
            aria-label={maximized ? 'Restore to compact' : 'Expand the transcript'}
            className="h-6 w-6 flex-shrink-0 rounded flex items-center justify-center text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue">
            {maximized ? <IconCollapse /> : <IconExpand />}
          </button>
        )}
      </div>

      {/* Height reveal: grid-template-rows 0fr -> 1fr animates to the content's
          natural height without measuring it. `inert` keeps the collapsed
          transcript out of the tab order and the accessibility tree. */}
      <div id="compliance-chat-region" inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}>
        <div className="overflow-hidden min-h-0">
          <div className="flex flex-col pt-2 min-h-0">
            {error && (
              <div role="alert" className="mb-2 rounded-lg border border-red-200 bg-venflo-red-tint px-2.5 py-1.5 text-[11px] text-venflo-red">
                {error}
              </div>
            )}

            <div ref={transcriptRef}
              className="overflow-y-auto pr-1 space-y-2"
              style={{ maxHeight: maximized ? EXPANDED_HEIGHT : COMPACT_HEIGHT }}
              aria-live="polite">
              {messages.length === 0 && !loading && (
                <div className="text-[11.5px] text-venflo-text-soft bg-venflo-bg rounded-lg p-3 leading-relaxed">
                  Ask about a rule or about this layout — for example, why a violation was flagged.
                  Every answer quotes the threshold and citation the rule engine enforces.
                </div>
              )}
              {messages.map((message) => (
                message.role === 'user' ? (
                  <div key={message.id}
                    className="ml-auto bg-venflo-blue text-white rounded-lg rounded-br-sm px-3 py-2 text-[12.5px] leading-relaxed max-w-[92%]">
                    {message.text}
                  </div>
                ) : (
                  <div key={message.id} className="mr-auto max-w-[92%]">
                    <div className="bg-venflo-bg text-venflo-text rounded-lg rounded-bl-sm px-3 py-2 text-[12.5px] leading-relaxed">
                      {message.text}
                    </div>
                    <div className="mt-1 text-[10px] font-semibold text-venflo-text-soft">
                      {message.source === 'gemini'
                        ? '✦ AI-phrased from the rule engine + knowledge base'
                        : 'Answered from the live rule engine'}
                    </div>
                    {message.citations?.length > 0 && (
                      <div className="mt-0.5 text-[10px] text-venflo-text-soft">
                        {message.citations
                          .map((citation) => `${citation.title}${citation.section ? ` · ${citation.section}` : ''}`)
                          .join('  |  ')}
                      </div>
                    )}
                  </div>
                )
              ))}
              {loading && (
                <div className="mr-auto bg-venflo-bg text-venflo-text-soft rounded-lg rounded-bl-sm px-3 py-2 text-[12px]">
                  Checking the rules and knowledge base…
                </div>
              )}
              {messages.length === 0 && !loading && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {SUGGESTIONS.map((suggestion) => (
                    <button key={suggestion} onClick={() => send(suggestion)}
                      className="text-[10.5px] font-semibold text-venflo-blue bg-venflo-navy-tint rounded-full px-2.5 py-1 hover:bg-venflo-blue-tint transition-colors">
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2 mt-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
                placeholder='e.g. "Why is my aisle width failing?"'
                className="flex-1 border border-venflo-border rounded-lg px-2.5 py-[9px] text-[12.5px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue"
              />
              <button onClick={() => send()} disabled={loading || !input.trim()}
                className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold hover:bg-venflo-blue-light disabled:opacity-60">
                {loading ? '…' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
