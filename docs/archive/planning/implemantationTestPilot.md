# VenFlo: Zero-Cost Test Pilot Implementation Plan

**Status:** Proposed; awaiting approval.  
**Prepared:** November 3, 2026 (Asia/Manila).  
**Deliverable:** A working web application and installable Android app for a small group of real users.  
**Budget:** PHP 0 in service subscriptions, using free allowances and existing hardware/internet where necessary.

Approval of this plan authorizes the implementation and verification described below. Creating this document does not change code, cloud resources, credentials, databases, or deployments. Paid services, paid upgrades, destructive resets, and store purchases are outside this approval.

## 1. Proposed pilot scope

- Use the existing React web app, Expo Android app, FastAPI backend, and PostgreSQL/PostGIS database.
- Provide individual, authenticated participant accounts and administrator-controlled pilot access.
- Allow approved participants to use existing premium features without collecting payment.
- Preserve projects, uploaded media, generated reports, completed simulations, and simulation job status across backend restarts and redeployments.
- Support a participant moving between web and Android using the same account and project.
- Retain existing compliance and simulation calculations, measurement warnings, and report limitations.
- Begin capacity verification with three simultaneous participants and one simulation calculating at a time. This is a proposed starting workload, not a measured capacity guarantee.
- Deliver an Android preview APK through a private download link. Testers do not need Node, a development server, or Expo Go.

This release does not add a mobile layout editor, full offline editing/synchronization, app-store publication, iOS distribution, payment processing, new simulation models, or research questionnaires. Existing mobile simulation screens will be checked and preserved; their presence does not imply that every web feature is available on mobile. Missing capabilities will be recorded explicitly rather than presented as working.

## 2. Findings that drive the implementation

These findings come from the local checkout. Cloud dashboard settings, subscriptions, account permissions, live availability, and the deployed commit still require verification.

| Area | Observed state | Required change |
| --- | --- | --- |
| Web and Android authentication | Both auth slices call `/auth/dev-login`; registration creates a development UID | Replace these flows with real Firebase authentication |
| Backend identity | Development mode can accept a raw UID as a bearer token; register/login accept client-supplied identity fields | Verify identity server-side and bind account creation/login to the verified token |
| Firebase credentials | The file referenced by the local backend configuration is absent | Configure a valid, protected service-account credential for the pilot backend |
| Deployment | `render.yaml` enables development mode and debug | Introduce a production-safe pilot configuration after real authentication is working |
| Endpoint configuration | Deployment documentation and mobile build settings contain different deployment addresses | Confirm one pilot API origin and one pilot web origin |
| Capture storage | Photos and blueprint originals/derived images use local media files | Move durable media to private object storage |
| Report storage | Generated PDF/CSV files use local server storage | Persist immutable report artifacts outside the backend filesystem |
| Simulation output | Full recordings and analytics payloads use local JSON files | Persist complete payloads in private object storage |
| Simulation jobs | Queue state uses local SQLite; request/progress/result files are local | Move authoritative job state to PostgreSQL; keep local files only as temporary worker scratch space |
| Live updates | Current implementation uses authenticated native WebSockets | Verify secure WebSockets and reconnect behavior against the actual deployment |
| Admin extra verification | Web includes a fixed-code demo 2FA flow | Remove the demo security claim and fixed-code dependency from the pilot |
| Android release | EAS preview profile already supports an APK and preview updates | Bind it to the pilot environment and build a stable release |
| Existing local changes | There are unrelated modified/untracked web test and configuration files | Preserve these changes and keep pilot implementation changes identifiable |

## 3. Proposed zero-cost services

