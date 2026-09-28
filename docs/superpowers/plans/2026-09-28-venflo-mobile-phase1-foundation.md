# VenFlo Mobile Phase 1 — Foundation & Core Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restructure `venflo-mobile` onto the approved navigation, add the web-parity design foundation (fonts, icons, accent themes, shared UI kit), wire Phase-1 API/state, and restyle Login/Register/Home/Projects/Notifications/Settings.

**Architecture:** Keep Expo SDK 57 + React Navigation v7 + Redux Toolkit + NativeWind 4 + `react-native-svg`. Add a theme context for the four web accent palettes, a ported SVG icon library, and google-font typography. Replace the ProjectDetail hub with a workflow rail on project screens. No backend changes.

**Tech Stack:** TypeScript (strict), Expo SDK 57, React Native 0.86, NativeWind 4 / Tailwind 3.4, `react-native-svg`, `expo-font`, `@expo-google-fonts/*`.

## Global Constraints

- Repo root: `D:\Development\VenFlo`; mobile app root: `D:\Development\VenFlo\venflo-mobile`.
- Do NOT modify anything under `backend/`, `venflo-web/`, or `venflo_knowledge_base/`.
- TypeScript strict; 2-space indent, single quotes, semicolons, trailing commas; no `.js` files in `src/`.
- No emoji as UI glyphs. Icons come only from `src/components/icons/Icons.tsx`.
- Accent-colored UI reads `useTheme()`; fixed neutrals/semantics use existing NativeWind `venflo-*` classes.
- Dates/times render through `src/utils/datetime.ts` — never raw `toLocaleString()` in screens.
- Keep store normalizers (`Proj_ComplianceScore` from `Proj_SafetyScore`, etc.) intact.
- No new test framework. Verification = `npx tsc --noEmit` per task + manual smoke per phase.
- Commits are deferred until the user explicitly requests them.
- Consult `https://docs.expo.dev/versions/v57.0.0/` (per `venflo-mobile/AGENTS.md`) before using any Expo API.

---

### Task 1: Fonts + typography tokens

**Files:**
- Modify: `venflo-mobile/package.json` (deps)
- Create: `venflo-mobile/src/theme/fonts.ts`
- Modify: `venflo-mobile/tailwind.config.js`
- Modify: `venflo-mobile/App.tsx`

**Interfaces:**
- Produces: `FONT_FAMILIES` map keys usable as classes: `font-display`, `font-display-medium`, `font-body`, `font-body-medium`, `font-body-semibold`, `font-body-bold`, `font-mono`, `font-mono-medium`; `useAppFonts(): boolean` from `src/theme/fonts.ts`.

- [ ] **Step 1: Install font packages**

```powershell
cd D:\Development\VenFlo\venflo-mobile
npx expo install expo-font
npm install @expo-google-fonts/space-grotesk @expo-google-fonts/inter @expo-google-fonts/ibm-plex-mono
```

- [ ] **Step 2: Create `src/theme/fonts.ts`**

```ts
import { useFonts } from 'expo-font';
import {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';

export function useAppFonts(): boolean {
  const [loaded] = useFonts({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
  });
  return loaded;
}
```

- [ ] **Step 3: Add `fontFamily` tokens to `tailwind.config.js`** inside `theme.extend`

```js
fontFamily: {
  display: ['SpaceGrotesk_700Bold'],
  'display-medium': ['SpaceGrotesk_500Medium'],
  'display-semibold': ['SpaceGrotesk_600SemiBold'],
  body: ['Inter_400Regular'],
  'body-medium': ['Inter_500Medium'],
  'body-semibold': ['Inter_600SemiBold'],
  'body-bold': ['Inter_700Bold'],
  mono: ['IBMPlexMono_400Regular'],
  'mono-medium': ['IBMPlexMono_500Medium'],
},
```

- [ ] **Step 4: Gate the app on fonts in `App.tsx`**

