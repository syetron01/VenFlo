# VenFlo — Development Roadmap

Reference document for the build sequence from prototype to defense-ready system.

## Current State

*Last verified 2026-08-20, after merging `hackathon/resilient-systems` into
`main`. That merge landed AI venue capture, the layout assistant, auto-resolve,
occupancy classification, the extracted constraint solver, rewritten KB content,
the Preliminary RA 9514 compliance PDF and the Share Layout viewer, so several rows below moved
from red or 501 to built. The hackathon's fire/earthquake hazard scenarios were
NOT kept: the KB's simulation screen configures an event phase, a crowd
distribution, a speed multiplier and spawn points, and nothing else. That work
is preserved on the `hackathon/resilient-systems` branch.*

| Layer | Status |
|---|---|
| Backend + Database | ✅ Built — 90 endpoints / 11 routers, 22 tables / 14 migrations |
| Compliance engine | ✅ Built — 10 RA 9514 checks over real geometry, occupancy-classified (A-1 / A-2) |
| Simulation engine | ✅ Built — JuPedSim 1.4.2 + builtin SFM fallback, seated occupant model, RiMEA/Wuppertal validated |
| Planner web UI | 🟡 Core workflow on real API, plus capture, layout assistant and auto-resolve; some settings screens still thin |
| Admin web UI | 🟡 Connected to the API; rule version history and log filters still incomplete |
| AI venue capture | ✅ Built — Gemini segmentation + OpenCV geometry, calibrated four-corner pipeline with hand-traced fallback |
| Preliminary RA 9514 compliance PDF | ✅ Built — 2-page preliminary layout check referencing BFP checklist items |
| Share Layout | ✅ Built — tokenised public QR view with pan/zoom, layer toggles and compliance badge (`/r/:token`) |
| Mobile app | ❌ Not started — prototype HTML exists (21 pages) |
| Tests / CI / deploy | 🟡 282 backend tests across 12 modules (`backend/tests/`); no CI, no Dockerfile |

### Known gaps carried forward

- **2FA** — no server-side implementation; the UI control is disabled.
- **Password auth** — login authenticates on email alone via `/auth/dev-login`
  (blocked when `ENV=production`). Firebase client SDK is not installed.
- **Session tracking** — endpoints return 501 rather than fabricated sessions.
- **ASET** — a placeholder linear function of floor area, not a fire model.
  Reported as `aset_model: "placeholder-linear-area"`; do not present it as
  fire engineering.
- **PostGIS** — installed and indexed, but no query uses it.
- **Space Syntax engine, Socket.io real-time sync** — spec'd, absent.
- ~~**Deleting a project does not revoke its published brief.**~~ **Resolved
  (2026-10-06):** project delete now deactivates the project's active
  `SharedLink` rows in the same transaction (with a `Sharing` audit entry), and
  the share router's `_active_link` also rejects tokens whose project is
  soft-deleted, so a QR code posted at a venue entrance can no longer serve a
  project the planner believes is gone.
- **Simulation & Compliance Engine Configuration — removed (2026-10-06).**
  The screen persisted per-user engine preferences (rule sensitivity, occupancy
  buffer, simulation speed, zone-distribution default) that no engine ever read.
  The screen, its `/auth/me/engine-config` endpoints, the `EngineConfigUpdate`
  schema and the `User_EngineConfig` column (migration 021) were removed with
  it. The KB (UI Figure 25, functional module M1_SA7) still describes the
  screen; treat it as future work if the panel asks for it.
- **`DEMO_CAPTURE_DIMENSIONS`** — an off-by-default config that makes venue
  capture report a fixed room size instead of a measured one, for walkthroughs
  where the same photographs are used every time. Room size drives occupant load
  and every RA 9514 verdict downstream, so it must stay empty in any run whose
  output someone might act on. Only the estimated-scale path is affected.
- **Layout assistant and venue capture degrade without a Gemini key** — the
  deterministic pattern parser and the hand-traced wall fallback both still work,
  and the response reports which reading was used, so a keyword match is never
  presented as an AI reading.

## Decision: Backend First

All three frontends depend on the same API. Building the backend first establishes real data contracts and prevents rework. The database is already fully specified (15 tables, column-level data dictionary in the KB). The Planner frontend (already aligned) will be the first client connected to validate the API.

## Phases

### Phase 1 — Database & Backend Scaffold

Set up the data layer and API foundation.

- PostgreSQL + PostGIS (spatial geometry for venue/asset data)
- Schema from KB spec (15 tables, `{TableAbbr}_{ColumnName}` naming)
- FastAPI project scaffold (unified backend)
- Firebase Auth integration (login, register, admin 2FA)
- Google Cloud Storage (venue templates, photos, exports)
- Environment configuration

### Phase 2 — Core API

Build endpoints organized by module. Each module returns real data, replacing what the frontends currently get from mockData.js.

- **Auth:** register, login, 2FA, profile, password, preferences
- **Projects:** CRUD, duplicate, stats, tier enforcement (free = 2 max)
- **Canvas:** asset library, venue types, placement CRUD, auto-arrange
- **Compliance:** fire code rule engine, violation detection, NLP query (Gemini), preliminary RA 9514 report export
- **Simulation:** create runs, flow analytics (heatmaps, RSET/ASET), export
- **KB:** search/filter fire code articles, pin/bookmark, guidelines checklist
- **Notifications & Logs:** alerts, audit trail

### Phase 3 — Connect Planner Frontend to API

Swap mock data for real API calls while preserving UI behavior.

- API client layer (`src/api/`)
- Async thunks replacing mock data in Redux slices
- Real auth flow (Firebase tokens, role-based routing)
- Fallback mock mode for offline development
- End-to-end verification of full Planner workflow

### Phase 4 — Align Admin Frontend

Audit and update Admin pages against the prototype, then connect to API.

Prototype reference: `manuscript/venflo-html/VenFlo_Admin_*.html`

- Side-by-side audit: current React vs prototype (same process used for Planner)
- Update: Dashboard, System Logs, Manage Accounts, Fire Code Rules, Display Management, Settings, Profile
- Connect to API: user CRUD, rule versioning (commit/propagate/rollback), asset/venue-type management, logs, platform settings
- Admin 2FA enforcement

### Phase 5 — Build Mobile App

Build from prototype, connect to API.

Prototype reference: `manuscript/venflo-html/*_Mobile_*.html`

- React Native + Expo scaffold (Redux, same design tokens as web)
- Screens per KB spec:
  - Auth (login, register, forgot password)
  - Dashboard / Project List
  - Floor Plan Viewer (view-only, flag issues)
  - Compliance Report + Detail
  - Regulations (pin/search)
  - Notifications
  - Account Settings
  - Offline Blueprint Sync (cached blueprints, conflict flags)
  - AI Layout Generation flow (4-corner capture → processing → review)
- Connect to API (same endpoints as web)
- Mobile constraints: view-only layouts, no editing (KB rule)

## Cross-Cutting Rules

- **Free tier enforcement is server-side** — never trust the client.
- **Compliance engine is deterministic (v1)** — rule-based, not ML. Gemini only for chat/NLP and venue capture.
- **"Balanced Integration"** — all AI outputs must be reviewable and adjustable.
- **KB is authoritative** — when the KB and other docs conflict, KB wins.
- **Naming** — match KB terminology and DB column pattern `{TableAbbr}_{ColumnName}`.
