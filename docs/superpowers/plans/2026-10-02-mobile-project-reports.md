# Mobile Project Statistics & Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework the mobile Stats screen into a tabbed Reports screen (Statistics | Violations | Flow | Generated) whose exports use the frozen `/reports` API.

**Architecture:** A new `reportsSlice` + `reportsApi` mirror the web data layer; a shared `reportExport` helper generates → downloads → shares from any screen. The existing `ProjectStats` route is renamed `Reports` and its screen becomes tab components under `src/screens/reports/`. No backend changes.

**Tech Stack:** Expo SDK 57, React Navigation v7, Redux Toolkit, NativeWind 4, react-native-svg, expo-file-system `File`/`Paths`, expo-sharing. Verification: `npx --no-install tsc --noEmit`, `npx expo export --platform android`, manual smoke.

## Global Constraints

- Mobile stays view-only for layout data; no editing surfaces are added.
- Every export goes through `POST /reports/projects/{id}` then `GET /reports/{id}/download`; the client-side versions CSV and direct BFP/flow downloads are retired on mobile.
- Missing values render "Not measured" or '—' (existing conventions); never 0, never placeholder charts.
- Generate/export controls are premium (client-side disabled + server 402); Flow tab is premium-locked for Free; Generated history is viewable and owner-downloadable.
- Labels: Statistics | Violations | Flow | Generated.
- Do not commit unless the user explicitly asks.

---

### Task 1: Types, endpoints, slice, export helper

**Files:**
- Modify: `venflo-mobile/src/api/types.ts`
- Modify: `venflo-mobile/src/api/endpoints.ts`
- Create: `venflo-mobile/src/store/reportsSlice.ts`
- Modify: `venflo-mobile/src/store/index.ts`
- Create: `venflo-mobile/src/utils/reportExport.ts`

**Interfaces:**
- `ReportOut { Rprt_ID, Rprt_Type, Rprt_Format, Rprt_GeneratedAt, Rprt_SourceVersion, Rprt_SourceRun, Rprt_Meta }`
- `ReportCreate { Rprt_Type: string; Rprt_Format: 'PDF' | 'CSV'; Sim_ID?: number }`
- `SimulationRunOut.has_analytics?: boolean`
- `reportsApi.list(projId)`, `reportsApi.generate(projId, body)`, `reportsApi.download(rprtId, filename)`
- Slice state `{ reportsByProject: Record<number, ReportOut[]>; status: 'idle'|'loading'|'succeeded'|'failed'; error: string | null; generating: boolean; generateError: string | null }`; thunks `fetchReports(projId)`, `generateReport({ projectId, body })` (prepends row).
- `generateAndShareReport(projectId: number, body: ReportCreate, fallbackName: string) => Promise<'shared' | 'cached'>` — throws `ApiError` on failure.

- [ ] Step 1: Add types + endpoints + slice + helper; register the reducer.
- [ ] Step 2: `npx --no-install tsc --noEmit` clean.

### Task 2: Route rename Stats → Reports

**Files:**
- Modify: `navigation/types.ts`, `navigation/ProjectStack.tsx`, `utils/orientation.ts`, `components/ProjectOptionsPanel.tsx`, `screens/dashboard/ProjectListScreen.tsx`, `screens/dashboard/HomeScreen.tsx`
- Move: `screens/stats/ProjectStatsScreen.tsx` → `screens/reports/ReportsScreen.tsx` (temporary shell preserving current content)

**Interfaces:** route key `Reports`, rail chip label "Reports", `WorkflowKey` `'reports'`, `active="reports"`.

- [ ] Step 1: Rename everywhere; keep behavior identical.
- [ ] Step 2: `tsc --noEmit` clean.

### Task 3: Reports shell + Statistics tab

**Files:**
- Create: `src/screens/reports/StatisticsTab.tsx`, `src/components/ScoreTrend.tsx`
- Modify: `src/screens/reports/ReportsScreen.tsx`

**Interfaces:** `SegmentedControl` options `statistics|violations|flow|generated`; `ScoreTrend({ versions }: { versions: ProjectVersionOut[] })` renders a react-native-svg polyline for ≥2 measured scores and explanatory text otherwise; Statistics exports call `generateAndShareReport(projectId, { Rprt_Type: 'Project Statistics', Rprt_Format })`.

- [ ] Step 1: Details card, version list with "Not measured", trend, export buttons.
- [ ] Step 2: `tsc --noEmit` clean.

### Task 4: Violations tab

**Files:**
- Create: `src/screens/reports/ViolationsTab.tsx`
- Modify: `src/screens/reports/ReportsScreen.tsx`

**Interfaces:** citation lookup `rules.find(r => r.Frcode_ID === v.Vltn_FrcodeID)`; unverified = `lastCheck.checks.filter(c => c.status === 'warn')`; export calls `generateAndShareReport(projectId, { Rprt_Type: 'Compliance Audit', Rprt_Format: 'PDF' }, …)`; deep link `navigation.navigate('ComplianceReport', { projectId })`.

- [ ] Step 1: Score/occupant-load summary, findings + citations, unverified rows, export + link.
- [ ] Step 2: `tsc --noEmit` clean.

### Task 5: Flow tab

**Files:**
- Create: `src/screens/reports/FlowTab.tsx`
- Modify: `src/screens/reports/ReportsScreen.tsx`

**Interfaces:** completed runs = `runs.filter(r => r.has_analytics)`; run selection state; analytics from `simulation.analyticsByRun`; premium lock early return; Export CSV/PDF with `Sim_ID`; deep link `navigation.navigate('FlowAnalytics', { projectId })`.

- [ ] Step 1: Run chips, metrics, caveats, exports, heat-map link, empty states.
- [ ] Step 2: `tsc --noEmit` clean.

### Task 6: Generated tab

**Files:**
- Create: `src/screens/reports/GeneratedTab.tsx`
- Modify: `src/screens/reports/ReportsScreen.tsx` (focus refetch via `useFocusEffect`)

**Interfaces:** rows show type/format/generated/source; `reportsApi.download(r.Rprt_ID, fallback)` + `Sharing.shareAsync`; retry dispatches `fetchReports`.

- [ ] Step 1: History list, loading/empty/error/retry, download/share.
- [ ] Step 2: `tsc --noEmit` clean.

### Task 7: Rewire shortcut exports

**Files:**
- Modify: `src/screens/compliance/ComplianceReportScreen.tsx` (`handleExportAudit`)
- Modify: `src/screens/simulation/FlowAnalyticsScreen.tsx` (CSV + new PDF action)

**Interfaces:** both call `generateAndShareReport`; Flow passes `Sim_ID: selectedRunId`; errors surface through the existing `Banner`.

- [ ] Step 1: Rewire; remove now-unused imports/thunks.
- [ ] Step 2: `tsc --noEmit` clean.

### Task 8: Verification

- [ ] `npx --no-install tsc --noEmit`
- [ ] `npx expo export --platform android`
- [ ] Manual smoke checklist: premium/free; each tab; each report type; cross-surface history; old report unchanged after a web edit; empty/error states.
