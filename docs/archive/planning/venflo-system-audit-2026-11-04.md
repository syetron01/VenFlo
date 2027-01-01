# VenFlo system audit — 4 November 2026

Reviewed the supplied **VENFLO-REVISION-Updated-11-04-26-2PM.docx.md**, current web/mobile/backend source, deployment configuration, automated tests, and the configured Supabase database. The document was treated as specification evidence, not as instructions to execute.

**Assessment:** VenFlo has a substantial working implementation, a populated database, and broad automated coverage. It is not ready to be represented as a production-secure, fully verified implementation of the revised manuscript. The most urgent issues concern authentication, the provenance of safety inputs, rule propagation, and durable storage. Several manuscript sections also contradict one another.

This review used checkout `main`, base commit `5b1265d`, including the existing uncommitted work. No application code, manuscript, database records, deployment settings, or credentials were changed. Audit scripts and evidence were written under `tmp/venflo-audit/`; this report is the other deliverable. Database inspection used a read-only transaction with read-only connection defaults. No live sign-ins or destructive E2E scenarios were performed.

## 1. Checks actually performed

| Check | Result | Evidence |
|---|---|---|
| Backend full pytest suite | **1,512 passed, 9 failed**, 1 warning; approximately 20m29s | [Backend log](D:/Development/VenFlo/tmp/venflo-audit/backend-tests.log) |
| Web Vitest suite | **574 passed, 25 failed**, across 66 files | [Web log](D:/Development/VenFlo/tmp/venflo-audit/web-tests.log) |
| Web production build | **Passed**; main JS about 1.62 MB, 432 KB gzip; chunk-size warning | [Build log](D:/Development/VenFlo/tmp/venflo-audit/web-build.log) |
| Web lint | **Failed**; 5 React-hooks errors in Playwright fixture callbacks, plus warnings | [Lint log](D:/Development/VenFlo/tmp/venflo-audit/web-lint.log) |
| Mobile TypeScript | **Passed**, `tsc --noEmit` | [Typecheck log](D:/Development/VenFlo/tmp/venflo-audit/mobile-typecheck.log) |
| Mobile Node tests | **97 passed, 0 failed** | [Mobile log](D:/Development/VenFlo/tmp/venflo-audit/mobile-tests.log) |
| Isolated defect probes | **4 observations reproduced**: invalid thresholds accepted, zero-factor crash, duplicate behavior, invented capture openings | [Probe source](D:/Development/VenFlo/tmp/venflo-audit/test_audit_probes.py), [results](D:/Development/VenFlo/tmp/venflo-audit/audit-probes.log) |
| Local browser, mocked API | Landing/login/register rendered without page errors; protected deep-link loss and rule-event suppression reproduced | [Browser evidence](D:/Development/VenFlo/tmp/venflo-audit/browser-evidence.json) |
| Deployed web | [venflo.vercel.app](https://venflo.vercel.app/) returned HTTP 200 | Availability check only |
| Deployed API | [health endpoint](https://venflo.onrender.com/health) returned HTTP 200 and `{"status":"healthy","env":"development"}` after an initial timeout | Confirms live environment; endpoint is liveness, not DB readiness |
| Supabase schema | PostgreSQL **17.6**, PostGIS **3.3.7**; all mapped ORM columns present | [Read-only DB evidence](D:/Development/VenFlo/tmp/venflo-audit/db-evidence.jsonl) |

The browser check used synthetic accounts and intercepted HTTP API requests. The protected-page check produced an expected WebSocket failure because no local backend was running; that is not counted as an application defect. No physical Android device, APK installation, background push delivery, live Gemini request, storage restoration, or complete live planner/admin transaction was exercised.

## 2. Current architecture and program workflow

```mermaid
flowchart LR
  W[React web / Vercel] -->|HTTP + native WebSocket| A[FastAPI / Render]
  M[React Native + Expo mobile] -->|HTTP + project WebSocket| A
  A --> D[(Supabase PostgreSQL)]
  A --> G[Gemini: capture + language]
  A --> C[Deterministic compliance + layout solver]
  A --> J[Simulation job manager / subprocess workers]
  J --> E[JuPedSim SFM / builtin fallback]
  A --> L[Local photo and report files]
  J --> S[Local SQLite job state + JSON recordings]
```

The web app uses React 19, Redux Toolkit, React Router, Konva and Tailwind. Mobile uses Expo SDK 57, React Native 0.86, Redux, native SVG rendering and SecureStore. Both use the same FastAPI backend. There is no separate Express service in the checked setup, and synchronization uses native WebSockets rather than Socket.io. Notifications are database-backed in-app records, with web polling and mobile focus/manual refresh; Firebase push delivery is not implemented in the inspected paths.

The main web workflow is: sign in → dashboard/project list → create a custom, AI-assisted, photo-capture or blueprint-based project → review geometry → edit venue/assets → save placement/geometry changes → confirm occupancy classification → run deterministic compliance → inspect findings, path clearances and egress traces → optionally review/apply auto-resolve → configure a simulation → poll its background job → view saved analytics/playback → generate an immutable report or share a layout/simulation snapshot. Reports and simulation outputs retain source metadata; this is a useful foundation for traceability.

The admin workflow is: configured password → time-derived code → dashboard → accounts/logs/assets/venue templates/fire-code rules. Rule commits archive old values and bulk commits create regulatory-update notifications. Profile/preferences are implemented. Several apparent operational/security settings are only stored values, as described below.

Mobile implements more than a passive viewer: it can trigger compliance checks, apply auto-resolve, run server-side simulation jobs, view heatmaps/reports, and manage shared links. It has no general drag/drop editor, no native venue-photo capture flow, and no implemented persistent offline blueprint synchronization or issue-flagging workflow found in `src/`.

## 3. Prioritized confirmed findings

Priority P1 means address before public production use or before relying on affected safety outputs. P2 means a significant workflow, data-isolation, reproducibility or specification issue. A passing audit probe below means the undesirable behavior was reproduced; it does not mean the feature is correct.

### F01 — P1: Public deployment uses development authentication

**Observed:** The live API reports `env: development`. `render.yaml` explicitly sets development mode and debug on. Both apps call `/auth/dev-login`. Planner sign-in checks the email/account status, then returns the stored Firebase UID; it does not validate the supplied password. Both registration forms ask for passwords, but their thunks submit only names, email and a client-generated `dev-uid-...`. No real Firebase client sign-up occurs. The locally configured Firebase credentials path does not exist.

**Impact:** A password-looking interface does not provide password-based planner authentication. Development-only premium upgrades are also enabled by this environment. The deployment is exposed to the internet while using prototype access controls.

**Required correction:** Complete real authentication end to end, including verified identity binding during registration, before switching to production. Merely changing `ENV` will break the current clients: production disables dev-login and the code has no working alternative client sign-in flow. Production admin sign-in also needs an actual supported path: dev challenge endpoints are disabled there, while the middleware rejects an admin coming through the Firebase branch. Password changes and session listing/revocation currently return 501.

Sources: [web auth](D:/Development/VenFlo/venflo-web/src/store/authSlice.js:32), [mobile auth](D:/Development/VenFlo/venflo-mobile/src/store/authSlice.ts:27), [backend sign-in](D:/Development/VenFlo/backend/app/auth/router.py:117), [registration](D:/Development/VenFlo/backend/app/auth/router.py:63), [auth middleware](D:/Development/VenFlo/backend/app/auth/middleware.py:116), [deployment](D:/Development/VenFlo/render.yaml:12).

### F02 — P1: Administrator “2FA” is a predictable clock code

The second step concatenates the Manila hour, minute and day and accepts adjacent minutes. It contains no per-admin secret or possession factor. Knowing the time is sufficient to calculate it; a signed challenge does not turn that code into an independent authentication factor. No attempt limiter was found on these auth endpoints.

Replace it with secret-based TOTP, a passkey, or provider-backed MFA, including attempt limits and recovery. Describe the present mechanism as a demo challenge until replaced. Source: [time-code implementation](D:/Development/VenFlo/backend/app/auth/security.py:48).

### F03 — P1: Applying a photo capture invents an entrance and an exit

When the project has no doors, `apply_capture` inserts a 1.2 m entrance and a 0.91 m exit at calculated wall positions. It then marks the capture confirmed. These are not measurements of the photographed room and carry no unverified/confirmation flag. The isolated probe reproduced both inserted openings.

Compliance and simulation read those doors as geometry, so resulting exit counts, widths and travel routes can describe openings that do not exist. Require the planner to identify and verify actual openings before safety assessment, or explicitly retain them as unverified suggestions and suppress an affirmative assessment. Preserve source and verification state downstream.

Source: [capture application](D:/Development/VenFlo/backend/app/capture/router.py:705), especially [door defaults](D:/Development/VenFlo/backend/app/capture/router.py:733).

### F04 — P1: Rule-change synchronization misses many commits and rollbacks

The server broadcasts `MAX(Frcode_Version)` across independently versioned rules. The web listener ignores events with `version <= lastVersion`. The live database has one rule at version 29 while most others are at versions 1–9. Editing a different rule, for example v2 → v3, leaves the global maximum at 29, so an already-connected client discards the event. Rollbacks may also decrease a version and be discarded.

The browser probe sent versions `29, 29, 28, 30`; callback counts were `1, 1, 1, 2`. This confirms that later equal/lower-version change messages do not refresh rules. New HTTP checks still load current database rules; the defect affects timely client refresh and can leave displayed references/check state stale.

Use a durable, monotonically increasing ruleset revision independent of individual rule history, or a complete ruleset fingerprint with appropriate reconnect handling. Sources: [server stamp](D:/Development/VenFlo/backend/app/realtime.py:181), [client suppression](D:/Development/VenFlo/venflo-web/src/utils/rulesLive.js:40).

### F05 — P1: Invalid safety thresholds can be committed

Single and bulk edit request models accept unrestricted floats, and the database has no positive-value check for `Frcode_Value`. Probes confirmed that zero and negative values pass request validation and that a zero occupant-load factor causes `ZeroDivisionError` in the compliance engine. Other impossible values could distort safety results without crashing.

Validate finite, metric-appropriate ranges on the server and add suitable database constraints. Return a clear 422 instead of accepting an unusable ruleset. Sources: [edit models](D:/Development/VenFlo/backend/app/admin/router.py:264), [division in compliance](D:/Development/VenFlo/backend/app/compliance/router.py:890).

### F06 — P1: Files and job state are local despite cloud-storage claims

Capture photos use `backend/media`, reports use `backend/storage/reports`, recordings use `backend/storage/simulation`, and job state uses local SQLite/files. `render.yaml` declares no persistent disk. No Supabase Storage implementation was found; a bucket setting or installed GCS package does not establish storage integration.

Database metadata can survive while its photos, recordings or immutable exports disappear after an ephemeral filesystem is replaced. A historical report download returns 410 when its file is missing. Local SQLite also limits job durability/scaling to the host that owns it.

Move durable artifacts to implemented object storage with access controls, or configure and verify persistent storage explicitly. Test redeployment and restoration. Sources: [photos](D:/Development/VenFlo/backend/app/capture/storage.py:18), [reports](D:/Development/VenFlo/backend/app/reports/storage.py:11), [recordings](D:/Development/VenFlo/backend/app/simulation/storage.py:12), [job manager](D:/Development/VenFlo/backend/app/simulation/jobs.py:1), [Render setup](D:/Development/VenFlo/render.yaml:1).

### F07 — P2: Project duplication omits placed assets and bypasses the project cap

`duplicate_project` copies project metadata/custom geometry and creates initial version history, but never reads or copies `AssetPlacement` rows. It also omits the free-tier limit enforced by normal project creation. The isolated probe confirmed the function adds only a Project and performs no capacity/placement query, even for a free user.

Copy placements in the same transaction, define which historical outputs should remain separate, and apply a shared project-admission check to both create and duplicate. Consider concurrent create requests too: the normal cap check is a count followed by insertion without an owner-level lock.

Source: [duplicate endpoint](D:/Development/VenFlo/backend/app/projects/router.py:215), [normal cap](D:/Development/VenFlo/backend/app/projects/router.py:71).

### F08 — P2: Premium asset access is filtered in the catalogue but not enforced on placement

The asset-list endpoint hides Pro assets from free users. Placement creation accepts an asset ID without checking `Asset_IsPro` against the caller's tier. The architectural validator checks footprint geometry only, and returns immediately for older/custom layouts without `floorplan`. A caller who knows a Pro asset ID can therefore bypass catalogue filtering through the write path.

Validate asset existence and entitlement on placement create/update and other asset-producing operations, not only list responses. Sources: [placement creation](D:/Development/VenFlo/backend/app/canvas/router.py:327), [validator](D:/Development/VenFlo/backend/app/canvas/router.py:379).

### F09 — P2: Personal reference state is shared across all planners

`toggle_pin` changes `FireCodeArticle.FrcA_IsPinned` on the shared article. `toggle_guideline_item` changes `GuidelineItem.CmpI_Done` and the shared stage status. Neither stores state by user or project. One planner's bookmark or completed checklist therefore changes another planner's view.

Keep article/guideline content global, but store bookmarks per user and checklist completion per project or user, according to the intended workflow. A filing/readiness checklist should not become complete for a second event because the first planner checked it off.

Sources: [pin mutation](D:/Development/VenFlo/backend/app/kb/router.py:52), [checklist mutation](D:/Development/VenFlo/backend/app/kb/router.py:148).

### F10 — P2: Operational/security settings do not implement the promised behavior

Admin settings are held in `_admin_settings_store`, reset on process restart, and differ between workers. Searches found no backend enforcement of `maintenanceMode`, `sessionTimeout`, `ipAllowlisting` or alert thresholds beyond storing/returning them. System-log alert settings are dispatched into client state. These controls should not imply active maintenance protection, access restrictions or notification automation.

Persist intended settings and connect them to actual middleware/jobs, or clearly disable unsupported controls. Source: [in-memory settings](D:/Development/VenFlo/backend/app/admin/router.py:225).

### F11 — P2: Migration bookkeeping can claim unapplied migrations succeeded

If a database has a `project` table but no tracking rows, `init_db.py` inserts **every current migration filename** without running the migrations or inspecting their effects. An older partially provisioned database can then be called up to date while missing columns and constraints.

The inspected database records migrations 001–029, but not 030, although `notification.notif_meta` already exists and matches the model. This is a bookkeeping mismatch, not a presently missing-column failure. Do not blindly rerun all migrations or rewrite history; verify schema effects, establish an explicit baseline, and reconcile tracking deliberately. Include a reproducible migration step in deployment; Render's start/build commands do not apply migrations.

Source: [backfill logic](D:/Development/VenFlo/backend/init_db.py:105), [migration 030](D:/Development/VenFlo/backend/migrations/030_notification_meta.sql:1).

### F12 — P2: Refreshing a protected deep link loses the requested destination

Auth starts at `idle`; `ProtectedRoute` waits only for `loading`. Before the parent's restore-session effect runs, the route redirects to login. Once the token is restored, the public guard redirects to the dashboard. In a browser with a mocked valid session, opening `/planner/projects/999/editor` settled at `/planner`.

Add explicit bootstrap state, wait before redirecting, and preserve the intended destination. Mobile already uses a bootstrap flag and can serve as a reference. Source: [web guard](D:/Development/VenFlo/venflo-web/src/features/auth/RouteGuards.jsx:6).

## 4. Actual database versus revised ERD/data dictionary

The live schema contains **22 application tables**, plus `schema_migrations` and PostGIS `spatial_ref_sys`. The revised dictionary lists **16 domain tables**, including a new `Venue` entity. All expected columns of the current 22 ORM models exist in the live database. The only unmapped application column detected was `simulationrun.sim_hazard`, intentionally retained by the code after removing the feature.

| Area | Revised manuscript | Actual code/database | Required reconciliation |
|---|---|---|---|
| Physical venue | Separate `Venue`, linked to VenueType and VenueCapture | No `venue` table or model; project has venue name/template, capture belongs directly to project | Implement the reusable physical-venue entity or revise ERD/narrative to the project-scoped design |
| User identity | `User_Password` hash in dictionary | Firebase UID, role, tier, preferences, company, avatar, 2FA flag; no password column | Use a real identity provider and document external credential ownership, or implement local password auth deliberately |
| Project template | Dictionary shows `Proj_VenueType` text; narrative says a selected VenueType | Actual `Vntyp_ID` FK | Make the FK explicit in dictionary/ERD |
| Project status | Safe / Warning / Violation | Lifecycle statuses such as draft/active/completed; safety is separately scored/reported | Separate lifecycle state from compliance assessment |
| Notification ownership | ERD/narrative says Project → Notification; dictionary says `User_ID` | Direct user FK; project/run context in action links and JSON metadata | Resolve the manuscript's own contradiction; user recipient plus optional project FK/context can support project and global updates |
| Analytics cardinality | At most one FlowAnalyticsReport per run | `Sim_ID` FK is not UNIQUE; ORM relationship is a collection | Add a unique constraint if one-to-one is intended; currently 112 runs/112 reports and no duplicates observed |
| Additional entities | Not fully represented in revised dictionary | Rule versions, project versions, articles, guidelines/items, project mutes, assistant planning sessions | Document persisted support entities and their relationships |
| Geometry | PostGIS presented as the active spatial store | Four geometry columns exist, but **all four have zero populated rows** | Describe JSONB/numeric local coordinates and Python geometry processing accurately; implement PostGIS persistence only if required |

All four PostGIS geometry columns have SRID 4326, which denotes geographic longitude/latitude. Floor-plan coordinates are local metres. If spatial columns become active, use an explicit appropriate coordinate convention/SRID; do not write local metre coordinates as longitude/latitude. No runtime PostGIS spatial queries were found in the reviewed application paths; current computation uses Python/Shapely and JSON geometry.

Observed row counts at inspection: **18 users, 70 projects, 237 placements, 25 capture records, 12 captured photos, 112 simulation runs, 112 analytics records, 22 report records**. These counts include retained/historical records and do not imply every project is active or complete. No personal record contents were exported.

The 22 application tables are: `User`, `venuetype`, `project`, `asset`, `assetplacement`, `venuecapture`, `capturedphoto`, `firecoderule`, `firecoderuleversion`, `complianceviolation`, `simulationrun`, `flowanalyticsreport`, `sharedlink`, `notification`, `systemlog`, `report`, `firecodearticle`, `complianceguideline`, `guidelineitem`, `projectversion`, `userprojectmute`, `assistantplanningsession`.

## 5. Manuscript and implementation alignment

### Mobile scope needs one explicit decision

The scope states that mobile is for viewing/light annotation and that live simulation is web-only. The revised module tables explicitly list mobile simulation configuration/execution and auto-fix. The code follows those expanded module tables: it starts server jobs and can change a layout through auto-resolve. This is an internal specification conflict, not simply a missing feature.

Choose the intended mobile capability set, then align the scope, program workflow, use cases, UI descriptions, module list and tests. If mobile remains view-only, auto-resolve apply is outside that definition. If mobile execution is intended, document that simulation runs on the shared backend while the phone configures/displays it.

The manuscript also describes guided venue capture in the companion app, while the mobile code has no camera/image-picker capture flow. Offline sync and issue flagging appear in older repository specifications but were not found as working mobile workflows. Treat them as unimplemented requirements only where the final agreed scope still includes them.

### Technology claims exceed the current setup

| Claim | Evidence from current setup |
|---|---|
| Socket.io synchronization | Native FastAPI/browser WebSockets; no Socket.io client dependency |
| Express routing | Unified FastAPI service; revised stack narrative correctly says one Python backend, but software-spec prose still mentions Express |
| Firebase authentication | Backend verifier exists; app clients use dev login/generated UIDs; live environment is development |
| Firebase push/realtime | In-app database notifications and polling/focus refresh; no implemented device push delivery found |
| Supabase Storage | Supabase database is real; files are stored locally, with no storage adapter found |
| PostGIS processing | Extension installed, geometry columns empty; Python geometry processing is active |
| Space Syntax Engine | No distinct space-syntax implementation or integration/choice/isovist output found; routing/accessibility geometry should not be presented as a validated Space Syntax engine |
| Full RSET calculation | Engine explicitly separates evacuation movement time and leaves full RSET/ASET unmodelled; manuscript should use the measured term |
| Android 5+ | Installed React Native declares minimum SDK **24**, corresponding to Android **7.0+**; verify the final APK's manifest before publishing device requirements |

### Capture scale provenance must survive into safety assessment

The revised stack says scale is anchored to a planner-confirmed known-length reference. The code additionally offers an estimated reference path. That path is marked estimated during capture, but photo application stores only `{kind: "photos", capture_id: ...}` in project provenance. Geometry limitations explicitly recognize estimated **blueprint** scale; the photo path does not preserve the equivalent flag there.

Even if estimate warnings are visible during capture, downstream reports need that qualification. Preserve scale basis, reference values and verification state on the applied project/version and in generated reports. Keep measured, estimated and demo-derived geometry distinguishable throughout the workflow. The optional demo-dimensions setting was not present in the inspected local `.env`; its deployed value was not inspected.

### Test tables are not equivalent to execution evidence

The manuscript's testing introduction explicitly frames verification as documentation-based/simulated, yet many rows say “Performed as Expected / PASSED.” Those rows must be labeled with the method actually used. They do not establish that current executable tests or real-user tasks all pass. Update the results section with dated runtime evidence, outstanding failures and the precise build tested.

## 6. Feature coverage and useful existing safeguards

| Capability | Current assessment |
|---|---|
| Profiles, avatars, preferences | Shared API persistence exists; web/mobile UI present |
| Project CRUD and version history | Implemented; duplication has the defects above |
| Web venue/asset editing | Substantial Konva workspace, structural editing, selection/history and autosave coverage |
| Photo and blueprint capture | Real Gemini/OpenCV pipeline and review/apply paths; live AI availability/accuracy not exercised in this audit |
| AI placement assistant | Gemini language parsing plus deterministic constraint execution; explicit deterministic fallback exists |
| Compliance | Deterministic checks, occupancy confirmation, rotated footprints, clearances/travel traces, report generation; not a complete building-code assessment |
| Multi-room handling | Current engine intentionally reports occupant-load assessment as not evaluated without room-specific verification; safer than presenting a facility-wide pass |
| Auto-resolve | Preview/apply/undo paths exist, including mobile; review separates layout, venue and event changes |
| Simulation | JuPedSim primary with builtin fallback, background workers, cancellation/timeouts, reproducibility/quality metadata and stored playback |
| Reports | PDF/CSV generation, source metadata and immutable bytes; durability depends on correcting local storage |
| Public sharing | Token generation, hashed passcodes, throttling, ownership guards and revocation; soft-deleting a project also revokes shares |
| Regulatory updates | Versioned commits, notification/application workflow; live version-stamp defect needs correction |
| Admin health | Actual read-only API/database/rule probes, distinct from the public liveness endpoint |

Existing ownership helpers consistently scope projects, simulation runs and reports to their owners and exclude soft-deleted projects. Premium checks exist on major compute/export routes. These are valuable controls, but they rely on trustworthy authentication and do not eliminate the specific write-path gaps above.

Existing simulation validation artifacts include RiMEA and Wuppertal cases. `production_integrity.json` explicitly says `venue_validated: false`; generic verification must not be described as measured accuracy for the target venue. This review inspected those artifacts but did not rerun the separate validation runners or independently validate their empirical comparison data.

## 7. Automated failure triage

### Backend: 9 failures

Seven failures expect multi-room occupancy status `warn`, while current code deliberately returns `not_evaluated`, suppresses a complete assessment and requires room-level verification. These are stale expectation conflicts with the present conservative behavior; do not weaken the engine merely to restore the previous label.

One blocked-admin test sends a raw UID and expects 403. Current middleware rejects raw-admin-UID authentication first and returns 401. Update the fixture to use an appropriate signed admin session before testing blocked-account behavior.

One analytics calibration test calls the endpoint with `db=None` while the current endpoint performs an ownership lookup using `db.execute`. Update the test's ownership/database fixture; this failure alone is not proof that saved analytics fail with a real session.

### Web: 25 failures in 8 files

| Test file | Failures | Initial interpretation |
|---|---:|---|
| `OccupancyE2E.test.jsx` | 13 | Mostly labels, expected summary/rule-panel content and multi-room expectations; reconcile with current assessment behavior |
| `LayoutEditor.test.jsx` | 4 | Includes exact duplicate-text count, inspector visibility/tab structure and properties lookup; selection itself was not proven broken by the text-count failure |
| `DisplayManagement.test.jsx` | 2 | Save-error and unsafe-upload states need focused follow-up |
| `AccountSettings.test.jsx` | 2 | Fixture lacks the `projects` reducer required by current component; production store does include it |
| `AdminDashboard.test.jsx` | 1 | Review-indicator display expectation |
| `AdminVenueTemplateCanvasEditor.test.jsx` | 1 | Expected save callback was not reached; follow up with current validation/form setup |
| `PlatformHealthOverview.test.jsx` | 1 | Stale-data copy/age expectation |
| `ChallengerM2Stress.test.jsx` | 1 | Multi-room capacity-suppression presentation expectation |

Counts and traces are preserved in the log. Not all 25 have been established as runtime defects; update obsolete fixtures/selectors, then investigate remaining failures. The lint errors are also tooling-specific: the React hooks rule interprets Playwright's fixture callback named `use` as a React hook. Scope the rule correctly for Playwright fixtures instead of treating those callbacks as application hooks.

The existing Playwright suite is not a trustworthy full acceptance gate yet. Its admin helper still navigates to `/2fa` and enters a fixed code, while current sign-in uses a server challenge and login popup. Several fixtures depend on seeded accounts or a hardcoded project ID. Some broad controls tests swallow click failures. Full E2E was not run against the shared database because it includes mutations; create a disposable, isolated test database/environment and make fixtures track current auth behavior.

## 8. Recommended completion order

1. **Protect the public service:** implement real planner/admin authentication and MFA; remove development access from the public deployment after the clients support production login. Verify registration identity binding, password/reset flow and session expiry/revocation.
2. **Protect the meaning of safety outputs:** remove unverified door defaults from affirmative assessments; preserve scale provenance; reject invalid rule values; replace the ruleset change stamp.
3. **Protect stored work:** implement durable artifact storage, verify redeploy/restore behavior, repair duplication and enforce tier rules on writes.
4. **Separate personal/project state:** move bookmarks/readiness completion to scoped tables; persist and enforce supported admin settings; reconcile migration tracking without pretending unapplied files ran.
5. **Settle the final specification:** decide mobile scope and the physical Venue entity; regenerate ERD/data dictionary from the accepted implementation; correct stack, Android support, Space Syntax and RSET claims.
6. **Establish a reviewable acceptance baseline:** fix stale fixtures first, resolve remaining application failures, then run isolated end-to-end planner/admin scenarios and a physical Android smoke pass. Attach current outputs to the manuscript's test results.

The source document, older knowledge-base files and current code should remain separately versioned until these decisions are made. Changing one to match another without recording the intended final behavior would hide the discrepancies this audit found.
