# VenFlo Mobile Phase 3 — Simulation & Flow Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver features 24–29: configure a crowd simulation (phase, destination split, speed, zone anchors), run it live with animated playback, then inspect crowd density heatmap, flow status metrics, and the crowd-over-time chart — with CSV export via native share.

**Architecture:** `SimulationScreen` (config form + run + playback canvas) and `FlowAnalyticsScreen` (Heatmap / Status / Chart tabs + CSV export) under the project stack. Crowd agents render as two pre-built SVG `Path` strings (normal vs near-zone dots) rebuilt per frame; zone anchors draw as labelled markers in `FloorPlanCanvas`. Redux gains `createRun`/`exportRunCsv` and full analytics payload storage.

**Tech Stack:** Expo SDK 57, `react-native-svg`, `@react-native-community/slider`, existing `downloadToCache` + `expo-sharing`.

## Global Constraints

- Do NOT modify `backend/`, `venflo-web/`, or `venflo_knowledge_base/`.
- TypeScript strict; no emoji; icons from `Icons.tsx`; accent via `useTheme()`; dates via `utils/datetime`.
- Premium (`User_Tier === 'premium'`) gates both screens: free accounts see `PremiumLock` + upgrade guidance, never a raw 402.
- Numbers are metres/seconds; render `—` for null; never imply ASET is a real fire model (engine reports `placeholder-linear-area`).
- Verification per task: `npx tsc --noEmit --noUnusedLocals`; phase end: `npx expo export --platform android`.
- Commits deferred until explicitly requested.

## Backend contracts (verbatim)

- `POST /simulation/projects/{id}/runs` body `{ Sim_EventPhase, Sim_ZoneDistribution, Sim_SpeedMultiplier (0.25–3.0), Sim_SpawnPoints: [{zone,x,y}], Sim_Occupancy? }` → `{ run, analytics, heatmap, timesteps, per_minute, zone_anchors, bottleneck, metrics, phase, config }`.
- Phases + distribution keys: `Registration` (no split) · `Lunch Break` `{food 60, comfort 25, exit 15}` · `Keynote Rush` `{stage 90, seated 10 (derived)}` · `Event Close` `{exit 95, seated 5 (derived)}`. Editable shares must total 100±1; derived keys are `100 − editableTotal`.
- `GET /simulation/runs/{id}/analytics?include_timesteps=true` → `Far_*` fields + `heatmap {grid,gx,gy,cell,max}`, `per_minute [{t,active,seated,zones}]`, `zone_anchors {food?,comfort?,registration?,stage?,exits?}`, `bottleneck {cell,count,zone,step}`, integrity (`agent_count, requested_occupancy, spawn_failed_count, ejected_count, seat_capacity, unseated_count, seated_static_count, participant_count, occupant_load, aset_model, phase`), `timesteps {frames:[[x,y,…]], dt, stride}`.
- `GET /simulation/runs/{id}/export?format=csv` → `text/csv` attachment (premium).
- Playback: frame = flat `[x,y,…]` metres; sim time = `stepIndex * stride * dt`; web highlights agents within 6 m of a zone centre differently.

---

### Task 1: Deps, types, endpoints, store

**Files:**
- Modify: `package.json`, `src/api/types.ts`, `src/api/endpoints.ts`, `src/store/simulationSlice.ts`, `src/screens/floorplan/FloorPlanViewerScreen.tsx` (analytics arg change)

**Interfaces:**
- Types: `Timesteps`, `ZoneAnchors`, `PerMinutePoint`, `SimulationMetrics`, `SimulationRunResult`, `SimulationAnalytics extends FlowAnalyticsOut`, `SimulationConfig`; extend `SimulationRunOut` with `Sim_ZoneDistribution?`, `Sim_SpeedMultiplier?`, `Sim_SpawnPoints?`.
- `simulationApi.create(projId, config)`, `.getAnalytics(runId, includeTimesteps?)`, `.exportCsv(runId)` (via `downloadToCache`, name `flow-analytics-run-{id}.csv`).
- Store: `analyticsByRun: Record<number, SimulationAnalytics>`; thunks `createRun({ projId, config })`, extended `fetchAnalytics({ runId, includeTimesteps? })`, `exportRunCsv(runId)`.

- [ ] **Step 1:** `npx expo install @react-native-community/slider`.
- [ ] **Step 2:** Add types + endpoints exactly per contracts.
- [ ] **Step 3:** Store thunks + reducers (createRun stores run + full analytics; fetchAnalytics merges full payload).
- [ ] **Step 4:** Update `FloorPlanViewerScreen`'s `fetchAnalytics(latestRun.Sim_ID)` call to the new object arg.
- [ ] **Step 5:** Verify tsc.

---

### Task 2: Workflow rail + routes

**Files:**
- Modify: `src/navigation/types.ts`, `src/navigation/ProjectStack.tsx`, `src/components/WorkflowRail.tsx`

**Interfaces:**
- `ProjectStackParamList` adds `Simulation: { projectId: number }`, `FlowAnalytics: { projectId: number }`.
- `WorkflowKey = 'layout' | 'compliance' | 'simulation' | 'flow'`; rail items: Layout · Violations · Simulation (`IconSim`) · Heat Map (`IconAnalytics`).

- [ ] **Step 1:** Types + stack screens (titles `''`, header tint from theme).
- [ ] **Step 2:** Rail items + navigation.
- [ ] **Step 3:** Verify tsc.

---

### Task 3: Crowd + anchor layers

