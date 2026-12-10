import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { nlpQueryAsync, fetchArticles } from '../../store/complianceSlice';
import { citationHref } from '../kb/citationTarget';
import aiFireCodeBot from '../../assets/layoutAIbot.svg';

/**
 * AI Chatbot for Fire Code Compliance — the Violation Check screen's Q&A
 * panel. Same collapsible structure as the editor's AI Asset Placement chat,
 * Answers questions from this project's current checks and applicable rules.
 *
 * The transcript is local and keyed to the project: switching projects starts
 * a new conversation. Supporting rules and check details stay in Sources.
 */



const SUGGESTIONS = [
  'Why was my layout flagged?',
  'How are my exits checked?',
  'Pwede ba ang food station malapit sa exit?',
];

function followUps(question) {
  if (/aisle|lapad|corridor/i.test(question)) return ['How can I fix the aisle?', 'What about the exits?'];
  if (/exit|labasan|door/i.test(question)) return [
    /\b(left|right|top|bottom|north|south|east|west|first)\b/i.test(question)
      ? 'What about the other exit?' : 'Which exits are flagged?',
    'How is exit clearance checked?',
  ];
  return ['What should I check next?', 'How are the aisles checked?'];
}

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

export default function ComplianceChat({ projectId, open, onToggle, maximized, onToggleMaximize, locked = false }) {
  const dispatch = useDispatch();
  // The loaded reference set turns a citation's ids into the article the
  // Fire Code library can scroll to. Empty until that page is visited, in
  // which case the citation falls back to its plain title.
  const kbArticles = useSelector((s) => s.compliance?.kbArticles ?? []);
  const [messages, setMessages] = useState([]);   // { id, role, text }
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [failedQuestion, setFailedQuestion] = useState('');
  const [suggestionsVisible, setSuggestionsVisible] = useState(true);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const nextId = useRef(1);
  const transcriptRef = useRef(null);
  const pendingRef = useRef(false);
  const requestIdRef = useRef(0);
  const projectRef = useRef(projectId);

  /* A new project is a new conversation — the previous answers cited rules as
     they applied to a different layout. */
  useEffect(() => {
    projectRef.current = projectId;
    requestIdRef.current += 1;
    pendingRef.current = false;
    setLoading(false);
    setMessages([]);
    setInput('');
    setError('');
    setFailedQuestion('');
    setSuggestionsVisible(true);
    setSuggestionsDismissed(false);
  }, [projectId]);

  /* Keep the newest exchange in view as the transcript grows. */
  useEffect(() => {
    const el = transcriptRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, open, maximized]);

  /* Sources here are links into the reference library. Loading the articles
     once lets a citation open its exact provision even when the planner has
     not visited that page yet; a failure just leaves the plain list link. */
  useEffect(() => {
    if (open && kbArticles.length === 0) dispatch(fetchArticles());
  }, [open, kbArticles.length, dispatch]);

  const send = async (text, retry = false) => {
    const question = (text ?? input).trim();
    if (!question || pendingRef.current || locked) return;
    pendingRef.current = true;
    const requestId = ++requestIdRef.current;
    const sentProject = projectId;
    setInput('');
    setError('');
    setFailedQuestion('');
    setSuggestionsVisible(false);
    // Recent turns give follow-ups their referent ("and travel distance?").
    // Capped like the backend's own HISTORY_TURNS so a long chat costs no
    // more per question than a short one.
    const priorMessages = retry ? messages.slice(0, -1) : messages;
    const history = priorMessages.slice(-4).map((message) => ({
      role: message.role,
      content: message.text,
    }));
    if (!retry) setMessages((list) => [...list, { id: nextId.current++, role: 'user', text: question }]);
    setLoading(true);
    try {
      const res = await dispatch(nlpQueryAsync({
        projId: Number(projectId), query: question, history,
      })).unwrap();
      if (projectRef.current !== sentProject || requestIdRef.current !== requestId) return;
      setMessages((list) => [...list, {
        id: nextId.current++,
        role: 'assistant',
        text: res.response,
        source: res.answerSource,
        citations: res.citations,
        checkedMeasurements: res.checkedMeasurements,
        followUps: res.followUps || [],
      }]);
      setSuggestionsVisible(!suggestionsDismissed);
    } catch (err) {
      if (projectRef.current !== sentProject || requestIdRef.current !== requestId) return;
      setFailedQuestion(question);
      setError(typeof err === 'string' && err
        ? err
        : 'The check could not answer this question. Try again.');
    } finally {
      if (requestIdRef.current === requestId) {
        pendingRef.current = false;
        setLoading(false);
      }
    }
  };

  return (
    <div className={open
      ? `flex w-[min(400px,calc(100vw-2.5rem))] ${maximized ? 'h-[min(760px,calc(100dvh-2.5rem))]' : 'h-[min(600px,calc(100dvh-2.5rem))]'} min-w-0 flex-col overflow-hidden rounded-2xl border border-venflo-border bg-white p-3 sm:p-4 shadow-[0_18px_50px_rgba(24,42,84,0.22)]`
      : 'w-fit ml-auto'}>
      {!open ? (
        <button type="button" onClick={onToggle} aria-label="AI Chatbot for Fire Code Compliance" aria-expanded="false"
          className="block cursor-grab active:cursor-grabbing rounded-[24px] transition-transform hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue motion-reduce:transition-none">
          <img
            src={aiFireCodeBot}
            alt=""
            draggable={false}
            className="h-32 w-32 object-contain select-none"
            style={{ filter: 'drop-shadow(0 14px 26px color-mix(in srgb, var(--color-venflo-blue) 38%, transparent))' }}
          />
        </button>
      ) : <div className="flex items-center gap-1">
        <button
          onClick={onToggle}
          aria-label="AI Chatbot for Fire Code Compliance"
          aria-expanded={open}
          aria-controls="compliance-chat-region"
          className={`flex-1 min-w-0 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue ${
            open ? 'bg-venflo-navy-tint' : 'hover:bg-[#F7F8FC]'
          }`}
        >
          <span className="text-venflo-blue flex-shrink-0"><IconSpark /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-[12.5px] font-bold text-venflo-text">Ask about this check</span>
            <span className="block text-[10.5px] text-venflo-text-soft leading-snug">
              Answers from this layout and its rules
            </span>
          </span>
          <span className={`text-venflo-text-soft flex-shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}>
            <IconChevron />
          </span>
        </button>
        {open && messages.length > 0 && !locked && (
          <button
            type="button"
            onClick={() => {
              requestIdRef.current += 1;
              pendingRef.current = false;
              setLoading(false);
              setMessages([]);
              setError('');
              setFailedQuestion('');
              setSuggestionsVisible(true);
              setSuggestionsDismissed(false);
            }}
            title="Start a new conversation"
            aria-label="New chat"
            className="h-8 px-2 flex-shrink-0 rounded text-[11px] font-semibold text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue focus-visible:outline-2 focus-visible:outline-venflo-blue"
          >
            New chat
          </button>
        )}
        {open && onToggleMaximize && (
          <button
            onClick={onToggleMaximize}
            title={maximized ? 'Restore to compact' : 'Expand the transcript'}
            aria-label={maximized ? 'Restore to compact' : 'Expand the transcript'}
            className="h-8 w-8 flex-shrink-0 rounded flex items-center justify-center text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue focus-visible:outline-2 focus-visible:outline-venflo-blue">
            {maximized ? <IconCollapse /> : <IconExpand />}
          </button>
        )}
        <button type="button" onClick={onToggle} aria-label="Close assistant"
          className="h-8 w-8 flex-shrink-0 rounded text-[16px] text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue focus-visible:outline-2 focus-visible:outline-venflo-blue">×</button>
      </div>}

      {open && <div id="compliance-chat-region" className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 flex-col pt-3">
            <div ref={transcriptRef}
              className="min-h-0 min-w-0 flex-1 overflow-y-auto pr-1 space-y-3"
              role="log" aria-label="Compliance conversation" aria-live="polite" aria-relevant="additions text">
              {messages.length === 0 && !loading && (
                <div className="space-y-3">
                  <div className="text-[13px] text-venflo-text-soft bg-venflo-bg rounded-lg p-3 leading-relaxed">
                    Ask me about a flagged finding, an exit, or a fire code rule. I’ll use this project’s current check.
                  </div>
                  {locked && (
                    <div className="rounded-lg border border-venflo-blue/20 bg-white p-3 text-center">
                      <div className="mb-1.5 text-[20px] leading-none">🔒</div>
                      <p className="text-[12px] font-bold text-venflo-text">A Premium feature</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-venflo-text-soft">
                        Upgrade to ask the Fire Code Compliance assistant questions about your layout.
                      </p>
                      <Link to="/planner/settings/account"
                        className="mt-3 inline-block rounded-lg bg-venflo-accent px-4 py-2 text-[12px] font-bold text-venflo-blue-dark transition-colors hover:bg-venflo-accent-light">
                        Upgrade to Premium
                      </Link>
                    </div>
                  )}
                </div>
              )}
              {messages.map((message) => (
                message.role === 'user' ? (
                  <div key={message.id}
                    className="ml-auto w-fit bg-venflo-blue text-white rounded-xl rounded-br-sm px-3 py-2.5 text-[13px] leading-relaxed max-w-[94%] whitespace-pre-wrap break-words">
                    {message.text}
                  </div>
                ) : (
                  <div key={message.id} className="mr-auto min-w-0 max-w-[96%]">
                    <div className="bg-venflo-bg text-venflo-text rounded-xl rounded-bl-sm px-3 py-2.5 text-[13px] leading-[1.55] whitespace-pre-wrap break-words">
                      {message.text}
                    </div>
                    <details className="mt-1.5 text-[11px] text-venflo-text-soft group">
                      <summary className="cursor-pointer rounded px-1 py-1 font-semibold text-venflo-blue focus-visible:outline-2 focus-visible:outline-venflo-blue">Sources / How this was checked</summary>
                      <div className="mt-1 rounded-lg border border-venflo-border bg-white p-2.5 space-y-2 leading-relaxed">
                        {message.citations?.length ? message.citations.map((citation, index) => {
                          // Opens the cited provision itself (the library reads
                          // ?article=), so a matching rule is one click away.
                          const href = citationHref(citation, kbArticles);
                          return (
                            <div key={`${citation.title}-${index}`}>
                              <Link
                                to={href}
                                title={`Open ${citation.section || citation.title} in Fire Code References`}
                                className="font-semibold text-venflo-text hover:text-venflo-blue hover:underline rounded focus-visible:outline-2 focus-visible:outline-venflo-blue"
                              >
                                {citation.title}
                                {citation.section && <span className="font-normal text-venflo-text-soft"> · {citation.section}</span>}
                                <span aria-hidden="true"> ↗</span>
                              </Link>
                              {citation.value != null && <div>Configured threshold: {citation.value} {citation.unit || ''}</div>}
                            </div>
                          );
                        }) : <div>No specific rule citation applies to this reply.</div>}
                        {message.checkedMeasurements?.map((measurement, index) => <div key={index}>Checked: {measurement}</div>)}
                        <div>Preliminary layout assessment; site details may need verification.</div>
                      </div>
                    </details>
                  </div>
                )
              ))}
              {loading && (
                <div role="status" className="mr-auto bg-venflo-bg text-venflo-text-soft rounded-xl rounded-bl-sm px-3 py-2.5 text-[12px]">
                  <span className="inline-block motion-safe:animate-pulse" aria-hidden="true">✦ </span>Checking the layout and rules…
                </div>
              )}
              {error && <div role="alert" className="rounded-lg border border-red-200 bg-venflo-red-tint p-2.5 text-[12px] text-venflo-red">
                <div>{error}</div>
                <button type="button" onClick={() => send(failedQuestion, true)} className="mt-1 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-venflo-blue">Retry</button>
              </div>}
              {suggestionsVisible && !loading && !error && !locked && (
                <div className="pt-1">
                  <div className="flex items-center justify-between gap-2 mb-2 text-[11px] text-venflo-text-soft">
                    <span>{messages.length ? 'You could ask' : 'Try asking'}</span>
                    <button type="button" onClick={() => { setSuggestionsVisible(false); setSuggestionsDismissed(true); }} className="rounded px-1 underline focus-visible:outline-2 focus-visible:outline-venflo-blue">Dismiss suggestions</button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                  {(messages.length
                    ? (messages.at(-1)?.followUps?.length ? messages.at(-1).followUps : followUps(messages.at(-2)?.text || ''))
                    : SUGGESTIONS
                  ).map((suggestion) => (
                    <button key={suggestion} onClick={() => send(suggestion)}
                      className="text-[11px] font-semibold text-venflo-blue bg-venflo-navy-tint rounded-full px-2.5 py-1.5 hover:bg-venflo-blue-tint focus-visible:outline-2 focus-visible:outline-venflo-blue">
                      {suggestion}
                    </button>
                  ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2 mt-3 border-t border-venflo-border pt-3">
              <input
                type="text"
                aria-label="Ask about fire code or this layout"
                disabled={locked}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
                placeholder={locked ? 'Upgrade to Premium to chat' : 'e.g. "Why is my aisle width failing?"'}
                className="min-w-0 flex-1 border border-venflo-border rounded-lg px-2.5 py-[10px] text-[13px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue disabled:bg-venflo-gray-100 disabled:cursor-not-allowed"
              />
              <button onClick={() => send()} disabled={locked || loading || !input.trim()}
                className="min-h-10 bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold hover:bg-venflo-blue-light disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">
                Send
              </button>
            </div>
            <p className="mt-1.5 text-[10.5px] text-venflo-text-soft">
              AI can make mistakes and may not be 100% accurate — verify all fire-code details against official RA 9514 rules.
            </p>
          </div>
        </div>
      </div>}
    </div>
  );
}
