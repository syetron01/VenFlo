# VenFlo web program workflow — implementation and revision notes

**Source:** the supplied diagrams.net model, reconciled with the web routes and the FastAPI handlers they call at repository commit `1fdec91`. **Scope:** planner and administrator browser sessions, plus the public browser-based Responder Brief. The companion mobile app is outside this revision. The diagrams describe implemented behavior; open revisions below are recommendations, not features shipped by this documentation change.

Open [the editable workflow](VenFlo_Web_Program_Workflow.drawio) in diagrams.net or use the [browser preview](VenFlo_Web_Program_Workflow_Preview.html). The diagram uses the original black-and-white shapes, right-angle arrows and lettered continuations. Rectangles are outputs; parallelograms are inputs. Each has one incoming and one outgoing arrow. Diamonds have one incoming arrow and exactly two branches, Yes and No. Cylinders mark database writes. There is one START and one END across the whole workflow. Lines rejoin between shapes, and off-page connectors always go to another figure. Match a departure such as `A · 3.2` with `A · In` in Figure 3.2.

For **Extras → Edit Diagram**, paste the [first figure XML](VenFlo_Web_Program_Workflow_Paste.xml) or extract the [individual figure XML files](VenFlo_Web_Workflow_Figure_XML.zip) and apply one model per page. Copy the entire model or drop the XML file into the dialog. Use **File → Open From → Device** to open all 14 pages together with clickable figure links.

| In the pasted workflow | In the revised figures |
| --- | --- |
| Overview, notifications and projects form a chain of Yes/No questions. | The dashboard is a hub. Notifications, references and settings are independent tools. |
| New projects pass through one photo-to-layout sequence. | Custom, AI-assisted and capture are separate paths. Capture further separates photos from blueprints, with distinct review and apply steps. |
| Autosave leads to a simulation dropdown, then a heatmap or a report. | The editor has a write/retry loop and named version history. Compliance and simulation can be opened independently. Simulation has a job lifecycle; analytics can be stale; report history and public sharing have different sources. |
| AI rule lookup and a “BFP-compliant audit.” | Database rule values drive deterministic checks. AI chat explains findings. Exported assessments are preliminary. |
| Admin operations imply working role reassignment, log flushing and ruleset-wide rollback. | The admin figures show the wired writes, the UI paths that currently do not submit, and the actual single-rule rollback target. |

## Figure-by-figure implementation

### 3.1 — Web entry and planner dashboard

The public browser routes are landing, login and register; the public responder route is covered in Figure 3.8. Registration validates the form, sends names, email and a browser-generated development UID, sets the returned session context and goes directly to the planner dashboard. Development sign-in looks up the account; the planner password displayed in the form is not verified by that endpoint. A blocked or rejected login stays at the form. An admin gets a challenge instead of the full session token and continues to Figure 4.1.

The app attempts to restore the profile on reload. The role guard separates the planner and admin shells; the API client clears authentication and redirects to login after an unauthorized response. The dashboard displays overview and recent projects immediately. From it, Projects, Notifications, Regulations, Settings and Sign out are independent navigation choices.

**Reuse:** use the existing route guard, auth slice and shared API client for any new protected page. Keep initial profile restoration distinct from an unauthenticated state when revising deep-link behavior. Sources: [routes and session handling](../../venflo-web/src/App.jsx), [route guards](../../venflo-web/src/features/auth/RouteGuards.jsx), [auth actions](../../venflo-web/src/store/authSlice.js), [auth API](../../backend/app/auth/router.py).

### 3.2 — Project selection and setup

The Projects list supports search and filters. A project opens the editor, and its menu exposes reports, edit details, duplicate and removal. New Project from the list opens the dashboard's creation modal. The modal gathers a name and expected guests, with venue name and event date, plus the setup method's optional template or capture source. It sends a draft with occupancy classification unconfirmed. The server validates ownership on project access and the selected template on creation, enforces the two-active-project limit on ordinary Free creation, and creates the initial version with the project.

| Setup choice | What happens next |
| --- | --- |
| Custom | Open the editor. An optional venue template supplies the starting geometry; without one, define the room in the workspace. |
| AI-assisted, Premium | With a template, the creation flow invokes the heuristic solver with generation enabled, then shows Review & Confirm. Without a template, Review & Confirm opens first so the planner can describe the room to the assistant. A solver failure after creation leaves an existing project that can be opened manually. |
| Captured photos, Premium | The source selector offers four-corner photos or a blueprint image. Project creation happens before the upload workflow. |

