# VenFlo Mobile Phase 2 — Floor Plan & Compliance Suite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver mobile features 14–23: floor-plan viewing with interactive canvas controls and asset properties, real-time compliance auditing with violation explanations, clearance validation, egress tracing, the fire-code chatbot, the AI auto-fix solver, and the BFP audit PDF export (with native share).

**Architecture:** Extend `FloorPlanCanvas` with travel-trace/selection/dimming/label layers; add imperative zoom controls to `PinchZoomView`; turn `ComplianceReportScreen` into a self-contained auditing surface (mini plan canvas + score + checks + violations + actions) plus two feature components: `AutoResolveSheet` (preview/apply/undo) and `ComplianceChat` (NLP query). Add an authenticated binary download helper (`expo/fetch` + `expo-file-system` + `expo-sharing`) for the BFP PDF.

**Tech Stack:** Expo SDK 57, `react-native-svg`, `react-native-reanimated`, `expo-file-system` (new `File`/`Paths` API), `expo-sharing`.

## Global Constraints

- Do NOT modify `backend/`, `venflo-web/`, or `venflo_knowledge_base/`.
- TypeScript strict; 2-space indent, single quotes, semicolons; no emoji glyphs; icons only from `src/components/icons/Icons.tsx`.
- Accent UI via `useTheme()`; fixed neutrals/semantics via `venflo-*` classes; dates via `src/utils/datetime.ts`.
- Numbers are metres; render `—` (never 0) for null scores/measures.
- Premium (`User_Tier !== 'premium'`): auto-fix, BFP audit, heatmap stay locked with `PremiumLock` copy.
- Verification per task: `npx tsc --noEmit --noUnusedLocals`; phase end: `npx expo export --platform android`.
- Commits deferred until explicitly requested.

## Backend contracts (verbatim)

- `POST /compliance/projects/{id}/check` → `{ violations, summary }`; `summary` adds `max_occupant_load`, `load_factor`, `obstructions`, `travel_trace: { from:[x,y], to:[x,y], path:[[x,y],…], distance, max_allowed } | null`.
- `POST /compliance/projects/{id}/nlp-query` body `{ query }` → `{ query, response }`.
- `POST /compliance/projects/{id}/auto-resolve/preview` body `{ include?: string[] }` → `{ current_score, projected_score, reaches_full_compliance, max_achievable_score, full_compliance_possible, actions, selected, default_selected, unplaceable, resolved_rules, remaining_rules }`; action = `{ id, kind: 'move_placement'|'add_placement'|'set_door_width'|'add_door'|'move_door'|'set_occupancy', tier: 'layout'|'venue'|'event', rules: string[], label, from?, to?, distance?, asserts?, … }`.
- `POST …/auto-resolve/apply` body `{ include: string[] }` → `{ applied, undo, summary, plan }`; `POST …/auto-resolve/undo` body `{ undo }` → `{ summary }`; both premium (402).
- `GET /compliance/projects/{id}/audit` → `application/pdf` attachment (premium).

---

### Task 1: Compliance API surface, types, download helper

**Files:**
- Modify: `src/api/types.ts`, `src/api/endpoints.ts`, `src/api/client.ts`, `src/store/complianceSlice.ts`
- Modify: `package.json` (deps)

**Interfaces:**
- `TravelTrace`, `AutoResolveAction`, `AutoResolvePlan`, `AutoResolveApplyResult`, `NlpQueryResult` types.
- `complianceApi.nlpQuery(projId, query)`, `.previewAutoResolve(projId, include?)`, `.applyAutoResolve(projId, include)`, `.undoAutoResolve(projId, undo)`.
- `complianceApi.downloadAudit(projId, fallbackName)` → local `file://` URI via `downloadToCache(path, filename, mime)` in `client.ts` (`expo/fetch` → `File.write(await res.bytes())`).
- `complianceSlice` reducer `setCheckSummary({ projId, summary })`.

- [ ] **Step 1: Install deps** — `npx expo install expo-file-system expo-sharing`.
- [ ] **Step 2: Add types** — extend `ComplianceCheckSummary` (fields above) and add the auto-resolve/nlp types exactly as in the contracts section.
- [ ] **Step 3: `downloadToCache`** — authenticated GET with `fetch` from `expo/fetch`; write bytes to `new File(Paths.cache, filename)`; sanitize filename; return `file.uri`.
- [ ] **Step 4: Endpoints + slice reducer.**
- [ ] **Step 5: Verify** `npx tsc --noEmit --noUnusedLocals`.

---

### Task 2: FloorPlanCanvas layers

**Files:**
- Modify: `src/screens/floorplan/FloorPlanCanvas.tsx`

**Interfaces:**
- `CanvasViolation` gains `dimmed?: boolean`, `ruleMetric?: string | null`.
- New props: `travelTrace?: TravelTrace | null`, `selectedViolationId?: number | null`, `showLabels?: boolean` (default true). Existing props unchanged.
- Render order: heatmap → travel-trace (under walls) → walls → doors → windows → placements → violation pins (dimmed at `opacity={0.25}`; selected gets a white ring + accent stroke).

- [ ] **Step 1: Add trace rendering** — `Polyline` (dashed `#1A2B6D`), start circle `#1E8E5A`, end circle `#D33B3B`, distance label `"{distance}m / max {max_allowed}m"` at the end point.
- [ ] **Step 2: Dimming + selection + label toggle.**
- [ ] **Step 3: Verify** tsc.

---

### Task 3: PinchZoomView zoom controls

