# Asset Panel AI Chat — Design

**Date:** 2026-09-28
**Status:** Approved
**Branch:** `feat/asset-placement-ai-chat` (worktree)

## Problem

The Layout Editor's Asset tab is where planners place assets, but the only AI entry point is the floating Layout Assistant launcher, which is separate from the placement surface and easy to miss. The goal is an AI chat for asset placement embedded in the Asset section itself, capable of placing one or more assets via natural language.

## Requirements (as approved)

1. A button at the top of the Asset tab expands with animation and opens a chat box below it.
2. The chat is the full Layout Assistant conversation: user/assistant bubbles, per-change Undo, compliance score chips, starter prompts, and the parser-disclosure badge.
3. A maximize affordance ("notch") on the chat lets it consume all of the Asset section's space; restoring returns it to a compact height.
4. Free-tier planners see the button; expanding reveals the locked panel with the "Upgrade to Premium" CTA, and no assistant API call is made.
5. The inline chat becomes the editor's only assistant — the floating panel stands down on the editor route while continuing to serve Compliance, Simulation, and Flow Analytics.
6. The chat keeps the "here" targeting workflow: arm the picker, click the plan, then say "add 4 chairs here".
7. Reuse the existing assistant engine end-to-end (`assistantChatAsync` / `assistantUndoAsync`, Gemini + pattern parser + heuristic solver + rule engine). No backend changes.

## Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Relationship to existing assistant | Same backend/chat component, inline copy; floating panel hidden on editor | One engine, one set of guarantees; no duplicated chat logic |
| Chat content | Compact full conversation via `LayoutAssistant` | Preserves undo, history context for follow-ups, score feedback |
| Free tier | Visible + locked with upgrade CTA | Consistent with the floating assistant and other premium controls |
| Targeting | Keep "here" picker | Canvas crosshair and click handling already exist in the editor |
| Animation | CSS `grid-template-rows: 0fr → 1fr` + opacity for reveal; catalog row collapse drives maximize growth | No animation library exists; respects `prefers-reduced-motion` |
| State | Open/maximized are component-local; transcript stays local to `LayoutAssistant` | Matches documented design in `assistantSlice.js` |

## Architecture

- **`AssetPlacementChat.jsx` (new):** toggle button, animated reveal, maximize control, target picker, and one-time premium-only `assistantApi.context(projectId, 'layout')` fetch for suggestions/parser badge. Renders `<LayoutAssistant compact ...>`.
- **`LayoutAssistant.jsx` (modified):** gains `compact` (tightens header, shortens parser badge label, keeps full disclosure in the tooltip) and `headerActions` (hosts the maximize/restore button). Behavior otherwise unchanged for existing callers (`FloatingAssistant`, `ReviewConfirm`).
- **`LayoutEditor.jsx` (modified):** Asset tab becomes a non-scrolling flex column: chat block, then a collapsible catalog (search + category grid). The catalog's row collapses when the chat is maximized, which animates the chat's growth to fill the panel. Assistant turns continue to reconcile through the existing `turnSeq`/`lastTurn` effect.
- **`FloatingAssistant.jsx` (modified):** `active` excludes `screen === 'layout'`, so the launcher/card stand down on the editor only. The card remains mounted (hidden) so its conversation survives travel between other screens.

## Data Flow

1. Planner types in the inline composer → `LayoutAssistant.send` → `assistantChatAsync({ projectId, message, history, focus, previous, screen: 'layout' })`.
2. Backend parses intent, runs the solver, writes placements, returns reply + placements + score + undo.
3. `projectSlice` matcher replaces the project's placements wholesale; `assistantSlice` bumps `turnSeq`.
4. `LayoutEditor`'s `turnSeq` effect reconciles selection, undo stacks, room changes, and pick mode.
5. Per-message Undo dispatches `assistantUndoAsync`; the same reconciliation path applies.

## Known Limitation (accepted)

The inline transcript is local to the editor; leaving and returning starts a fresh transcript. Layout changes persist server-side. The floating assistant retains its own transcript for other screens. Hoisting transcript state into Redux was rejected for v1 because it conflicts with the documented conversation design in `assistantSlice.js`.

## Verification

No test framework exists in `venflo-web`; none is added. Each task is verified with `npm run lint` and `npm run build`, plus a manual browser pass at the end (premium and free seeded accounts, per `RUN.txt`).