**Reuse:** share the create form and project action thunks across dashboard entry points. Handle create failure separately from a follow-on solver failure so Retry does not accidentally create a second project. Sources: [creation modal](../../venflo-web/src/features/planner/Dashboard.jsx), [project list](../../venflo-web/src/features/planner/ProjectList.jsx), [review](../../venflo-web/src/features/planner/ReviewConfirm.jsx), [projects API](../../backend/app/projects/router.py).

### 3.3 — Photo and blueprint capture

**Photos:** reopen the project's capture session at the relevant step. Upload and review the four labeled corner photos, then continue explicitly to calibration. Confirm the reference endpoints and length; the UI distinguishes measured scale from an estimated one. A photo replacement can invalidate calibration, and wall-outline changes invalidate generated results. Generate the draft only after the required inputs are available. If the analysis flags unusable photos or requires wall traces, retake or trace the indicated corners and regenerate. **Use these dimensions** writes to the project, then opens Review & Confirm. The backend can insert default entrance and exit geometry when no doors exist. Check those openings against the venue before using the plan for a safety review.

**Blueprint:** upload a plan image. For a photo of a paper plan, mark the four sheet corners and enter the sheet dimensions before straightening and analyzing it. A plan export takes the direct analysis path. Review the generated geometry and scale against the source, including walls, rooms, openings and detected labels. Correct draft geometry or source labels and save the new draft revision; the UI clears the prior confirmation after a revision. Blocked quality cannot be approved. Approving the current revision applies it and opens the editor's venue panel. Replacing the capture source with a draft present prompts for discard; the already applied floor plan remains in place.

**Reuse:** keep capture draft state separate from the saved project, and key approval to the reviewed revision. Preserve source, calibration provenance and review status in any new import path. Sources: [upload flow](../../venflo-web/src/features/planner/UploadVenue.jsx), [scale](../../venflo-web/src/features/planner/CaptureScale.jsx), [blueprint upload](../../venflo-web/src/features/planner/BlueprintCapture.jsx), [blueprint approval](../../venflo-web/src/features/planner/BlueprintReview.jsx), [capture API](../../backend/app/capture/router.py).

### 3.4 — Layout Editor, assisted editing and version history

The editor loads project geometry, placements and the asset catalog. Venue tools edit boundaries, walls, doors and other structure; asset tools place, transform and remove objects. Geometry and placement saves are separate. The placement queue preserves local edits on failure and exposes retry. Actions that need current server data, including Save Version and Auto-Arrange, call the editor's flush path first. The layout may look updated on the canvas before the write succeeds.

Save Version previews the changes and current metrics, requires a usable layout, and writes a named version record. Version History reads saved records; CSV export is Premium. The web version history is not a restore screen. In the assisted path, a layout-changing chat turn or editor Auto-Arrange can present a candidate and relevant checks. Review the preview before applying. If the layout changed, regenerate or review the refreshed proposal. Distinguish successful apply, failed write and optional undo; a preview score is not a verdict for the saved layout.

**Reuse:** use the geometry controller and placement queue rather than writing directly from new canvas controls. Keep undo, named versions and unsaved edits separate. Reuse the proposal preview/apply flow for any new assisted mutation. Sources: [editor](../../venflo-web/src/features/canvas/LayoutEditor.jsx), [placement queue](../../venflo-web/src/features/canvas/placementAutosave.js), [layout assistant](../../venflo-web/src/features/planner/LayoutAssistant.jsx), [save version](../../venflo-web/src/features/planner/SaveVersionModal.jsx), [version history](../../venflo-web/src/features/planner/VersionHistoryModal.jsx).

### 3.5 — Constraint Analysis

Confirm expected occupancy and the applicable classification, and review the geometry and designated exits. Run a check explicitly or enable the real-time auditor. The API loads the saved layout and active rule values and persists findings from deterministic checks. Interpret **Passed**, **Needs review**, **Flagged** and **Not assessed** individually; a missing or unsupported input does not count as a pass. The Clearance Review and Egress Trace use current check inputs, and the UI marks their overlays stale after a relevant change. No designated exit or no reachable route can produce a finding without a drawable trace.