**Files:**
- Create: `src/screens/floorplan/crowd.ts`
- Modify: `src/screens/floorplan/FloorPlanCanvas.tsx`

**Interfaces:**
- `buildCrowdPaths(points: number[], scale: number, anchorCentres: [number, number][], radius?): { normal: string; near: string }` — one SVG path string per bucket; `near` = within 6 m of any anchor centre.
- `anchorCentresOf(anchors: ZoneAnchors | null): [number, number][]`.
- `FloorPlanCanvas` props add: `crowdPath?: string | null`, `crowdPathNear?: string | null`, `zoneAnchors?: ZoneAnchors | null`; crowd drawn above placements, below pins; anchors drawn as coloured circles + lowercase labels (`food/comfort/registration/stage`).

- [ ] **Step 1:** Implement helper (fast string building, no per-dot React nodes).
- [ ] **Step 2:** Canvas layers (`#1E8E5A` normal, `#1A2B6D` near; anchors `#E0A82E/#1A2B6D/#1E8E5A/#D33B3B`).
- [ ] **Step 3:** Verify tsc.

---

### Task 4: Crowd chart component

**Files:**
- Create: `src/components/CrowdChart.tsx`

**Interfaces:**
- `{ points: PerMinutePoint[]; width?: number }` — SVG `viewBox="0 0 320 170"`, margins 34/10/18/30, x = minutes, y = max(active|seated), two polylines (`active` navy, `seated` gray-blue dashed), 4 y gridlines + labels, x labels at 0/mid/end, legend row below (matches web's hand-rolled chart language).

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Verify tsc.

---

### Task 5: Simulation screen (24, 25, 26 preview)

**Files:**
- Create: `src/screens/simulation/SimulationScreen.tsx`

**Interfaces:**
- Premium gate: `PremiumLock` card + explanatory copy when `User_Tier === 'free'`.
- Config: phase chips (`FilterChips`); per-phase editable sliders (`Slider` + value + swatch) with derived residual readout; total badge (`100%` green else red); sim-speed chips 0.5/1/2; anchor zone chips + "tap the plan" mode; anchor list with per-item clear; "Clear anchors" action.
- Canvas: `FloorPlanCanvas` at fit scale with placement rects, anchor markers, tap-to-place (convert `locationX/Y` → metres; ignore out-of-bounds); reuses project dimensions.
- Run: disabled unless `total ∈ [99,101]`; loading copy "Running the crowd model…" (1–8 s); on success select the new run, `stepIndex = 0`, autoplay, surface integrity banner (`ejected_count > 10% of agent_count` → "unreliable" wording; `unseated_count` → standing note) plus `crowd_reach_percent`/`rset` summary.
- Playback: interval 100 ms advancing `stepIndex += factor` (0.5/1/2 chips) with `while`-free clamp; pause at last frame; controls play/pause/restart; `mm:ss` clock; progress bar; crowd paths rebuilt with `useMemo` on `stepIndex`; zone anchors drawn.
- Run history: chips (`{phase} · {formatted Sim_RunAt}`) that load that run's analytics (`include_timesteps: true`) into playback; latest selected by default on mount.
- CTA: "Open Flow Analytics" navigating to `FlowAnalytics`.

- [ ] **Step 1:** Scaffold + premium gate + config form.
- [ ] **Step 2:** Run/loading/integrity banners.
- [ ] **Step 3:** Playback engine + canvas + controls + history.
- [ ] **Step 4:** Verify tsc.

---

### Task 6: Flow analytics screen (26, 27, 28, 29)

**Files:**
- Create: `src/screens/simulation/FlowAnalyticsScreen.tsx`

**Interfaces:**
- Run picker chips (newest first) + frozen-snapshot line (`phase` · `formatDateTime(Far_GeneratedAt)`).
- `SegmentedControl`: Heatmap · Status · Chart.
- Heatmap: canvas with heatmap layer on, heat-ramp legend, bottleneck marker (red dot + "N peak" pill at cell centre), worst-cell hint, scale note (`cell` m²).
- Status: `MetricCard` grid — RSET, ASET (with `aset_model` caveat), avg time to zone, crowd reach %, max crowd, nearest exit; integrity card (agent count, requested occupancy, ejected, unseated, seat capacity, participants); bottleneck line; evacuated/reached counts.
- Chart: `CrowdChart` of `per_minute` + zone series toggles when present.
- Export: "Export CSV" button → `exportRunCsv` thunk → `Sharing.shareAsync(uri, { mimeType: 'text/csv' })`; busy state; success/error banner.
- Empty state when the project has no runs yet, with a "Run a simulation" action back to `Simulation`.

- [ ] **Step 1:** Scaffold + run picker + analytics load (with `include_timesteps: true` when navigated from playback, else false).
- [ ] **Step 2:** Heatmap tab + legend + bottleneck.
- [ ] **Step 3:** Status tab + integrity.
- [ ] **Step 4:** Chart tab + export.
- [ ] **Step 5:** Verify tsc.

---

### Task 7: Phase 3 verification and cleanup

- [ ] **Step 1:** Grep leftovers (`toLocale*`, emoji, `console.log`), unused imports.
- [ ] **Step 2:** `npx tsc --noEmit --noUnusedLocals` silent.
- [ ] **Step 3:** `npx expo export --platform android` bundles.
- [ ] **Step 4:** Manual smoke (premium `planner@venflo.com`): configure Lunch Break → run → playback animates with zone highlights; anchor override placed by tap; open Flow Analytics → heatmap/status/chart; export shares a CSV. Free account sees locks on both screens.
- [ ] **Step 5:** Report with evidence.