| Component | Proposed service | Conditions |
| --- | --- | --- |
| Source and releases | Existing Git repository | Do not overwrite unrelated work or expose secret files |
| Web | Existing Vercel project on an eligible free plan | Confirm Hobby eligibility for the pilot; retain a free provider subdomain |
| API and simulation worker | Render Free initially | Must pass the capacity gate; accepts cold starts and hosting interruptions |
| Database | Supabase Free PostgreSQL with PostGIS | Prefer a separate free pilot project within the account's allowance |
| Durable files | Private Supabase Storage buckets | Proposed pilot substitution for GCS; requires actual storage integration |
| Identity | Firebase Authentication on Spark, using email/password | No SMS authentication, paid identity features, or billing upgrade |
| AI | Gemini Developer API free tier | Verify the selected model and actual account quota before enabling AI workflows |
| Android builds/updates | Expo EAS Free | Stay within the account's free build/update allowances |
| Logs and backups | Provider logs plus manual exports to existing storage | Do not assume paid monitoring or automatic recoverable backups |

Supabase's published free allowances include a 500 MB database and 1 GB file storage. Render Free sleeps after inactivity and has an ephemeral filesystem. Expo builds and Gemini requests are quota-limited. These allowances will be rechecked during setup; a free-tier restriction stops or limits the affected operation rather than authorizing an upgrade.

### Backend capacity fallback

If Render Free cannot run the existing simulation and image-processing workload within the accepted pilot limits, stop the Render rollout and report the measurements. The proposed PHP 0 fallback is a dedicated pilot backend process on an existing computer, exposed through a free HTTPS tunnel that passes upload, timeout, and WebSocket checks.

The fallback requires the owner to identify an available computer and testing hours. It must use the same pilot authentication, database, durable files, and job recovery behavior. It must not expose a general development server. Provider URL changes must be handled before distributing the APK; no promise of a stable free tunnel address is assumed. Existing computers incur their normal power/internet use.

If neither free hosting nor an available computer meets the workload, report that constraint. Do not quietly replace the simulation engine, remove a required feature, or purchase hosting.

## 4. Access and decisions needed from the owner

I will perform the technical setup wherever available sessions and permissions allow. The owner completes interactive sign-ins, verification codes, and provider actions requiring their identity. Secrets should be entered through local protected configuration or provider secret settings, not pasted into chat or committed.

| Access or decision | Owner involvement | Implementation work I handle |
| --- | --- | --- |
| Vercel and Render | Sign in or grant access to the intended projects | Verify plans, URLs, build settings, environment values, and deployments |
| Supabase | Sign in and select/create the free pilot project | Configure PostGIS, migrations, private buckets, access rules, and backend connectivity |
| Firebase | Sign in and select/create the Spark project; authorize credential creation | Configure email/password auth, client integration, backend verification, and participant provisioning |
| Google AI Studio | Sign in and authorize use of a free-tier API project | Configure a supported model, throttling, quota handling, and live checks |
| Expo | Sign in to the account owning the existing EAS project | Verify project ownership, channels, runtime compatibility, build settings, and APK |
| Participant access | Supply the approved participant email list and administrator identity | Provision accounts, assign pilot entitlements, and verify isolation |
| Fallback computer, if needed | Confirm the machine and availability | Set up the dedicated backend, tunnel, configuration, and readiness checks |

Unblocked local work can continue while an account step is pending. A deployment that depends on missing credentials remains unverified until access is available.

## 5. Implementation phases

### Phase 0: Establish a reproducible baseline

1. Preserve the current worktree and identify the baseline commit and existing unrelated changes. Use an isolated `codex/` branch/worktree where practical; do not reset, clean, or overwrite user work.
2. Inventory the deployed projects, active plans, resource allowances, API/web origins, database, and EAS project ownership without printing secrets.
3. Confirm backend Python/runtime compatibility and availability of the pinned native simulation dependencies on the target host. Verify the current JuPedSim solver rather than assuming a fallback is equivalent.
4. Run appropriate existing checks against a disposable test database. Capture failures already present before implementation; do not run destructive tests against participant data.
5. Establish the pilot database boundary. If a separate free Supabase project is unavailable, report the constraint before using an existing data-bearing database. Do not reset or repurpose that database silently.
6. Define one configuration source for pilot origins and prepare non-secret environment examples. Read the exact Expo SDK 57 documentation before changing mobile code, as required by `venflo-mobile/AGENTS.md`.

