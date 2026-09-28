# VenFlo Mobile — Feature Parity Design

**Date:** 2026-09-28
**Status:** Approved
**Scope:** Bring `venflo-mobile` (Expo/React Native companion app) to feature parity with
the approved mobile feature list, reusing the web app's icons, typography, palette, and UI
language so both surfaces feel like one product.

## 1. Context

- Web (`venflo-web`) is feature-complete: React 19 + Vite + Tailwind v4, custom inline SVG
  icons, Google fonts (Space Grotesk / Inter / IBM Plex Mono), navy-accent design system,
  Konva canvas.
- Mobile (`venflo-mobile`) is a partial "Core Viewing MVP": Expo SDK 57, React Navigation v7,
  Redux Toolkit, NativeWind 4, `react-native-svg`, TypeScript strict. Palette already matches
  web; fonts, icon library, accent themes, and most feature screens do not exist.
- Backend (`backend`, FastAPI) already serves every endpoint the mobile feature list needs.
  **No backend changes are in scope.** Exceptions documented in §7.

## 2. Goals

1. Implement exactly the approved mobile feature list (32 list items, §4).
2. Remove existing mobile screens/features not on the list (§5).
3. Visual and interaction parity with web: ported SVG icon set, the three web font families,
   score bands, heat ramp, status chips, workflow rail, card/sheet language, 4 accent themes.
4. Keep mobile view-only for manual layout editing (no drag/drop, asset/venue CRUD). Server-run
   actions (compliance check, auto-fix, simulation) are allowed because the feature list
   requires them.
5. Every phase ends type-clean (`npx tsc --noEmit`) and smoke-tested on Expo Go (Android).

## 3. Non-goals

- No AI venue capture / camera flow, no offline sync / offline indicator, no "Flag Issue",
  no admin surfaces, no 2FA, no password reset, no project creation, no manual layout editing,
  no layout assistant (asset-placement chat), no push notifications, no deep links.
- No backend changes. No new test framework (none exists in mobile or web; verification is
  typecheck + manual smoke).

## 4. Feature → screen mapping

| # | Approved feature | Screen / surface | Endpoint(s) |
|---|---|---|---|
| 1 | Register | Auth stack `Register` | `POST /auth/register` |
| 2 | Login | Auth stack `Login` | `POST /auth/dev-login` |
| 3 | Logout | Settings | — (clear token) |
| 4 | View Profile Details | Settings → Profile | `GET /auth/me` |
| 5 | Update Profile Details | Settings → Profile (edit) | `PUT /auth/me` |
| 6 | Set Preferences | Settings → Preferences | `PUT /auth/me/preferences` |
| 7 | Update Preferences | Settings → Preferences | `PUT /auth/me/preferences` |
| 8 | View/Filter Notifications | Notifications tab | `GET /notifications` |
| 9 | View Dashboard Overview | Home tab | `GET /projects` (aggregate client-side) |
| 10 | View/Filter Project List | Projects tab | `GET /projects?status&search&page&limit` |
| 11 | View Project Statistics and Version History | `ProjectStats` | `GET /projects/{id}/stats` |
| 12 | Share Project Link and Passcode | `ShareProject` | `/share/projects/{id}` CRUD |
| 13 | Generate and Export Project Reports | `ProjectStats` exports | BFP PDF, flow CSV, versions CSV |
| 14 | View Floor Plan | `FloorPlanViewer` | project + placements + assets |
| 15 | Interactive Canvas Controls | `FloorPlanViewer` toolbar | — (local) |
| 16 | View Asset Properties | placement bottom sheet | — (local) |
| 17 | Run Real-Time Compliance Auditing | `ComplianceReport` auto/manual check | `POST /compliance/projects/{id}/check` |
| 18 | View Violation Markers & Explanations | `ComplianceReport` + canvas pins | check response / violations |
| 19 | AI Chatbot for Fire Code Compliance | Compliance chat sheet | `POST /compliance/projects/{id}/nlp-query` |
| 20 | Validate Path Clearances | Compliance action | check summary `checks` (fr1/fr2/fr3) |
| 21 | Trace Egress Travel Distances | Compliance/canvas trace overlay | check summary `travel_trace` |
| 22 | Execute AI "Auto Fix" Layout Solver | `AutoResolveSheet` (premium) | auto-resolve preview/apply/undo |
| 23 | Execute BFP Compliance Audit Report | Compliance export (premium) | `GET /compliance/projects/{id}/audit` |
| 24 | Configure Simulation | `Simulation` (premium) | — (local form) |
| 25 | Run Live Simulation | `Simulation` (premium) | `POST /simulation/projects/{id}/runs` |
| 26 | Crowd Density Heatmap | `FlowAnalytics` + Floor Plan layer (premium) | `GET /simulation/runs/{id}/analytics` |
| 27 | View Crowd Flow Status | `FlowAnalytics` status tab | analytics metrics |
| 28 | View Crowd Flow Chart | `FlowAnalytics` chart tab | analytics `per_minute` |
| 29 | Export Heat Map Simulation Report | `FlowAnalytics` export (premium) | `GET /simulation/runs/{id}/export?format=csv` |
| 30 | View/Filter Fire Code References | Regulations tab → Fire Codes | `GET /kb/articles`, pin toggle |
| 31 | View Compliance Guidelines | Regulations tab → Guidelines | `GET /kb/guidelines`, item toggle |
| 32 | Acknowledge and Apply Regulatory Updates | Notifications apply flow | `POST /notifications/{id}/apply` |