Keep the existing provider order (`GestureHandlerRootView > SafeAreaProvider > Provider > RootNavigator`); render the current bg-colored spinner view until `useAppFonts()` returns true.

- [ ] **Step 5: Verify**

Run: `npx tsc --noEmit` (expect no output). Start Expo and confirm no font-loading flash.

---

### Task 2: Ported icon library

**Files:**
- Create: `venflo-mobile/src/components/icons/Icons.tsx`
- Read first: `venflo-web/src/components/icons/Icons.jsx` (37 icons), `venflo-web/src/layouts/PlannerLayout.jsx` (sidebar/rail icons), `venflo-web/src/features/canvas/LayoutEditor.jsx` (toolbar icons), `venflo-web/src/features/compliance/ConstraintAnalysis.jsx` (action icons)
- Modify: `venflo-mobile/src/navigation/AppTabs.tsx` (use `IconHome`, `IconProjects`, `IconBell`, `IconSettings`)

**Interfaces:**
- Produces: `export interface IconProps { size?: number; color?: string; style?: StyleProp<ViewStyle>; }` and named components. All web `Icons.jsx` icons keep their names (`IconShieldCheck`, `IconDownload`, `IconEye`, …). New rail/toolbar icons: `IconHome`, `IconProjects`, `IconFlame`, `IconClipboard`, `IconProfile`, `IconSliders`, `IconLayout`, `IconCompliance`, `IconAnalytics`, `IconSimulation`, `IconShare`, `IconChevronRight`, `IconChevronUp`, `IconCheckCircle`, `IconClock`, `IconSend`, `IconRefresh`, `IconZoomIn`, `IconZoomOut`, `IconFit`, `IconLayers`, `IconPin`, `IconPlay`, `IconPause`, `IconStop`, `IconEdit`, `IconCalendar`, `IconGlobe`, `IconScale`, `IconBookmark`.

- [ ] **Step 1: Implement the two base patterns** exactly once; every icon follows one of them:

```tsx
// stroke pattern (most icons)
export function IconBell({ size = 16, color = '#1B1D29', style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M13.7 21a2 2 0 01-3.4 0" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

// fill pattern
export function IconPlay({ size = 16, color = '#1B1D29', style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Polygon points="6,4 20,12 6,20" fill={color} />
    </Svg>
  );
}
```

- [ ] **Step 2: Port every icon 1:1** from the web sources — same `d`, `points`, `rx`, stroke widths (1.2–1.8), and special viewBoxes (`IconChevronDown` is `0 0 10 6` with height `size / 2`). Do not redraw.
- [ ] **Step 3: Replace emoji tab icons.** `AppTabs.tsx` `tabBarIcon` renders `<IconHome .../>` etc.; active/inactive colors stay `#1A2B6D` / `#6B7280` until Task 3 wires the theme.
- [ ] **Step 4: Verify:** `npx tsc --noEmit`; visually confirm tab icons on device.

---

### Task 3: Accent theme system

**Files:**
- Create: `venflo-mobile/src/theme/themes.ts`
- Create: `venflo-mobile/src/theme/ThemeProvider.tsx`
- Modify: `venflo-mobile/App.tsx` (wrap with provider inside Redux `Provider`)
- Modify: `venflo-mobile/src/navigation/AppTabs.tsx`, `RootNavigator.tsx` (NavigationContainer theme, StatusBar)

**Interfaces:**
- Produces: `export type ThemeName = 'navy' | 'teal' | 'violet' | 'emerald'`; `export interface ThemePalette { blue: string; blueLight: string; blueDark: string; navyTint: string; blueTint: string; }`; `export const THEMES: { value: ThemeName; label: string; swatch: string; palette: ThemePalette }[]`; `export function paletteFor(name?: string | null): ThemePalette`; `export function useTheme(): { name: ThemeName; palette: ThemePalette }`.
- Consumes: `state.auth.currentUser?.User_Preferences?.theme`.