**Files:**
- Modify: `src/screens/floorplan/PinchZoomView.tsx`

**Interfaces:**
- `export interface PinchZoomHandle { zoomIn(): void; zoomOut(): void; reset(): void }`; component wrapped in `forwardRef<PinchZoomHandle, PinchZoomViewProps>`; `zoomIn/zoomOut` change scale by ×1.35 clamped [0.5, 4] with `withTiming`, keeping `savedScale` in sync; `reset()` restores the double-tap behavior.

- [ ] **Step 1: Implement handle, refactor double-tap reset into a shared function.**
- [ ] **Step 2: Verify** tsc.

---

### Task 4: Floor plan viewer upgrade (features 14, 15, 16, 18 partial)

**Files:**
- Modify: `src/screens/floorplan/FloorPlanViewerScreen.tsx`
- Modify: `src/api/types.ts` (`AssetOut` + `Asset_BehaviorRules?: string | null; Asset_Constraints?: string | null`)

**Interfaces:**
- Toolbar row (under `WorkflowRail`): `IconButton`s — zoom out, zoom in, fit (reset), layers. Layers opens a modal sheet with switches: Heatmap (premium), Violations, Labels; plus heat-ramp legend and run timestamp when heatmap on.
- Asset sheet (`selectedPlacement`): name, category, `w × h m`, area `m²`, rotation `°`, position `(x, y) m`, seats parsed from `Asset_BehaviorRules` JSON (`seats`/`seat_count`), PRO badge when `Asset_IsPro`.
- Violation sheet: severity, description, rule section + title, threshold (`Frcode_Value Unit`, operator), "Open compliance report" button navigating to `ComplianceReport`.
- Hint pill "Pinch to zoom · tap an item" overlaid on first render only (local state).

- [ ] **Step 1: Implement toolbar + layers sheet + legend.**
- [ ] **Step 2: Implement richer asset/violation sheets with `AppText`.**
- [ ] **Step 3: Verify** tsc + bundle.

---

### Task 5: Compliance report rebuild (features 17, 18, 20, 21, 22, 23)

**Files:**
- Rewrite: `src/screens/compliance/ComplianceReportScreen.tsx`
- Create: `src/screens/compliance/ComplianceChat.tsx`
- Create: `src/screens/compliance/AutoResolveSheet.tsx`

**Interfaces:**
- Screen state: `focusMode: 'clearance' | null`, `trace: TravelTrace | null`, `selectedViolationId`, `actionBusy`, `banner`.
- Auto-run: on mount, `runCheck` when `!lastCheck`, then `fetchViolations`; Re-check button re-runs.
- Clearance validation: `runCheck` (fresh payload) → `focusMode = 'clearance'`; pins whose rule metric ∈ `{Exit_Width_Min, Aisle_Width_Min, Exit_Clearance_Min}` stay full, others dim; toast/banner reports count; second tap clears focus.
- Trace egress: from the latest check summary; toggles `trace`; banner shows `distance` vs `max_allowed`; disabled with explanation when `travel_trace == null`.
- Mini canvas: `FloorPlanCanvas` in a 240 px container with `scale = (width - 32) / venueWidth`, pins tappable, selected pin ring; tap selects violation and shows detail card beneath.
- `ComplianceChat`: multiline input + send, local transcript `{role:'user'|'assistant', content}[]`, suggested prompts ("How wide must exits be?", "What is the travel distance limit?"), calls `complianceApi.nlpQuery`; busy spinner; errors as `Banner`.
- `AutoResolveSheet` (modal, premium): preview on open, tier sections (Layout / Venue / Event) with checkboxes, per-action rule chips + `asserts` text, re-score server-side on every toggle (sequence guard), "Select all → 100%" / "Layout only", unplaceable list, "Nothing to resolve." state, Apply → `onApplied(result)`; parent then refreshes placements/project/violations and stores `setCheckSummary`.
- BFP audit button (premium): `downloadAudit` → `Sharing.shareAsync(uri)` (fallback `isAvailableAsync` check); busy state; 402 handled by the generic error path.

- [ ] **Step 1: Rebuild the screen scaffold** — header/rail, score card, breakdown, actions row, checks list, violations list.
- [ ] **Step 2: Mini canvas + focus/trace overlays + selected detail.**
- [ ] **Step 3: `ComplianceChat` component + integration.**
- [ ] **Step 4: `AutoResolveSheet` + apply/undo flow wired into store refreshes.**
- [ ] **Step 5: BFP audit download + share.**
- [ ] **Step 6: Verify** tsc + bundle.

---

### Task 6: Phase 2 verification and cleanup

- [ ] **Step 1: Grep leftovers** — raw `toLocale*`, emoji, `colors.red/accent` hardcodes in new UI where `useTheme` applies, `console.log`.
- [ ] **Step 2: `npx tsc --noEmit --noUnusedLocals`** — silent.
- [ ] **Step 3: `npx expo export --platform android`** — bundles.
- [ ] **Step 4: Manual smoke script** (Expo Go against Render):
  1. Project → Floor Plan: pinch/zoom buttons/fit; layers toggles; tap a table → properties sheet; tap a red pin → explanation with code section.
  2. Violations tab: auto-check runs; clearances highlight only clearance pins; trace draws the path with distance/max; checks list matches.
  3. Ask the chatbot two suggested questions.
  4. Premium account: Auto-Resolve preview → toggle tiers → apply → score updates, undo restores; BFP audit shares a PDF. Free account: both show the premium lock.
- [ ] **Step 5: Report** with typecheck/export evidence.
