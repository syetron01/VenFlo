# Asset Panel AI Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an animated AI chat for asset placement to the Layout Editor's Asset section, becoming the editor's only assistant, reusing the existing Layout Assistant engine.

**Architecture:** A new `AssetPlacementChat` component renders a toggle button + compact `LayoutAssistant` in the Asset tab, with a maximize control that fills the panel. `LayoutAssistant` gains `compact`/`headerActions` props; `FloatingAssistant` stands down on the editor route. No backend changes — all chat goes through the existing `assistantChatAsync`/`assistantUndoAsync` thunks, and the editor's existing `turnSeq` reconciliation applies changes to the canvas.

**Tech Stack:** React 19, Redux Toolkit, Tailwind CSS v4, existing `LayoutAssistant`/`FloatingAssistant`, `assistantApi`.

## Global Constraints

- **Worktree root:** `D:\Development\VenFlo\.worktrees\asset-placement-ai-chat` (branch `feat/asset-placement-ai-chat`). All paths in this plan are relative to that root. Never edit files in the main checkout at `D:\Development\VenFlo`.
- **Commits:** Per-task commits in this worktree are explicitly approved by the human partner. Commit only the files the task touches. Do not push.
- No test framework exists in `venflo-web` (scripts: `dev`, `build`, `lint`, `preview`). Verify with `npm run lint`, `npm run build`, and manual browser checks. Do not add a test framework.
- No backend changes; reuse `/assistant/projects/:id/{context,chat,undo}` only.
- Tailwind v4 + `venflo-*` design tokens; inline SVG icons following existing file patterns.
- Respect `prefers-reduced-motion` (`motion-reduce:transition-none`).
- Free-tier users must see the button, a locked panel, and no `/assistant/` API call.
- Shell is Windows PowerShell 5.1; use the `workdir` parameter for commands, not `cd`.

## File Structure

| File | Responsibility |
|---|---|
| `venflo-web/src/features/canvas/AssetPlacementChat.jsx` | **Create.** Button, animated reveal, maximize control, target picker, context fetch. |
| `venflo-web/src/features/planner/LayoutAssistant.jsx` | **Modify.** Add `compact` + `headerActions` props (no behavior change for existing callers). |
| `venflo-web/src/features/canvas/LayoutEditor.jsx` | **Modify.** Asset tab restructure: chat + collapsible catalog; state for open/maximized. |
| `venflo-web/src/features/assistant/FloatingAssistant.jsx` | **Modify.** Exclude the editor screen; comment updates. |

---

### Task 0: Save design spec + plan document

**Status: COMPLETE** (done by the controller during setup).

**Files:**
- Created: `docs/superpowers/specs/2026-09-28-asset-placement-ai-chat-design.md`
- Created: `docs/superpowers/plans/2026-09-28-asset-placement-ai-chat.md`

---

### Task 1: `LayoutAssistant` compact mode + header slot

**Files:**
- Modify: `venflo-web/src/features/planner/LayoutAssistant.jsx:59-83` (props), `:172-193` (header)

**Interfaces:**
- Produces: `<LayoutAssistant compact={bool} headerActions={node} ... />` — existing callers (`FloatingAssistant.jsx:241`, `ReviewConfirm.jsx:338`) are unaffected (defaults `false`/`null`).

- [ ] **Step 1: Add props** after `onTurn,` (line 82):

```jsx
  // The Asset tab renders this panel at sidebar width, where the full header
  // wraps and eats the transcript. Compact drops the description, tightens
  // paddings and shortens the parser badge; nothing about behaviour changes.
  compact = false,
  // Extra header controls (the placement chat's maximise/restore toggle).
  headerActions = null,
```

- [ ] **Step 2: Header** — replace lines 173-193 with:

```jsx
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
```

- [ ] **Step 3: Verify:** run `npm run lint` and `npm run build` in `venflo-web`. Expected: pass. Confirm the floating assistant and Review docked panel render unchanged.

- [ ] **Step 4: Commit**

```bash
git add venflo-web/src/features/planner/LayoutAssistant.jsx
git commit -m "feat(assistant): add compact mode and header action slot to LayoutAssistant"
```

---

### Task 2: Create `AssetPlacementChat.jsx`

**Files:**
- Create: `venflo-web/src/features/canvas/AssetPlacementChat.jsx`