- [ ] **Step 1: Write `themes.ts` with the exact web values** (source: `venflo-web/src/index.css` lines 51–73 and `venflo-web/src/utils/theme.js`):

```ts
navy:    { blue: '#1A2B6D', blueLight: '#132057', blueDark: '#0E1740', navyTint: '#EEF0F9', blueTint: '#EAF0FF' }
teal:    { blue: '#0E6E6E', blueLight: '#0A5555', blueDark: '#074040', navyTint: '#E7F2F2', blueTint: '#E5F2F2' }
violet:  { blue: '#5B3FA8', blueLight: '#4A3390', blueDark: '#372568', navyTint: '#EFEBF8', blueTint: '#EFEAF9' }
emerald: { blue: '#1F7A4D', blueLight: '#17603C', blueDark: '#0F442A', navyTint: '#E8F3EC', blueTint: '#E6F3EB' }
```

- [ ] **Step 2: Implement `ThemeProvider`/`useTheme`** reading the auth slice (import `useAppSelector` from `src/store/hooks`), falling back to `navy` for unknown values.
- [ ] **Step 3: Wire navigation chrome** — `NavigationContainer` `theme.colors.primary`, tab `tabBarActiveTintColor`, screen `headerTintColor`, and `ActivityIndicator` color use `palette.blue`.
- [ ] **Step 4: Verify** by temporarily switching `THEMES` order or a hardcoded name; confirm tab/header recolor and `npx tsc --noEmit`.

---

### Task 4: Navigation restructure, removals, workflow rail

**Files:**
- Delete: `src/screens/auth/LandingScreen.tsx`, `src/screens/auth/ForgotPasswordScreen.tsx`, `src/screens/dashboard/ProjectDetailScreen.tsx`
- Modify: `src/navigation/types.ts`, `src/navigation/AuthStack.tsx`, `src/navigation/AppTabs.tsx`, `src/navigation/ProjectStack.tsx`
- Modify: `src/screens/dashboard/DashboardScreen.tsx` (tap → `FloorPlanViewer`)
- Create: `src/components/WorkflowRail.tsx`, `src/components/ProjectHeader.tsx`

**Interfaces:**
- `ProjectStackParamList` after Phase 1: `{ ProjectList: undefined; FloorPlanViewer: { projectId: number }; ComplianceReport: { projectId: number } }` (Simulation/FlowAnalytics/ProjectStats/ShareProject are appended by later phases).
- `AppTabParamList`: `{ HomeTab: undefined; ProjectsTab: NavigatorScreenParams<ProjectStackParamList> | undefined; NotificationsTab: undefined; SettingsTab: undefined }` (Settings becomes a stack in Task 9).
- `WorkflowRail`: `{ projectId: number; active: 'layout' | 'compliance' }` — horizontal `ScrollView` of chips with icons (`IconLayout`, `IconCompliance`); active chip filled `palette.blue`, inactive bordered white. Later phases extend the union and add chips.
- `ProjectHeader`: `{ project: { Proj_Name: string; Proj_VenueName?: string | null; Proj_Status: string }; score: number | null }` — breadcrumb "Project List / {name}", venue line, `StatusChip`, `ScoreBadge`.

- [ ] **Step 1: Delete the three screens and update all imports.**
- [ ] **Step 2: Update `AuthStack`** to `Login`, `Register` only (Landing/ForgotPassword removed).
- [ ] **Step 3: Update `ProjectStack`** — index `ProjectList` (header hidden), then `FloorPlanViewer` and `ComplianceReport` screens that render `<ProjectHeader>` + `<WorkflowRail>` above their content. Screen `title` = project name once loaded.
- [ ] **Step 4: Update `AppTabs`** — 4 tabs (Home, Projects, Notifications, Settings) with ported icons; unread badge logic unchanged.
- [ ] **Step 5: Fix dashboard navigation** — project card `onPress` opens `FloorPlanViewer` directly.
- [ ] **Step 6: Verify:** `npx tsc --noEmit`; smoke: Login → Home → project → rail switches Layout/Violations, back gesture works.