**Completion check:** Known baseline, protected local changes, confirmed free resources, and a disposable verification environment.

### Phase 1: Real identity and participant access

1. Integrate Firebase email/password authentication in web and Android. Implement account creation, sign-in, sign-out, password reset, session restoration, and ID-token refresh.
2. Keep Firebase account identity consistent with application profiles. Prevent a profile email change from silently diverging from the sign-in email; require the provider's appropriate reauthentication/verification flow for security-sensitive changes.
3. Update backend register/login to verify the token and obtain UID/email from trusted token/provider data. Ignore or reject conflicting client-supplied identity values.
4. Require verified credentials for API and WebSocket access. Keep backend ownership, role, blocked-account, and tier enforcement authoritative. Test account blocking and invalid/revoked sessions, including live connections.
5. Enforce the pilot email allowlist on the backend. Prefer administrator-provisioned accounts with password setup/reset links so only invited users gain application access. Do not store a participant password in the application database.
6. Assign approved participants premium access through a controlled administrator operation. Preserve free-tier checks for other accounts; do not remove billing gates globally.
7. Disable development login in the public pilot and remove demo credentials/shortcuts. Existing seeded development identities must not remain usable as participant bearer tokens.
8. Remove the fixed-code admin 2FA gate and misleading security claims. Pilot admins use real Firebase authentication and backend-enforced admin roles. Real MFA enrollment is outside this initial zero-cost scope; the pilot must not claim MFA protection.
9. Enable production mode and disable debug only when the real authentication path is verified.

**Completion checks:** Incorrect passwords fail; raw UIDs fail; development login is unavailable; unauthorized emails cannot enter; sessions refresh normally; participants cannot access another user's project or administrator APIs.

### Phase 2: Durable files and recoverable simulation jobs

1. Add a storage abstraction with local development support and a Supabase Storage implementation for the pilot. Keep service-role/storage secrets on the backend. Because Firebase is the identity provider, do not assume Supabase will automatically authorize Firebase users: application authorization must occur before backend storage access or issuance of short-lived signed links.
2. Store capture photos, blueprint originals, processed blueprint images, immutable report bytes, and complete simulation payloads in private buckets with project-scoped object keys. Do not replace this with public bucket URLs.
3. Preserve authenticated media/report routes where practical. Apply the existing explicit share authorization before serving media to a public share recipient. Validate expired and revoked share access.
4. Update every file consumer, including capture processing, blueprint review, simulation playback, analytics, reports, and public shares. Inventory additional runtime-generated durable files before declaring migration complete.
5. Make upload failure explicit. Commit a completed report/run only after its durable artifact is available. Handle partial database/object-store failures with retry-safe identifiers and orphan cleanup so retries do not create duplicate completed runs or reports.
6. Add a forward-only PostgreSQL migration for simulation job state. Persist job ownership, status, input/config snapshot or durable reference, timestamps/heartbeat, cancellation intent, output reference, and error state. Use database constraints/locking for admission and ownership checks.
7. Keep one API worker and one calculating simulation at a time initially. Bound pending jobs, duplicate submissions, runtime, and payload size. Keep the current cancellable subprocess execution and diagnostics.
8. Use local request/progress/lease files only for active-process coordination. On restart, identify abandoned jobs from their durable state and heartbeat. Mark unfinished jobs interrupted with a retry action; reconcile jobs whose completed output was committed before the crash. Do not claim that an interrupted simulation resumes automatically.
9. Maintain immutable report snapshots and reproducible simulation metadata. Editing a project must not rewrite an already generated artifact.
10. Import only approved pilot fixtures or explicitly selected existing assets. Verify restored files against their database references before allowing cleanup. Do not delete existing local or cloud artifacts during migration.

**Completion checks:** Uploads, blueprint images, reports, simulation recordings, and job history survive redeployment; abandoned jobs leave the running state; a retry works without duplicate results; files remain private.

### Phase 3: Deployment, free-tier controls, and AI