**Interfaces:**
- Consumes: `LayoutAssistant` (`compact`, `headerActions` from Task 1); `assistantApi.context(projectId, 'layout')`; `assistantSlice` actions `clearFocus`, `setPickMode`.
- Produces: `AssetPlacementChat({ projectId, locked, open, onToggle, maximized, onToggleMaximize })` — Task 3 renders it.

- [ ] **Step 1: Write the full component:**

```jsx
/**
 * The Layout Assistant, embedded in the Layout Editor's Asset tab.
 *
 * The Asset tab is where placement happens, so this is where the placement
 * chat belongs: a toggle that reveals a compact conversation below it, with a
 * maximise control that lets it take over the whole panel. It is the same
 * assistant as the floating panel — same command grammar, same solver, same
 * rule engine — so a placement made here lands on the canvas exactly as one
 * made from the floating panel would (the editor reconciles through turnSeq).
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

  /* Changing project abandons the context about the old one. */
  useEffect(() => {
    setCtx(null);
    setCtxError(null);
    setLoadedFor(null);
  }, [projectId]);

  /* Starter prompts and parsing mode, fetched the first time the panel is
     opened for a project. A free account never calls it — every assistant
     route answers 402 — the locked card is the only honest gate. */
  useEffect(() => {
    if (!open || locked || !projectId || loadedFor === projectId) return undefined;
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
      <div inert={!open} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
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
```

- [ ] **Step 2: Verify:** `npm run lint` and `npm run build` in `venflo-web`. Expected: pass.

- [ ] **Step 3: Commit**

```bash
git add venflo-web/src/features/canvas/AssetPlacementChat.jsx
git commit -m "feat(canvas): add embedded AssetPlacementChat for the Asset tab"
```

---

### Task 3: Integrate into the Layout Editor Asset tab

**Files:**
- Modify: `venflo-web/src/features/canvas/LayoutEditor.jsx:8` (import), `:75-76` (state), `:1121-1160` (Asset tab)

**Interfaces:**
- Consumes: `AssetPlacementChat` (Task 2).

- [ ] **Step 1: Import** after line 8:

```jsx
import AssetPlacementChat from './AssetPlacementChat';
```

- [ ] **Step 2: State** after `const [assetSearch, setAssetSearch] = useState('');` (line 76):

```jsx
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [aiChatMax, setAiChatMax] = useState(false);
```

- [ ] **Step 3: Replace the ASSET TAB block (lines 1121-1160)** with:

```jsx
          {/* ASSET TAB */}
          {rightTab === 'asset' && (
            <div className="p-4 flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* The editor's only assistant: the floating launcher stands
                  down on this screen (see FloatingAssistant). */}
              <AssetPlacementChat
                projectId={id}
                locked={isFree}
                open={aiChatOpen}
                onToggle={() => { setAiChatOpen((o) => !o); setAiChatMax(false); }}
                maximized={aiChatMax}
                onToggleMaximize={() => setAiChatMax((m) => !m)}
              />

              {/* The catalog yields the panel while the chat is maximised:
                  its row collapses so the chat's growth is animated, and
                  `inert` takes the hidden buttons out of the tab order. */}
              <div inert={aiChatOpen && aiChatMax} className={`grid min-h-0 transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
                aiChatOpen && aiChatMax ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100 flex-1'
              }`}>
                <div className="overflow-hidden min-h-0">
                  <div className="h-full overflow-y-auto pt-4">
                    <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Search Assets</p>
                    <div className="relative mb-4">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-venflo-text-soft"><IconSearch /></span>
                      <input type="text" value={assetSearch} onChange={(e) => setAssetSearch(e.target.value)}
                        className="w-full border border-venflo-border rounded-lg pl-8 pr-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue"
                        placeholder="Search furniture, structures…" />
                    </div>

                    {categories.map((cat) => (
                      <div key={cat} className="mb-4">
                        <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-3.5 mb-1.5">{cat}</p>
                        <div className="grid grid-cols-2 gap-2">
                          {standardAssets.filter((a) => a.Asset_Category === cat).map((asset) => (
                            <button key={asset.Asset_ID}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('application/venflo-asset', String(asset.Asset_ID));
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              /* Click still works as a keyboard-accessible fallback;
                                 it drops the asset in the centre of the room rather
                                 than at a random point. */
                              onClick={() => handleDropFromPalette(asset)}
                              title={`Drag ${asset.Asset_Name} onto the plan, or click to place it in the centre`}
                              className="border border-venflo-border rounded-lg p-2.5 flex flex-col items-center gap-1.5 cursor-grab active:cursor-grabbing text-center hover:border-venflo-blue hover:bg-venflo-navy-tint transition-colors"
                            >
                              <div className="w-[26px] h-[26px] rounded flex-shrink-0 flex items-center justify-center" style={{ backgroundColor: asset.Asset_Color + '20' }}>
                                <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: asset.Asset_Color }} />
                              </div>
                              <span className="text-[10.5px] font-semibold leading-tight text-venflo-text">{asset.Asset_Name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
```