### Premium gating (server returns 402)

`PremiumLock` inline strip + upgrade prompt. Gated: capture (n/a), auto-arrange (n/a),
auto-resolve, BFP audit, simulation run/analytics/export, flow heatmap. The dev-only
`POST /auth/me/upgrade-tier` stays reachable from Settings for testing.

## 5. Removals

| Remove | Reason |
|---|---|
| `screens/auth/LandingScreen.tsx` | Not on list; auth opens on Login |
| `screens/auth/ForgotPasswordScreen.tsx` | Not on list; no backend reset endpoint |
| `screens/dashboard/ProjectDetailScreen.tsx` | Navigation hub replaced by Workflow Rail |
| 2FA "Coming soon" block in `AccountSettingsScreen` | Not on list |
| Emoji tab/glyph icons | Replaced by ported web SVG icons |
| AuthStack routes `Landing`, `ForgotPassword` | Same |
| `rgba`-era placeholders / unused imports | Dead-code cleanup |

`AccountSettingsScreen` is split into `SettingsHome`, `Profile`, `Preferences` and then deleted.

## 6. Architecture

### 6.1 Design tokens (web parity)

- Palette stays as-is (`tailwind.config.js` + `src/theme/colors.ts`), already web-identical.
- **Accent themes** (`navy` default, `teal #0E6E6E`, `violet #5B3FA8`, `emerald #1F7A4D`)
  mirroring `venflo-web/src/utils/theme.js`. New `src/theme/themes.ts` exposes
  `ThemePalette` + `ThemeProvider` + `useTheme()`. Provider selects palette from
  `auth.currentUser?.User_Preferences?.theme`. Semantic red/green never change.
- **Typography** — `expo-font` + `@expo-google-fonts/{space-grotesk,inter,ibm-plex-mono}`;
  tailwind `fontFamily` tokens `display` / `body` / `mono`; `AppText` wrapper defaults to
  `font-body`. Loaded in `App.tsx` behind a loading gate (keep splash until ready).
- **Icons** — `src/components/icons/Icons.tsx`, all SVGs from
  `venflo-web/src/components/icons/Icons.jsx` plus web layout/toolbar/KB icon sets, rendered
  with `react-native-svg`, `({ size = 16, color = '#1B1D29', style })`.
- **Status language** — reuse `ScoreBadge`, `StatusChip`, `CLEAR_THRESHOLD/WATCH_THRESHOLD`,
  `HEAT_RAMP`, banner/sheet/card shapes with web radii (8/12/20) and border `#E2E5EE`.

### 6.2 Navigation

```
RootNavigator
├── AuthStack: Login, Register
└── AppTabs
    ├── HomeTab        → HomeScreen
    ├── ProjectsTab    → ProjectStack: ProjectList
    │                                     FloorPlanViewer
    │                                     ComplianceReport
    │                                     Simulation          (phase 3)
    │                                     FlowAnalytics       (phase 3)
    │                                     ProjectStats        (phase 4)
    │                                     ShareProject        (phase 4)
    ├── RegulationsTab → RegulationsStack (phase 4): Regulations, FireCodeDetail
    ├── NotificationsTab → NotificationsScreen
    └── SettingsTab    → SettingsStack: SettingsHome, Profile, Preferences
```

- Replaces `ProjectDetailScreen` with a **`WorkflowRail`** (horizontal scrollable chips:
  Layout · Violations · Heat Map · Simulation · Stats · Share) pinned under the header on
  every project screen, plus a `ProjectHeader` breadcrumb ("Project List / {name}").