1. Configure the pilot API, web app, Firebase authorized domains, database connection, and storage integration. Restrict web origins appropriately; remember CORS does not replace authentication or WebSocket origin/ownership checks.
2. Put the backend in `ENV=production` with `DEBUG=false`, protected credentials, and an empty `DEMO_CAPTURE_DIMENSIONS`. Startup must fail with a clear operator error if production identity/storage configuration is missing.
3. Keep secrets out of frontend bundles, APKs, logs, and source control. Expose only public Firebase app configuration and public deployment URLs to clients.
4. Make schema migrations an explicit, verified deployment step using additive migrations. Avoid repeated initialization that recreates seeded demo access. Record the applied schema version for troubleshooting.
5. Verify the currently pinned Gemini model against free-tier access for this account. If unavailable, configure and validate a compatible free model before testing. Do not silently select a paid model or enable billing.
6. Limit AI concurrency and calls per user/project; handle 429s, unavailable models, and timeouts with bounded retries and clear messages. Confirm manual layout/measurement workflows remain usable when AI is unavailable. A required AI feature that never passes a live check remains a release blocker.
7. Add server-side resource limits for uploads, simulation requests, pending jobs, and repeated expensive operations. Keep limits configurable and communicate them in the relevant user flow.
8. Recheck provider database, storage, bandwidth, build/update, and AI allowances. Set application-controlled storage headroom where measurable and inspect provider usage before sessions. Quota checks are not a substitute for keeping the account on a non-billing free plan.
9. Establish basic readiness checks for database access, storage reads/writes, authentication configuration, and simulation availability. Separate a quick liveness endpoint from operator diagnostics; do not run billable or quota-consuming model probes on every health request.
10. Keep provider cold-start behavior visible through appropriate loading/retry states. Verify readiness before a scheduled session; do not depend on artificial traffic to defeat free-tier restrictions.

**Completion checks:** One correct API/web URL pair; safe startup; functional private storage; validated AI access; clear quota failures; no automatic paid upgrades.

### Phase 4: Web/Android release and cross-device behavior

1. Configure the web build's `VITE_API_URL` and the Android build's `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_WEB_URL` for the pilot. Validate asset and media URLs as well as API calls.
2. Verify web project creation, manual layout editing, saving, AI-assisted workflows, compliance, simulation, report export, and sharing with an invited participant account.
3. Verify the existing Android project list, plan viewer, compliance, simulation/results screens, heat maps, report downloads, sharing, preferences, and notifications that are actually implemented. Do not label stored in-app notifications as working push/SMS delivery without a tested transport.
4. Confirm authenticated WebSocket reconnection after token refresh, app backgrounding, and network loss. Re-fetch authoritative state after reconnect; an old device snapshot must not overwrite newer saved work silently.
5. Verify QR/share links on a recipient's browser without a planner session, including passcodes/expiry/revocation where supported. A public share link must not grant project editing access.
6. Show saving, saved, and failed-save states clearly. Avoid automatic replay of non-idempotent mutations after uncertain network failures. Recover by checking server state before retrying.
7. Verify deep-link handling, web route refresh, phone orientation, Android back navigation, and downloaded file opening/sharing on a physical device.
8. Build a preview APK without a development-client dependency. Use a pilot-specific Android application ID if necessary to prevent overwriting an existing release, and record the signing-key custody and update path.
9. Isolate pilot updates on the EAS preview channel with compatible runtime settings. Pin the test round to an identifiable release/update and avoid unannounced OTA changes during active sessions. Verify install, restart, and upgrade behavior.
10. Provide the owner with the tested web URL, APK download, release identifiers, and any access steps. Keep APK and release metadata available if provider build artifacts expire.

**Completion checks:** A clean Android installation works without development tools; the same account/project works on both platforms; web changes appear on Android; exported reports and recipient links open correctly.

### Phase 5: Capacity, failure recovery, and release verification

Use meaningful regression checks for authentication, ownership, storage failures, persistence, and job recovery. Run the existing backend/web suites relevant to changed behavior, web lint/build, mobile type checks and existing mobile scripts, and browser end-to-end coverage. Adapt dev-token-dependent E2E fixtures for an isolated Firebase-backed test environment or emulator; do not re-enable the public development bypass to make tests pass.

