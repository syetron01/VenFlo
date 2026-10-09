# Mobile Share Layout Viewer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Native, public, passcode-gated Share Layout viewer with full web parity, opened via `venflo://r/<token>`.

**Architecture:** Root-stack deep link → `ShareViewerScreen` (orientation shell + phase machine) → public `shareApi.meta/brief` → cards + `PinchZoomView`/`FloorPlanCanvas` with an optional exit overlay. Owner Share screen gains a preview entry. No backend changes.

**Tech Stack:** React Native 0.86, Expo 57, React Navigation 7, react-native-svg, gesture-handler + reanimated, expo-linking, expo-screen-orientation.

## Global Constraints

- Do NOT commit unless the user asks.
- Viewer shows no violations, chips, paths or outlines (matches final web).
- Verification is `npx tsc --noEmit` (no mobile test runner) + manual deep-link checks.

---

### Task 1: Deep-link plumbing

- [ ] `app.json`: add `"scheme": "venflo"` (top-level under `expo`).
- [ ] `src/utils/orientation.ts`: add `'ShareViewer'` to `LANDSCAPE_ROUTES`.
- [ ] `src/navigation/types.ts`: `RootStackParamList` gains `ShareViewer: { token: string }`.
- [ ] `src/navigation/RootNavigator.tsx`: root native stack (conditional `Auth`/`App` + always `ShareViewer`), `linking = { prefixes: [Linking.createURL('/'), 'venflo://'], config: { screens: { ShareViewer: 'r/:token' } } }`.

### Task 2: API + types

- [ ] `src/api/types.ts`: `ShareMeta`, `ShareBriefExit`, `ShareBriefPlacement`, `ShareBrief` (venue, occupancy, exits, exit_count, exit_width_min_m, compliance, layout, generated_at).
- [ ] `src/api/endpoints.ts` `shareApi`: `meta(token)` GET, `brief(token, passcode)` POST.

### Task 3: `FloorPlanCanvas` exit overlay

- [ ] Optional `exitMarkers?: CanvasExitMarker[]` (`id, wall, position, width, meetsMin, key`): green/red opening line + lettered badge nudged inward, drawn after doors. Other screens unchanged.

### Task 4: `PinchZoomView` single tap

- [ ] Optional `onSingleTap?: () => void`; when supplied, compose `Gesture.Exclusive(doubleTap, singleTap)` (`.runOnJS(true)`); otherwise current composition.

### Task 5: `ShareViewerScreen`

- [ ] `src/screens/share/ShareViewerScreen.tsx`: orientation shell (lock landscape / RotateIntroOverlay, status bar hidden), phases `loading|passcode|ready|error`, header + three cards (Occupants, Compliance, Event date with `LiveClock` + countdown bar), plan (`PinchZoomView` + `FloorPlanCanvas` + `exitMarkers`, letters keyed clockwise), floating centered zoom controls, "i" legend overlay, tap-to-hide chrome, "View-only · Generated …" foot.

### Task 6: Owner preview entry

- [ ] `ShareProjectScreen`: "Preview as viewer" when a link is active → `navigation.navigate('ShareViewer', { token })`.

### Task 7: Verify

- [ ] `npx tsc --noEmit`; manual deep link (`adb shell am start -a android.intent.action.VIEW -d "venflo://r/<token>"`), passcode flows, orientation, gestures.