---

### Task 5: Phase-1 API, types, store, datetime utils

**Files:**
- Modify: `src/api/types.ts`, `src/api/endpoints.ts`
- Modify: `src/store/authSlice.ts`, `src/store/projectSlice.ts`
- Create: `src/utils/datetime.ts`
- Read first: `venflo-web/src/utils/datetime.js`, `venflo-web/src/utils/useDateTimePrefs.js` (port option semantics)

**Interfaces:**
- `UserPreferences`:

```ts
export interface UserPreferences {
  language?: string;
  timezone?: string;
  dateFormat?: 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MMM D, YYYY';
  units?: 'metric' | 'imperial';
  realTimeAuditor?: boolean;
  notifications?: { push?: boolean; sms?: boolean };
  theme?: 'navy' | 'teal' | 'violet' | 'emerald';
}
```
- `authApi.updatePreferences(data: Partial<UserPreferences>): Promise<UserOut>` → `PUT /auth/me/preferences`.
- `projectApi.list(params: { status?: string; search?: string; page?: number; limit?: number })` → builds query string.
- `authSlice`: `updatePreferencesAsync(data: Partial<UserPreferences>)` — PUT then update `currentUser.User_Preferences` from the response.
- `projectSlice`: `fetchProjects` accepts `{ status?, search? }`; keep `limit: 100`.
- `datetime.ts`: `formatDate(iso, prefs)`, `formatTime(iso, prefs)`, `formatDateTime(iso, prefs)`, `dayGroup(iso): 'Today' | 'Yesterday' | 'Earlier'` — timezone-aware via `Intl.DateTimeFormat` with `prefs.timezone`.

- [ ] **Step 1: Add types + endpoints.**
- [ ] **Step 2: Add thunks; keep normalizers untouched.**
- [ ] **Step 3: Write `datetime.ts` and use it everywhere a timestamp is rendered (replace raw `toLocaleString`/`toLocaleDateString`).**
- [ ] **Step 4: Verify:** `npx tsc --noEmit`; save a preference and confirm `PUT` in network logs.

---

### Task 6: Shared UI kit

**Files:**
- Create in `src/components/`: `AppText.tsx`, `SearchField.tsx`, `FilterChips.tsx`, `SegmentedControl.tsx`, `SectionHeader.tsx`, `Card.tsx`, `MetricCard.tsx`, `Banner.tsx`, `IconButton.tsx`, `ProgressBar.tsx`

**Interfaces:**
- `AppText`: `{ variant?: 'body' | 'body-medium' | 'body-semibold' | 'body-bold' | 'display' | 'display-semibold' | 'mono'; tone?: 'default' | 'soft' | 'blue' | 'red' | 'green' | 'white'; className?: string } & TextProps`; maps variant → font class, tone → text class, default `variant='body'` `tone='default'`.
- `SearchField`: `{ value: string; onChangeText: (v: string) => void; placeholder?: string }` — leading `IconSearch`.
- `FilterChips<T extends string>`: `{ options: { label: string; value: T }[]; value: T; onChange: (v: T) => void }`; each chip 30px tall, radius-full, active `palette.blue` fill.
- `SegmentedControl<T extends string>`: same option shape; two-or-more segmented bar with white active thumb.
- `SectionHeader`: `{ title: string; actionLabel?: string; onAction?: () => void }`; uppercase `font-mono` eyebrow style.
- `Card`: `{ children; onPress?: () => void; className?: string }` — white, border `#E2E5EE`, radius 12.
- `MetricCard`: `{ label: string; value: string; hint?: string; tone?: 'default'|'red'|'green'|'amber' }`.
- `Banner`: `{ tone: 'error'|'success'|'info'; message: string; onDismiss?: () => void }` with `IconAlertCircle`/`IconCheck`/`IconInfo`.
- `IconButton`: `{ icon: ReactNode; onPress: () => void; label: string; style?: StyleProp<ViewStyle>; disabled?: boolean }` (44pt hit target, `accessibilityLabel={label}`).
- `ProgressBar`: `{ value: number; tone?: 'blue'|'green'|'amber'|'red' }`.