Address findings manually or use Premium Auto-Resolve. Preview the candidate actions, select changes, review the projected effect, and apply. The screen reloads placements and findings and offers immediate undo for that applied plan while the inverse is available. The separate compliance chat explains findings and references; it does not determine the engine's verdict. Report export is a preliminary assessment.

**Reuse:** route all evaluation through the same deterministic input loader and check service. Carry rule identity, input revision and per-check status into new displays. Keep the direct preliminary audit export separate from the saved Reports flow. Sources: [constraint analysis](../../venflo-web/src/features/compliance/ConstraintAnalysis.jsx), [Auto-Resolve modal](../../venflo-web/src/features/compliance/AutoResolveModal.jsx), [checks and audit API](../../backend/app/compliance/router.py).

### 3.6 — Simulation setup, job lifecycle and replay

Load server capabilities for the saved project. Choose **Arrival & Settling**, **Circulation & Activity**, **Disperse** or **Evacuation**. Set the population and relevant inputs: arrival window, activity counts and destinations, departing count/window, or assumed pre-movement delay. Check that the configured scenario has usable geometry, entrances/exits and applicable destination assets. Correct the configuration or return to the editor if the project cannot support the scenario. A passing compliance score is not a prerequisite to opening this web route.

Submit the job, retain its ID and poll for queued, running, saving and terminal status. The browser can reattach to a known/latest job and can request cancellation. Cancelling is an intermediate state; cancelled and failed jobs do not become successful run entries. On completion the browser fetches the saved result and plays back the recording, with optional in-app completion notification. Review spawn failures, coverage and other model caveats with the playback. The evacuation scenario models movement with an assumed delay; it does not simulate smoke, detection or alarm behavior.

**Reuse:** adopt the existing submit/status/result/cancel endpoints for long work, rather than blocking on a single request. Keep failures, cancellation, recoverable transport errors and empty results distinct. Sources: [simulation screen](../../venflo-web/src/features/planner/Simulation.jsx), [job polling](../../venflo-web/src/store/simulationSlice.js), [simulation API](../../backend/app/simulation/router.py).

### 3.7 — Analytics, export and report history

Choose a completed run in Flow Analytics. With no runs, show the current layout and a simulation entry point. With a saved run, load its metrics, heatmap, bottlenecks and crowd charts. If the stored layout signature no longer matches, identify the older results, suppress the heatmap overlay and offer a rerun. The screen can export run CSV directly or generate a Heat Map PDF. In Reports, Project Statistics offers PDF/CSV; Compliance Audit offers PDF; Heat Map offers PDF/CSV for a selected run. Generation is Premium. The Reports API associates the output with its source version or source run where applicable and saves the generated bytes. History downloads retrieve the saved bytes and return an error if the file is missing.

**Reuse:** keep project version, selected run and generated report IDs distinct. Label historical data at its point of use and preserve the distinction between run CSV and a saved report. Sources: [Flow Analytics](../../venflo-web/src/features/planner/FlowAnalytics.jsx), [Reports](../../venflo-web/src/features/planner/Reports.jsx), [report generation and source metadata](../../backend/app/reports/service.py), [history/download](../../backend/app/reports/router.py).

### 3.8 — Share Layout and the public brief

From Share Layout, the owner generates the active project link with an optional passcode, previews it, copies its URL or downloads a QR poster. Updating or removing the passcode keeps the token; generating a replacement revokes the previous link. Revocation disables the link. A responder opens `/r/:token` without signing in. The public metadata call checks link validity and whether a passcode is needed; the brief call enforces the passcode where configured and can throttle failed attempts. Invalid or revoked links show an error. The brief loads current project geometry and safety data, with simulation information if associated and available; it is not the immutable file generated by Reports.

**Reuse:** keep owner management endpoints separate from the public read route; expose only passcode-needed status before unlocking. Do not turn the public token into an edit credential. Sources: [owner share screen](../../venflo-web/src/features/share/ShareBrief.jsx), [public brief](../../venflo-web/src/features/share/ResponderBrief.jsx), [share API](../../backend/app/share/router.py).

### 3.9 — Planner utilities

The planner shell fetches in-app notifications and refreshes them periodically and when returning focus. In Notifications, filter, open, mark read, dismiss or follow an action link. For a regulatory update, choose the owned projects to recheck and apply; the server evaluates those projects and records the acknowledgement. This is distinct from viewing a Fire Code article. The references screen offers search, article pinning and occupancy factors. The guidelines screen shows filing stages and checklist items; pins and completed items currently update shared records.