- Tapping a project card opens `FloorPlanViewer`.
- Phase 1 ships 4 tabs; the Regulations tab is added in Phase 4.

### 6.3 API + state

- `client.ts`: add `apiDownload(path, fallbackName)` — authenticated fetch → bytes →
  `expo-file-system` (SDK 57 `File`/`Paths`) → `expo-sharing`; returns local URI.
  401/402 handling as today; 402 helpers dispatch a premium prompt.
- `endpoints.ts` grows domain groups: preferences, project stats/filters, compliance
  (violations, check, nlp-query, auto-resolve, audit), simulation (create/analytics/export),
  share, kb, notifications apply.
- Slices:
  - `authSlice` + `updatePreferencesAsync`.
  - `projectSlice` + `fetchStats`, server-side filters.
  - `complianceSlice` + full `checkSummary` by project, `autoresolve`, `nlpHistory`.
  - `simulationSlice` + `createRunAsync`, `fetchAnalyticsAsync(includeTimesteps)`,
    `exportRunAsync`, selected-run state.
  - `notificationSlice` + `applyRegulatoryAsync`.
  - new `kbSlice` (articles, guidelines, occupancy factors, pins).
  - share link data kept in screen-local state (single screen consumer).
- `utils/datetime.ts` + `useDateTimePrefs()` mirror web preference-aware formatting.

### 6.4 Shared UI kit (new)

`AppText`, `SearchField`, `FilterChips`, `SegmentedControl`, `SectionHeader`, `Card`,
`MetricCard`, `BottomSheet`, `Dialog`, `Banner` (inline error/success/toast), `ProgressBar`,
`CrowdChart` (SVG polyline + axes), `WorkflowRail`, `ProjectHeader`, `Legend`, `IconButton`.

### 6.5 Canvas strategy

- Keep `react-native-svg` + `PinchZoomView`. Extend `FloorPlanCanvas` with layers:
  heatmap, violation pins, travel-trace path, crowd dots, labels toggle, selection ring.
- Simulation playback: one `<Path>` per frame composed of per-agent subpaths (600 agents max,
  ~2 fps stride) — single native node update, mirroring web's single Konva shape pass.
  Fallback if janky: drop `stride` frames; Skia is explicitly out of scope.

## 7. Known backend realities (handled, not changed)

- `GET /projects/{id}/stats` returns `[]` because nothing writes `ProjectVersion` rows.
  Mobile shows real data when present, otherwise an explanatory empty state. Exports that
  work today: BFP audit PDF (premium), simulation CSV (premium), client-side versions CSV.
- Auth is dev-login (email only); passwords are validated client-side and never sent — same
  as web. Production Firebase is out of scope.
- `GET /simulation/runs/{id}/export?format=pdf` returns 501 → only CSV is offered.
- Simulation POST is synchronous (~1–8 s); UI must show a long-running loading state.

## 8. Phases

| Phase | Deliverable | Plan |
|---|---|---|
| 1 | Foundation + core shell: removals, nav, fonts/icons/theme, shared kit, API expansion; restyled Login/Register/Home/Projects/Notifications/Settings (Profile + Preferences) | `2026-09-28-venflo-mobile-phase1-foundation.md` |
| 2 | Floor plan + compliance suite (14–23) | written after Phase 1 |
| 3 | Simulation + flow analytics (24–29) | written after Phase 2 |
| 4 | Regulations KB + Share + Stats/Reports (11–13, 30–32) | written after Phase 3 |
| 5 | Polish: 402/error/empty states, dead code removal, device smoke matrix | written after Phase 4 |

## 9. Verification

- Per task: `npx tsc --noEmit` clean.
- Per phase: `npx expo export --platform android` bundles, plus manual smoke script on
  Expo Go against `https://venflo.onrender.com` (and local `10.0.2.2:8000` where useful).
- Final: device matrix (small phone, large phone), premium vs free account, admin account
  rejected by planner surfaces (no admin UI on mobile).

## 10. Risks

- **Playback perf** — mitigated per §6.5, decision point at Phase 3 smoke.
- **Theme retrofit** — accent colors flow through `useTheme()`; screens are restyled anyway,
  so no separate pass.
- **Binary downloads** — SDK 57 `expo-file-system` API changed; consult versioned docs first
  (`venflo-mobile/AGENTS.md`).
- **Visual drift** — port icons/fonts from web source, never recreate from memory.