- [ ] **Step 4: Verify:** `npm run lint` and `npm run build`. Then `npm run dev`, open a project's editor, Asset tab: button expands animated; catalog scrolls; no layout break from compact chat; maximize hides catalog.

- [ ] **Step 5: Commit**

```bash
git add venflo-web/src/features/canvas/LayoutEditor.jsx
git commit -m "feat(canvas): embed AI placement chat in the Asset tab"
```

---

### Task 4: Stand the floating assistant down on the editor

**Files:**
- Modify: `venflo-web/src/features/assistant/FloatingAssistant.jsx:5-13` (doc), `:31-40` (comment), `:90` (gate)
- Modify: `venflo-web/src/features/canvas/LayoutEditor.jsx:608-611` (stale toolbar comment)

- [ ] **Step 1: Change the gate** (line 90):

```jsx
  // The Layout Editor is served by the Asset-tab placement chat instead; the
  // floating panel stands down there so the editor has exactly one assistant.
  const active = Boolean(id && screen && screen !== 'layout' && !(isFree && screen === 'flow'));
```

- [ ] **Step 2: Update comments.** In the file header (lines 5-13), note the editor exception: the Asset tab hosts the inline chat; this panel serves Compliance, Simulation and Flow Analytics. In the `SCREENS` comment (31-39), add that `layout` is excluded because the editor hosts `AssetPlacementChat`.

- [ ] **Step 3: Update the stale toolbar comment** in `LayoutEditor.jsx:608-611` (it claims there is no assistant button):

```jsx
            {/* The assistant lives in the Asset tab's AI chat (AssetPlacementChat).
                The floating launcher stands down on this screen so the editor
                has exactly one assistant. */}
```

- [ ] **Step 4: Verify:** `npm run lint` + `npm run build`; in the browser confirm no floating launcher on the editor, but the floating panel still appears on Compliance/Simulation/Flow Analytics.

- [ ] **Step 5: Commit**

```bash
git add venflo-web/src/features/assistant/FloatingAssistant.jsx venflo-web/src/features/canvas/LayoutEditor.jsx
git commit -m "feat(assistant): float the assistant off the editor screen"
```

---

### Task 5: End-to-end verification

**Files:** none (verification only).

- [ ] Start backend (`RUN.txt`: `cd backend; .venv\Scripts\python -m uvicorn app.main:app --port 8000`) and web (`cd venflo-web; npm run dev`).
- [ ] Log in as `planner@venflo.com` (premium). Editor → Asset tab:
  - Button expands with animation; chevron rotates; collapse → reopen retains transcript.
  - Maximize fills the panel, catalog hidden; restore returns to compact.
  - "add 4 chairs near the entrance" → placements appear on canvas; reply shows placements detail, score chip, Undo; Undo reverts.
  - "Pick a point on the plan" → arm; canvas click sets the target chip; "add a table here" places at the point; Esc cancels arming.
- [ ] Log in as `free@venflo.com`: button visible; expanding shows the 🔒 upgrade card; composer disabled; devtools shows no `/assistant/` requests.
- [ ] Navigate editor → Compliance → editor: floating launcher appears only on Compliance; inline transcript resets on return (accepted limitation).
- [ ] Run `npm run lint` and `npm run build` one final time.
- [ ] Report results (no commit; this task produces an evidence report).

### Task 6: Final-review fixes (picker disarm, mounted chat, context dedupe)

**Status:** Added after the final whole-branch review. Supersedes parts of Task 3: the Asset tab is no longer conditionally unmounted, and the collapse predicate is centralized.

**Files:**
- Modify: `venflo-web/src/features/canvas/LayoutEditor.jsx`
- Modify: `venflo-web/src/features/canvas/AssetPlacementChat.jsx`
- Modify: `docs/superpowers/specs/2026-09-28-asset-placement-ai-chat-design.md`

- [ ] **Step 1: `LayoutEditor.jsx` — keep the Asset tab mounted.** Replace:

