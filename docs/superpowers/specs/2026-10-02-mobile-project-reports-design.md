# Mobile Project Statistics & Reports — Design

**Date:** 2026-10-02
**Status:** Approved design, implementing
**Feature area:** Mobile parity for Module 2 #11/#13 (View Project Statistics and Version History; Generate and Export Project Reports) with Module 4/5 report views
**KB references:** `21-…user-interface-design-mobile.md` (Figs 45/46), `22-…storyboard.md:25,29` (mobile Free/Premium),
`27-…program-specification-list-of-modules.md`, `05-…scope-and-limitations-of-the-study.md:25`, `20-…user-interface-design-web.md:51`

## Goal

Rework the mobile Stats screen into a planner-only tabbed Reports screen for a project:
Statistics, Violations, Flow, and Generated history. All exports route through the backend's
frozen `/reports` API introduced with the web feature, so mobile-generated reports appear in
the same immutable history on both surfaces. Mobile stays view-only for layouts; report
generation is a server-run action already in the approved feature list.

## Decisions (confirmed)

1. **Rework, don't duplicate** — the existing `ProjectStats` screen becomes the tabbed
   Reports screen; the workspace rail chip "Stats" becomes "Reports".
2. **Frozen reports for all exports** — `POST /reports/projects/{id}` → download
   `/reports/{id}/download` → share. The client-side versions CSV and the direct BFP/flow
   export endpoints are retired on mobile so nothing bypasses history.
3. **Flow tab is summary + deep link** — run picker, metrics, caveats, exports, and an
   "Open Heat Map" link to the existing FlowAnalytics screen. No duplicated canvas/charts.
4. **Labels match the mobile rail** — Statistics | Violations | Flow | Generated. Web labels
   are unchanged.
5. **Verification follows mobile convention** — `npx --no-install tsc --noEmit`,
   `npx expo export --platform android`, manual device smoke. No new test framework.

## Navigation

- Route `ProjectStats` → `Reports`; file `screens/stats/ProjectStatsScreen.tsx` →
  `screens/reports/ReportsScreen.tsx`.
- Touchpoints: `navigation/types.ts`, `navigation/ProjectStack.tsx`,
  `utils/orientation.ts` (landscape set), `components/ProjectOptionsPanel.tsx`
  (chip label + `active` key), `screens/dashboard/ProjectListScreen.tsx`,
  `screens/dashboard/HomeScreen.tsx` (VersionBadge navigation).
- `useFocusEffect` refetches Generated history when the screen regains focus, so exports
  made from Violations or Flow appear without remounting.

## Data layer

- `api/types.ts`: `ReportOut` (`Rprt_ID`, `Rprt_Type`, `Rprt_Format`, `Rprt_GeneratedAt`,
  `Rprt_SourceVersion`, `Rprt_SourceRun`, `Rprt_Meta`), `ReportCreate`; add
  `has_analytics?: boolean` to `SimulationRunOut`.
- `api/endpoints.ts`: `reportsApi` with `list`, `generate`, `download` (via `downloadToCache`).
- `store/reportsSlice.ts`: `reportsByProject`, `status`, `error`, `generating`;
  `fetchReports`, `generateReport`; registered in `store/index.ts`.
- `utils/reportExport.ts`: `generateAndShareReport(projectId, body, fallbackName)` —
  POST → download → `Sharing.shareAsync` with the existing cache-fallback convention.
  Reused by Reports, ComplianceReport, and FlowAnalytics so one code path produces history.

## Tabs

1. **Statistics** — project/venue detail card; the version list (null compliance renders
   "Not measured"); a `ScoreTrend` sparkline that explains itself when fewer than two
   measured versions exist; Export CSV / Export PDF (premium).
2. **Violations** — score, last checked, occupant load/class from the last check summary;
   findings with severity, description and RA 9514 citation (rule cache); unverified
   (`warn`) checks listed; Export BFP Audit PDF (premium) and a deep link to the full
   Violations screen. No check on record → actionable link to run one.
3. **Flow** — `PremiumLock` for Free (storyboard: Free cannot view simulation data). For
   Premium: completed runs only (`has_analytics`), run chips, config, measured metrics with
   the ASET placeholder caveat, integrity limitations, Export CSV / Export PDF, and
   "Open Heat Map" → FlowAnalytics. No completed run → actionable empty state.
4. **Generated** — history list (type, format, date, source `vN` / run phase + `#ID`);
   Download/Share per row; loading skeleton, failure + retry, empty state.

## Honesty and tier rules

- Missing values render "Not measured"; no placeholder charts.
- The compliance audit remains a planning assessment, not BFP certification.
- Free can view Statistics and Violations; Flow is premium; every generation/export is
  premium (client-side disabled + server 402). Existing artifacts in Generated may be
  re-downloaded by the owner regardless of tier, mirroring web.

## Out of scope

Offline caching of reports, in-app PDF viewing, report deletion, web tab renames, and
backend changes (the `/reports` API, `has_analytics`, and all fields already exist).