Account settings save profile information. Preferences save theme, locale/time settings and alert selections; a stored alert toggle is not proof of email or push delivery. Password change and session-management APIs are unsupported in this build. Sources: [planner shell](../../venflo-web/src/layouts/PlannerLayout.jsx), [notifications](../../venflo-web/src/features/planner/Notifications.jsx), [notification API](../../backend/app/notifications/router.py), [references API](../../backend/app/kb/router.py), [profile](../../venflo-web/src/features/planner/AccountSettings.jsx), [preferences](../../venflo-web/src/features/planner/Preferences.jsx).

### 4.1 — Admin sign-in and dashboard

The development login checks the configured administrator password, opens the second-step dialog, and verifies a signed challenge plus the six-digit Manila clock code. A rejected code keeps the user in the challenge; expiration requires starting again. Successful verification issues the admin session token. The dashboard shows the command center, recent activity and health status; Accounts, Logs, Fire Code Rules, Display Management, Settings and Profile are peer destinations. The clock code is a demo mechanism and does not establish independent, production-grade MFA.

**Reuse:** put new admin screens in the guarded shell and enforce the admin role at the API. Sources: [login dialog flow](../../venflo-web/src/features/auth/Login.jsx), [challenge verification](../../backend/app/auth/router.py), [clock-code implementation](../../backend/app/auth/security.py), [admin dashboard](../../venflo-web/src/features/admin/AdminDashboard.jsx).

### 4.2 — Accounts and system logs

The directory filters users by status, role and search text. New Account sends name, email and role; it creates an account record and audit entry, with no real temporary password issuance. Block/unblock sends status updates to the API, including one request per selected account for bulk changes. The API supports changing a role, but the current **Confirm Reassignment** handler only closes the modal and clears selection. Per-account audit lookup requests logs for that user.

System Logs filters the events already loaded by the admin shell, shows details, and exports the filtered rows as a browser-generated CSV. The visible refresh button animates without fetching a new list. The alert threshold dialog updates client state. The Flush button is enabled for `FLUSH`, but the handler accepts `flush logs`; it also dispatches a local reducer rather than the server thunk. The chart treats this as a blocked web path, even though the backend has a flush endpoint. Sources: [accounts](../../venflo-web/src/features/admin/ManageAccounts.jsx), [logs](../../venflo-web/src/features/admin/SystemLogs.jsx), [admin state and thunks](../../venflo-web/src/store/adminSlice.js), [admin API](../../backend/app/admin/router.py).

### 4.3 — Rule commit, history summary and rollback

Changing a numeric value stages it in the browser. The commit modal displays the old/new diff. Confirm sends the changed rules in one bulk request; success archives the prior values, updates the active rules, and creates in-app regulatory notices for active recipients. The client reloads rules and clears staging on success, or retains the edits with an error on failure. A WebSocket broadcast attempts to refresh other clients; clients can skip an event if the maximum per-rule version remains equal or drops.

The Version History dialog lists version information from current rule rows; a separate per-rule archive API exists but the modal does not call it. The rollback button targets the first listed rule. The API restores its latest archived value and broadcasts an update if successful. The web handler optimistically changes local state and does not surface an API failure in the modal. It does not roll back the full database or recheck all projects on demand.

**Reuse:** keep stage, review, atomic write and refresh as separate states. Any future safety-rule editor should use server-side metric validation and show the actual persistence result. Sources: [rule screen](../../venflo-web/src/features/admin/FireCodeRules.jsx), [bulk commit, rollback and archive API](../../backend/app/admin/router.py), [server broadcast](../../backend/app/realtime.py), [web listener](../../venflo-web/src/utils/rulesLive.js).

### 4.4 — Display Management

The asset tab manages catalog entries: name, category, dimensions, behavior, artwork and tier. For deletion, confirm the target; the API refuses deletion if an asset is in use. The venue-template tab manages reusable dimensions and structure, including rectangular or polygonal layouts, walls, openings and fixed features. It can duplicate templates and delete them after confirmation. Save errors should retain the editor or the current catalog. These writes change catalog/template data rather than editing a selected planner project.