| Check | Expected result |
| --- | --- |
| Three participant accounts active together | Ordinary project operations remain usable and private |
| One active simulation plus another submitted job | Work is bounded and queued/rejected clearly; duplicate clicks do not create duplicate runs |
| Representative simulations at 50, 100, and 250 people, where valid for the fixture | Measure elapsed time, memory, host restarts, recording size, and UI responsiveness; do not treat these sizes as established capacity |
| Representative capture/blueprint images | Upload, processing, review, saved images, and downloads work within limits |
| Warm ordinary reads/saves | Proposed target: 95th percentile below 3 seconds under the initial workload, excluding AI, simulations, uploads, and cold starts |
| Simulation runtime | All accepted pilot scenarios finish within their configured wall limit and keep normal API actions usable; choose the pilot population cap from measured results |
| Backend restart/redeployment | Completed data survives; abandoned jobs become interrupted; new jobs can run |
| Crash while a result is saving | Reconciliation exposes one durable completed result or a clear recoverable failure |
| Network loss during a save/upload | No false success message or silent data loss; retry is safe |
| Expired token / blocked account | Access fails appropriately and clients recover or sign out; open connections do not bypass the block |
| Wrong account accessing project/media/report/job | Request is denied without exposing another participant's data |
| Gemini quota exhaustion/outage | Clear failure/fallback; no retry storm or automatic paid fallback |
| Storage write failure / quota exhaustion | No completed artifact points to missing bytes; existing work remains accessible |
| Public share recipient | Only the explicitly shared view is available; expiry/revocation takes effect |
| Fresh Android install and update | Correct pilot endpoint, functioning auth, preserved account/project data |
| Database and object restore into isolated resources | Restored projects resolve their media, reports, and simulation artifacts |

If the Render workload fails, evaluate the existing-computer fallback before participant release. Publish the measured capacity and limitations with the release handoff. Do not present successful unit tests as proof that free hosting meets the workload.

**Completion check:** All required release checks pass on the deployed pilot and a physical Android device, with unresolved blockers explicitly reported.

## 6. Configuration inventory

Exact new variable names will be finalized during implementation. This inventory separates public build configuration from secrets and proposed settings.

| Location | Configuration | Handling |
| --- | --- | --- |
| Backend | `DATABASE_URL`, `ENV`, `DEBUG`, `FIREBASE_CREDENTIALS`, `GEMINI_API_KEY`, `JWT_SECRET`, `DEMO_CAPTURE_DIMENSIONS` | Existing settings; protect credential values and verify actual use |
| Backend | Supabase project/storage endpoint and service credential | New server-only settings; never included in browser or APK |
| Backend | Storage provider, private bucket names, Gemini model, pilot email allowlist, approved web origins, resource/queue limits | Proposed new non-secret settings except where credentials are involved |
| Web build | `VITE_API_URL` and Firebase public app configuration | Build-time public values; verify rebuilding applies changes |
| Android build | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, Firebase public app configuration | Build-time public values; verify the installed APK uses them |
| Expo | App identifier, version/build identifier, runtime version, preview channel, signing credentials | Keep signing credentials protected and under owner control |
| Local tooling | Disposable database, test identity configuration, backup destinations | Isolate from participant resources; ignore secret/output files in Git |

## 7. Expected change areas

This is a map of likely implementation locations, not a promise that every file must change.

- **Backend identity/configuration:** `backend/app/auth/`, `backend/app/config.py`, `backend/app/main.py`, `backend/app/realtime.py`.
- **Database/job state:** new numbered migrations under `backend/migrations/`, relevant models, `backend/app/simulation/jobs.py`, worker/router integration.
- **Storage:** `backend/app/capture/storage.py`, blueprint consumers, `backend/app/reports/storage.py`, report service/routes, `backend/app/simulation/storage.py`, simulation persistence, share routes, and a shared provider adapter.
- **AI/free-tier controls:** capture/assistant model clients, existing simulation capabilities/queue admission, request handling, and operator health checks.
- **Web:** auth screens/store/API client, account settings, admin demo verification/route guards, deployment configuration, and recovery messages where required.
- **Android:** auth screens/store/API client, configuration, navigation/recovery, `app.json`, `eas.json`, and update handling where required.
- **Deployment/tooling:** `render.yaml`, non-secret environment examples, provisioning/backup scripts, and relevant existing tests.