```jsx
          {/* ASSET TAB */}
          {rightTab === 'asset' && (
            <div className="p-4 flex-1 flex flex-col min-h-0 overflow-hidden">
```

with:

```jsx
          {/* ASSET TAB — always mounted, hidden while the other tabs are
              active. The placement chat's transcript and per-message Undo live
              in its own state, so unmounting on a routine trip to Properties
              would silently discard them; `hidden` (display:none) removes the
              tab from layout, focus and the accessibility tree. */}
          <div className={`${rightTab === 'asset' ? 'flex' : 'hidden'} p-4 flex-1 flex flex-col min-h-0 overflow-hidden`}>
```

And replace the block's closing (the `</div>` + `)}` immediately before `{/* PROPERTIES TAB */}`) with a single `</div>`.

- [ ] **Step 2: `LayoutEditor.jsx` — derive `chatExpanded` once.** After the `aiChatMax` state line:

```jsx
  // The chat is "expanded" when open and maximised; the catalog collapses on
  // the same predicate, so derive it once here rather than in two places.
  const chatExpanded = aiChatOpen && aiChatMax;
```

- [ ] **Step 3: `LayoutEditor.jsx` — disarm on close and on tab change.** Replace the `onToggle` prop:

```jsx
                onToggle={() => {
                  // Closing disarms the picker for the same reason the shared
                  // slice disarms on close/minimise: an armed crosshair with no
                  // visible chat to explain it is a trap.
                  if (aiChatOpen) dispatch(setPickMode(false));
                  setAiChatOpen(!aiChatOpen);
                  setAiChatMax(false);
                }}
```

Add after the state block:

```jsx
  /* Leaving the Asset tab also disarms the picker — the chat goes out of
     sight, so the crosshair would have nothing explaining it. The transcript
     survives because AssetPlacementChat stays mounted while hidden. */
  useEffect(() => {
    if (rightTab !== 'asset') dispatch(setPickMode(false));
  }, [rightTab, dispatch]);
```

Then replace both `aiChatOpen && aiChatMax` uses in the catalog wrapper with `chatExpanded` (`inert={chatExpanded}` and the ternary).

- [ ] **Step 4: `AssetPlacementChat.jsx` — one context request per project.** Replace the reset effect and fetch effect with:

```jsx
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
```

- [ ] **Step 5: `AssetPlacementChat.jsx` — link the toggle to the revealed region.** Add `aria-controls="asset-placement-chat-region"` to the toggle button, and `id="asset-placement-chat-region"` to the height-reveal grid wrapper.

- [ ] **Step 6: `LayoutEditor.jsx` — refresh the stale Escape comment.** Replace the comment above `handleStagePick`:

```jsx
  /* Escape-to-disarm is owned by FloatingAssistant, which stays mounted in the
     planner shell even while it stands down on this screen. The inline Asset
     chat arms the same shared pick mode, so the key works wherever the planner
     is looking. */
```

- [ ] **Step 7: Spec Known Limitation.** In `docs/superpowers/specs/2026-09-28-asset-placement-ai-chat-design.md`, replace the Known Limitation paragraph with:

```
The inline transcript is local to the editor. It survives tab switches within the editor — AssetPlacementChat stays mounted (hidden) while Properties or Venue is active — but leaving the editor and returning starts a fresh transcript. Layout changes persist server-side. The floating assistant retains its own transcript for other screens.
```

- [ ] **Step 8: Verify and commit.** Run `npm run lint` and `npm run build` in `venflo-web` (both exit 0, no new warnings in the two files). Commit:

```bash
git add venflo-web/src/features/canvas/LayoutEditor.jsx venflo-web/src/features/canvas/AssetPlacementChat.jsx
git commit -m "fix(canvas): harden placement chat lifecycle per final review"
git add docs/superpowers/specs/2026-09-28-asset-placement-ai-chat-design.md
git commit -m "docs: record tab-switch transcript behavior in the spec"
```

---

## Notes

- No placeholders remain; all code is final and consistent across tasks (`AssetPlacementChat` props match Task 3 usage; `LayoutAssistant` props are defined in Task 1 before use in Task 2).
- Spec coverage: button + animation (Task 2-3), full conversation + maximize notch (Task 1-2), premium lock with CTA (Tasks 2-3), replace floating on editor (Task 4), "here" targeting (Task 2), reuse existing engine (Task 2), verification (Task 5).
