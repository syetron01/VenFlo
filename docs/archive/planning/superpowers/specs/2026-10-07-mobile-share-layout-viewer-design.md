# Mobile Share Layout Viewer — Design

**Date:** 2026-10-07
**Status:** Approved design, pending implementation plan
**Feature area:** Share Layout (mobile) — supersedes the "viewer is web-only" note in
`2026-10-06-share-layout-gaps-design.md`

## Goal

Port the final web Share Layout viewer into the native app with full parity: a public,
passcode-gated screen that opens from `venflo://r/<token>`, shows the event, occupants,
compliance percentage and event date (live clock + countdown), and a read-only pan/zoom
floor plan — no violations, chips, paths or outlines — inside the landscape workspace with
the rotate intro and floating chrome.

## Context

- Mobile today has only the owner-side `ShareProjectScreen` (create/copy/QR/revoke/change
  passcode). No recipient viewer, no deep linking (`app.json` has no scheme).
- The reusable stack exists: `FloorPlanCanvas` (prop-driven SVG, works without violations),
  `PinchZoomView` (pinch/pan/double-tap + imperative zoom/fit), `fitPlanScale`, the design
  kit (`Card`, `MetricCard`, `FormField`, `PrimaryButton`, `Banner`, `IconButton`), and the
  landscape machinery (`LANDSCAPE_ROUTES`, `RotateIntroOverlay`, `ProjectShell` pattern).
- The public endpoints `/share/{token}/meta` and `/share/{token}/brief` need no auth and no
  backend changes.

## Decisions

| # | Decision | Choice |
|---|---|---|
| 1 | Reachability | Custom scheme `venflo://r/<token>` + owner "Preview as viewer" entry. QR keeps the web URL; universal links are a follow-up |
| 2 | Parity | Full: event header, Occupants/Compliance/Event-date cards, live clock (`HH:MM:SS AM/PM`, blinking colons, reduced-motion aware), countdown status bar, read-only plan, floating zoom controls, info legend overlay, tap-to-hide chrome. No violations anywhere |
| 3 | Orientation | Viewer joins `LANDSCAPE_ROUTES`; screen locks landscape and shows `RotateIntroOverlay` when starting portrait (same as project screens) |
| 4 | Layout | Landscape strip: header row → three cards in one row → plan fills the rest; floating centered zoom controls over the plan; "i" legend button top-right |
| 5 | Exit highlighting | Optional `exitMarkers` prop on `FloorPlanCanvas` (green/red opening overlays + lettered badges + legend). Other screens pass nothing and are unchanged |
| 6 | Tap-to-hide | Optional `onSingleTap` on `PinchZoomView` (Exclusive with double-tap); only the viewer supplies it |
| 7 | Passcode gate | `meta` first; gate reuses FormField/PrimaryButton/Banner and surfaces backend 401/429 details |
| 8 | Backend/web | Untouched |

## Architecture

- **Navigation:** `RootNavigator` becomes a root native stack — conditional `Auth`/`App`
  first screen plus an always-registered `ShareViewer`, with React Navigation `linking`
  (`prefixes: [Linking.createURL('/'), 'venflo://']`, `ShareViewer: 'r/:token'`). Viewer is
  reachable cold, logged out. `app.json` gains `"scheme": "venflo"`.
- **API:** `shareApi.meta(token)`, `shareApi.brief(token, passcode)`; `ShareMeta` and the
  `ShareBrief` shape (venue, occupancy, exits, compliance, layout, generated_at) in
  `api/types.ts`. Flow/density/legend fields stay untyped and unused.
- **Screen:** `src/screens/share/ShareViewerScreen.tsx` — phase machine
  (`loading | passcode | ready | error`), orientation shell, cards, deterministic exit
  keying (letters clockwise, same as web), and the plan wrapped in `PinchZoomView` +
  `FloorPlanCanvas` with `exitMarkers`.
- **Owner entry:** `ShareProjectScreen` gains "Preview as viewer" when a link is active.

## Verification

- `npx tsc --noEmit` (mobile has no test runner).
- Manual: `venflo://r/<token>` cold start (logged out), passcode wrong/right/throttled,
  rotate intro, pinch/pan/zoom, tap-to-hide, "i" legend, owner preview entry.
- Web/backend untouched; existing suites remain green.
