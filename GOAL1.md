# GOAL 1 — Frontend Prototype (Web)

**Status:** Done
**Dependencies:** None (first goal)
**Sprint alignment:** Sprints 4–6 (Auth, Dashboard/Projects, Layout Design Canvas)

## Objective

Build a navigable, "seemingly working" web prototype of VenFlo using default/stock design. The app runs entirely on mock data — no backend, no database. Goal is a clickable demonstration of all Planner and Admin flows so reviewers can walk through the system before real data exists.

## KB References

- `venflo_knowledge_base/20-chapter3-user-interface-design-web.md` — every screen to build (30+ described)
- `venflo_knowledge_base/22-chapter3-storyboard.md` — navigation journeys (Free/Premium, Planner/Admin)
- `venflo_knowledge_base/15-chapter3-program-workflow.md` — page-by-page navigation flows
- `venflo_knowledge_base/19-chapter3-use-case-diagram-dfd.md` — actors and use cases the UI must serve
- `venflo_knowledge_base/27-chapter3-program-specification-list-of-modules.md` — Planner vs. Admin feature access
- `venflo_knowledge_base/26-chapter3-technology-stack-specifications.md` — frontend stack choices

## Locked Tech Decisions

- React.js + Vite, Tailwind CSS, Redux.js, Konva.js (2D canvas), React Router
- No Simulation / no real API: all state comes from mock fixtures in Redux stores
- Socket.io (real-time canvas sync) deferred to GOAL 4
- Web only (React Native mobile app is NOT part of this goal)
- Default design quality — this is the skeleton that later goals/style passes refine

## Scope

### In scope

- Auth screens: Landing (public, pre-auth), Register, Login/Logout, Admin 2FA prompt (mock), Profile, Change Password, Preferences
- Planner screens: Dashboard, Project List (filter/search), Create Project (Custom / AI-Assisted / Snap-a-Photos as mock flows), Project Statistics
- **Layout Design Canvas:** Konva stage with venue rectangle, asset palette drag-and-drop, asset property editing, mock Auto-Arrange button (pre-set positions), mobile view-only floor plan mock
- **Compliance view:** mock violation markers on canvas, violation explanation panel, NLP query box (mock canned answers), mock compliance report
- KB reference screens: search/filter fire codes, bookmark/pin
- Admin screens: System Logs view, Manage Accounts (flag/block), Manage Assets, Manage Venue Types, Fire Code Rules (edit + version mock)
- Notifications (read list, badges)
- Free-tier gating: 2-project cap, feature lockouts (simulation, export) visible as upsell

Application shell: sidebar/topbar navigation, role-aware routing (Planner vs Admin)

### Out of scope

- AI-powered layout generation pipeline (Gemini venue capture, heuristic Auto-Arrange engine, compliance rule evaluation, SFM simulation) — these are GOAL 4. The Konva canvas shell with mock data IS in scope.
- Real authentication, real data, real simulation, real compliance engine
- Mobile (React Native) app

## Acceptance Criteria

1. A user can register, log in as Planner, and be taken to the Dashboard.
2. A user can create a project (via any of the 3 mock creation flows) and see it appear in the Project List.
3. On the canvas, an asset can be dragged from the palette onto the venue, selected, and its properties edited.
4. Auto-Arrange places mock assets in a sensible pre-defined layout.
5. The compliance tab shows at least one mock violation marker on the canvas with an explanation panel.
6. An admin can log in (with mocked 2FA) and navigate to at least: Manage Assets, Manage Venue Types, Manage Accounts, Fire Code Rules, System Logs.
7. A free-tier account shows the 2-project limit and locked Premium features (simulation, BFP export) as disabled/upsell.
8. Navigation does not dead-end anywhere: every button leads somewhere (even if it's a stub screen).
9. The app runs successfully with no console errors during a full walkthrough.

## Task Checklist (execute top-to-bottom)

1. Scaffold Vite + React project, add Tailwind, Redux Toolkit, React Router, Konva.
2. Read `20-…ui-design-web.md` and `15-…program-workflow.md`; extract the complete screen inventory.
3. Define mock data fixtures: users (planner/admin/free/premium), projects, assets, venue types, fire code rules, violations, notifications, logs.
4. Build auth flow (register/login/2FA mock) with role-based routing guards.
5. Build Planner app shell: Dashboard, Notifications, Project List + Create Project mock flows.
6. Build Konva Layout Design Canvas: venue stage, asset palette, drag-drop, properties panel, mock Auto-Arrange.
7. Build Compliance tab: mock violation markers, explanation panel, NLP query box with canned responses, BFP export (stubbed button).
8. Build KB Reference screens: search/filter/pin fire codes.
9. Build Admin screens: Manage Assets, Manage Venue Types, Manage Accounts, Fire Code Rules (edit + mock version commit/rollback), System Logs.
10. Implement free-tier gating and Premium upsell states.
11. Self-verify against acceptance criteria 1–9; fix gaps before marking Done.