The knowledge base, manuscript, read-only module list, and unrelated user changes remain outside the implementation edits. Supabase Storage is an explicit pilot architecture proposal replacing the planned GCS file backend for the zero-cost requirement.

## 8. Deployment order, backup, and rollback

1. Provision isolated pilot resources and complete local/disposable-environment checks.
2. Export a database backup and inventory/copy any approved files before applying pilot migrations or importing fixtures.
3. Apply additive migrations, configure secrets, and deploy the authenticated API with durable storage/job support.
4. Deploy the web client against that API, verify live functionality, then build the Android APK with confirmed origins.
5. Run restart, failure, cross-account, cross-device, capacity, and restore checks before distributing participant access.
6. Retain previous deploy/release identifiers and backup locations. During an incident, pause new submissions, preserve data, and use a compatible prior release or a forward fix. Never roll back to a public build that accepts raw UID tokens.
7. Do not reverse migrations or delete participant data as a routine rollback. Schema compatibility and artifact references must be checked before restoring an earlier application release.

## 9. Definition of ready for participants

- [ ] Confirmed free plans and eligible use; no paid upgrades enabled by this work.
- [ ] Owner controls the relevant provider accounts and signing credentials.
- [ ] Pilot resources are separated from development experiments.
- [ ] Real Firebase login, token refresh, password reset, and profile identity handling work on web and Android.
- [ ] Development credentials and demo 2FA claims are absent from the public pilot flow.
- [ ] Invited accounts, administrator restrictions, participant premium access, and ownership checks work.
- [ ] Photos, blueprint media, reports, recordings, and authoritative job state survive deployment.
- [ ] Interrupted jobs recover to a clear terminal state and can be retried safely.
- [ ] Required AI features pass a live free-tier check; quota handling and manual fallbacks work.
- [ ] Backend capacity is measured and the accepted workload/caps are visible.
- [ ] Secure live synchronization, report downloads, QR codes, and recipient links work.
- [ ] Android APK installs and runs independently of developer tooling.
- [ ] Backups and an isolated restore have been verified.
- [ ] No unresolved authentication bypass, cross-account access, data-loss defect, or broken required workflow remains.
- [ ] Owner receives working URLs, APK, release identifiers, capacity limits, and any remaining operational constraints.

An item that cannot pass at zero cost is reported as a blocker or a proposed scope change. It is not marked complete because a local mock passed.

## 10. What approval covers

Approval covers the scoped code/configuration changes, free-resource setup where authorized access is available, additive pilot migrations, participant provisioning from the owner's list, deployment, APK build, and verification described above. It includes replacing disk-based durable storage with Supabase Storage and replacing authoritative SQLite job state with PostgreSQL.

Owner interaction remains necessary for account verification, project ownership decisions, participant identities, and any unavailable credentials. No paid upgrade, iOS/store purchase, destructive database reset, deletion of unrelated data, or change to the core simulation/compliance models is authorized by this plan.

## 11. Provider references

Free-plan terms and account-specific entitlements must be checked again at implementation time.

- [Render Free: sleep behavior and ephemeral filesystem](https://render.com/docs/free)
- [Vercel Hobby eligibility and limits](https://vercel.com/docs/plans/hobby)
- [Supabase plan allowances](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [Firebase Spark and billing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
- [Gemini API free-tier availability and pricing](https://ai.google.dev/gemini-api/docs/pricing)
- [Expo free-plan build/update allowances](https://docs.expo.dev/billing/plans/)
- [Expo SDK 57 versioned documentation](https://docs.expo.dev/versions/v57.0.0/)