**Reuse:** use the existing asset behavior and artwork controls, venue geometry tools and API validation when adding a catalog action. Sources: [display management](../../venflo-web/src/features/admin/DisplayManagement.jsx), [venue type editor](../../venflo-web/src/features/admin/VenueTypeEditor.jsx), [template canvas](../../venflo-web/src/features/admin/AdminVenueTemplateCanvasEditor.jsx), [catalog and placement API](../../backend/app/canvas/router.py).

### 4.5 — Health, settings and profile

Dashboard and Settings display real read-only health checks for API, database and rule loading. Inspect the returned status and check time; failed requests and degraded probes offer retry. Profile saves personal details and shows demo sign-in security information. Some settings update both the browser state and the backend's in-process settings store; other controls only change client state or show a confirmation. They do not establish persistent system policies, maintenance enforcement, session timeout, IP enforcement, real key rotation or database backup.

**Reuse:** use the existing API-backed health components and retain probe-level status when adding diagnostics. Sources: [admin settings](../../venflo-web/src/features/admin/AdminSettings.jsx), [profile](../../venflo-web/src/features/admin/AdminProfile.jsx), [health panel](../../venflo-web/src/features/admin/PlatformHealthPanel.jsx), [health and settings API](../../backend/app/admin/router.py).

## Reusable patterns and concrete next revisions

| Pattern observed in web | Replicate or revise | Acceptance check for a future code change |
| --- | --- | --- |
| Route guard plus server ownership/tier checks | Reuse the shared API client and server ownership helpers. Add an explicit session bootstrap state and preserve the requested URL. Centralize project admission across create and duplicate, and enforce Pro asset entitlement on placement writes. | A valid editor deep link reloads into the requested project; a second user's project is rejected; Free cannot exceed the same limit via duplicate or place a gated asset by ID. Define whether a true duplicate should include placements; current duplicate copies project metadata/geometry, not placements. |
| Draft → review → apply | Use this pattern for import, assistant changes, Auto-Resolve and rules. Include the source revision in the request and distinguish a preview from a saved result. Photo capture should flag default openings as unverified and prevent affirmative egress conclusions until verified. | Applying after a draft edit demands a fresh review; a failed apply leaves the saved layout intact; a photo estimate with unverified exits cannot yield a misleading passed assessment. |
| Debounced writes → flush → dependent action | Extend the existing editor queue when adding geometry or placement tools. Flush relevant writes before snapshot creation or dependent analysis. Surface pending, failed and saved states distinctly. | A rejected placement stays visibly unsaved and can be retried. Save Version cannot write a snapshot of a layout whose editor writes failed. |
| Submit → poll → terminal result | Follow Simulation's job ID and status pattern for long-running work. Preserve input identity in outputs and let users retry transport failures or reattach. | Reload during an active job resumes it; failed and cancelled jobs cannot appear as completed runs; a geometry change leaves older analytics identifiable and rerunnable. |
| Saved artifact versus live public view | Keep the source version/run on a report and the public token on the live brief. Retain or explicitly expire stored artifacts; show a missing-file error when bytes are gone. | The same report bytes download after a layout edit. The active QR shows the current layout; changing its passcode preserves the URL and replacing it invalidates the old token. |
| Stage → diff → commit → refresh | Validate rule ranges server-side; use a monotonically increasing ruleset revision. Wire the archived history view to the API and make rollback target an explicitly selected rule, with a surfaced result. | A non-increasing individual-rule version cannot hide a new ruleset change. Reject invalid or zero thresholds. Failed rollback leaves the displayed rule unchanged and shows an error. |
| Confirm → await API → reconcile UI | Apply the existing mutation/thunk pattern to role reassignment and log flush. Use one confirmation string, call the API, and reload the data after success. Keep alerts and security settings labeled as preferences until enforcement is implemented. | Role changes survive reload; log flush remains inert for wrong confirmation, persists on success and reports API errors; refresh actually reloads logs. |
| Shared reference content and private progress | Keep reference content global; persist pins per user and filing progress per user or project. Move demo authentication to verified identity and independent admin MFA before claiming production security. | One planner's pin/checklist changes do not affect another planner. Admin credentials and second factor are verified independently; unsupported password/session UI does not advertise success. |

For manuscript use, Figures **3.1–3.9** describe planner and public browser paths, and Figures **4.1–4.5** describe admin browser paths. Update neighboring captions and in-text figure references if importing these tabs into a manuscript with different numbering. Leave the previous manuscript and knowledge base intact until the revised figures are adopted.