- [ ] **Step 1: Implement `AppText` first; every other component uses it instead of raw `Text`.**
- [ ] **Step 2: Implement the rest, styling with existing `venflo-*` classes + `useTheme()` accents.**
- [ ] **Step 3: Verify:** `npx tsc --noEmit`; render each in a scratch usage within Home (removed once Home uses them for real).

---

### Task 7: Auth screens restyle

**Files:**
- Modify: `src/screens/auth/LoginScreen.tsx`, `RegisterScreen.tsx`
- Modify: `src/components/FormField.tsx`, `src/components/PrimaryButton.tsx` (typography + accent theme)

**Interfaces:** behavior unchanged — `loginUser({ email })` dev-login with demo chips (`planner@venflo.com`, `free@venflo.com`, `admin@venflo.com`), `registerUser` → `POST /auth/register` with generated `firebase_uid`, then authenticated navigation.

- [ ] **Step 1: Apply web visual language:** navy hero block with `BrandLogo` + wordmark ("VenFlo" in `font-display`), white sheet card, `AppText` labels, `IconMail`/`IconLock` inside fields, `PrimaryButton` with `palette.blue`, error `Banner`.
- [ ] **Step 2: Login:** email + password fields (client validation only, as today), demo-account chips row, link to Register.
- [ ] **Step 3: Register:** first/last name, email, password + confirm, ToS switch; link to Login. Remove any Landing/ForgotPassword references.
- [ ] **Step 4: Verify:** smoke login with each demo account; `npx tsc --noEmit`.

---

### Task 8: Home tab + Projects tab split

**Files:**
- Create: `src/screens/dashboard/HomeScreen.tsx`
- Create: `src/screens/dashboard/ProjectListScreen.tsx` (content extracted from current `DashboardScreen.tsx`)
- Delete: `src/screens/dashboard/DashboardScreen.tsx` (after extraction)
- Modify: `src/navigation/ProjectStack.tsx` (index = `ProjectListScreen`), `src/navigation/AppTabs.tsx` (Home tab = `HomeScreen`)

**Interfaces:**
- `HomeScreen` consumes `state.projects.projects`; stat cards: Active, Below threshold (`band === 'fail'`), Not measured (`unchecked`), Compliant (`clear`); free-tier banner when `state.auth.currentUser?.User_Tier === 'free' && activeCount >= 2`; "Recent projects" = 3 newest; "View all projects" switches to the Projects tab via `navigation.navigate('ProjectsTab')`.
- `ProjectListScreen` consumes `fetchProjects` and renders `SearchField`, status `FilterChips` (All/Active/Completed/Archived), sort chips (Recent/Name/Score), pull-to-refresh, `EmptyState`, cards with `StatusChip` + `ScoreBadge` + venue/occupancy, tap → `FloorPlanViewer`.

- [ ] **Step 1: Extract and implement `ProjectListScreen`** from the current Dashboard implementation (search debounce 300 ms; keep the existing stat-aware filtering behavior where applicable).
- [ ] **Step 2: Implement `HomeScreen`** with `SectionHeader`s and `MetricCard`s using `useTheme()` accents.
- [ ] **Step 3: Wire both into navigation; delete the old file.**
- [ ] **Step 4: Verify:** `npx tsc --noEmit`; smoke search/filter/sort/pull-to-refresh, free-tier banner with `free@venflo.com`.

---

### Task 9: Notifications filters + day grouping

**Files:**
- Modify: `src/screens/notifications/NotificationsScreen.tsx`
- Modify: `src/store/notificationSlice.ts` (only if a selector/derived helper is needed; no API changes)

**Interfaces:** local filter state — severity (`all | critical | warning | info`), type (`all | compliance | simulation | regulatory | system`), read (`all | unread`); derived grouping via `dayGroup()`; existing deep-links (`Notif_ActionLink` regex → `FloorPlanViewer`/`ComplianceReport`) and mark-read/delete/mark-all actions stay.

- [ ] **Step 1: Add `FilterChips` rows and derived filtering** (newest first).
- [ ] **Step 2: Group with day headers** (`Today`, `Yesterday`, `Earlier`) using `font-mono` eyebrow labels.
- [ ] **Step 3: Restyle rows** — unread tint `palette.blueTint`, severity icon (`IconAlertCircle` red / `IconWarning` amber / `IconInfo` blue), timestamps via `formatDateTime`.
- [ ] **Step 4: Verify:** `npx tsc --noEmit`; smoke each filter combination + deep link.

---

### Task 10: Settings stack (Home, Profile, Preferences)

**Files:**
- Create: `src/screens/settings/SettingsHomeScreen.tsx`, `src/screens/settings/ProfileScreen.tsx`, `src/screens/settings/PreferencesScreen.tsx`
- Create: `src/navigation/SettingsStack.tsx`
- Delete: `src/screens/settings/AccountSettingsScreen.tsx`
- Modify: `src/navigation/AppTabs.tsx` (Settings tab = `SettingsStack`), `src/navigation/types.ts`

**Interfaces:**
- `SettingsStackParamList`: `{ SettingsHome: undefined; Profile: undefined; Preferences: undefined }`.
- `SettingsHomeScreen`: avatar initials, name/email, tier badge, rows (Profile `IconProfile`, Preferences `IconSliders`), Logout button (existing `logout` reducer), premium dev upgrade action retained.
- `ProfileScreen`: view + edit `User_FirstName`, `User_LastName`, `User_Email`, `User_Company` via `updateProfileAsync`; success `Banner`. No password/2FA sections.
- `PreferencesScreen`: theme swatches (4 `THEMES`, applies instantly, persisted on save), timezone list, date format options, units, notification push/sms switches; saves via `updatePreferencesAsync`; `useTheme()` for accents.

- [ ] **Step 1: Build `SettingsStack` and the three screens; remove the 2FA "Coming soon" block and any dead sections from the old file.**
- [ ] **Step 2: Persist preferences; confirm the theme recolors nav/tab/accent UI immediately after save (Task 3 provider already reads prefs).**
- [ ] **Step 3: Verify:** `npx tsc --noEmit`; smoke profile save, preference save + app reload persistence, logout.

---

### Task 11: Phase 1 verification and cleanup

**Files:** all touched files; no new code unless issues are found.

- [ ] **Step 1: Grep for leftovers:** `Landing`, `ForgotPassword`, `ProjectDetail`, emoji glyphs (`[\u{1F300}-\u{1FAFF}]`), raw `toLocaleDateString|toLocaleString`, unused imports of deleted screens.
- [ ] **Step 2: Run `npx tsc --noEmit`** — must be silent.
- [ ] **Step 3: Run `npx expo export --platform android`** — bundling must succeed.
- [ ] **Step 4: Manual smoke script** (Expo Go, Android, against `https://venflo.onrender.com`):
  1. Register → lands in app; Logout → Login → demo `planner@venflo.com`.
  2. Home stats match Projects list; `free@venflo.com` shows the 2-project lock.
  3. Projects search/filter/sort; open a project → Floor Plan; rail switches to Violations.
  4. Notifications filters + day grouping + mark-all + deep link.
  5. Settings → Profile edit persists; Preferences theme switch recolors UI and survives reload.
- [ ] **Step 5: Report** phase status with typecheck/export evidence.
