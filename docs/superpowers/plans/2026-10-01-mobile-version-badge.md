# Mobile Version Badge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mobile project cards (Projects tab + Home recents) show the saved version `v{N}` from `Proj_Version`, and tapping the badge opens the existing version-history screen (`ProjectStats`). Read-only — layout editing stays web-only.

**Architecture:** One new presentational component (`VersionBadge`) plus wiring in the two card surfaces. The value already arrives in `ProjectOut.Proj_Version` via `fetchProjects`; the target screen (`ProjectStats`) already exists in `ProjectStackParamList`. Mirrors the web project register's `v{N}` chip semantics (`Proj_Version ?? 1`).

**Tech Stack:** React Native + Expo (SDK 57) + TypeScript, existing components/theme. No new dependencies, no API changes, no backend/web changes.

## Global Constraints

- Mobile-only: touch exactly `venflo-mobile/src/components/VersionBadge.tsx` (new), `venflo-mobile/src/screens/dashboard/ProjectListScreen.tsx`, `venflo-mobile/src/screens/dashboard/HomeScreen.tsx`.
- No new Expo APIs — only React Native core components already used in this app (`View`, `TouchableOpacity`) and existing components (`AppText`, `useTheme`). Per `venflo-mobile/AGENTS.md`, do not introduce versioned Expo modules.
- Version label mirrors web exactly: `v{Proj_Version ?? 1}` (legacy rowless projects may show a stale counter, same as web).
- Card tap behavior is unchanged: it still opens `FloorPlanViewer`; the badge is a nested press target that opens `ProjectStats`.
- No mobile test runner and no `node_modules` in a fresh worktree — verification is inspection + review; owner smoke happens after.
- Regression sanity at the merge gate: backend `pytest` (466) and web lint/build must stay green (both untouched by this plan).

---

### Task 1: Version badge + wiring

**Files:**
- Create: `venflo-mobile/src/components/VersionBadge.tsx`
- Modify: `venflo-mobile/src/screens/dashboard/ProjectListScreen.tsx`
- Modify: `venflo-mobile/src/screens/dashboard/HomeScreen.tsx`

**Interfaces:**
- Consumes: `Project.Proj_Version` (`store/projectSlice` → `api/types.ts` `ProjectOut`), `ProjectStackParamList` routes (`FloorPlanViewer`, `ProjectStats`), theme palette (`navyTint`, `blue`), `AppText` variant `mono`.
- Produces: `<VersionBadge version={number | null | undefined} onPress?={() => void} />`.

- [ ] **Step 1: Create the badge**

Create `venflo-mobile/src/components/VersionBadge.tsx`:

```tsx
import { TouchableOpacity, View } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface VersionBadgeProps {
  version: number | null | undefined;
  /** When given, the badge opens the project's version history. */
  onPress?: () => void;
}

/**
 * The saved-version chip, mirroring the web project register's Version
 * column: v{N} from Proj_Version, read as v1 until a counter exists.
 */
export default function VersionBadge({ version, onPress }: VersionBadgeProps) {
  const { palette } = useTheme();
  const label = `v${version ?? 1}`;
  const body = (
    <View style={{ backgroundColor: palette.navyTint }} className="rounded-full px-2.5 py-1">
      <AppText variant="mono" className="text-[10.5px]" style={{ color: palette.blue }}>
        {label}
      </AppText>
    </View>
  );

  if (!onPress) return body;

  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Saved version ${label}. Open version history.`}
    >
      {body}
    </TouchableOpacity>
  );
}
```

- [ ] **Step 2: Wire it into the Projects tab**

In `venflo-mobile/src/screens/dashboard/ProjectListScreen.tsx`:

1. Add the import beside the other component imports:
```tsx
import VersionBadge from '../../components/VersionBadge';
```

2. Pass the history opener from `renderItem`:
```tsx
        renderItem={({ item }) => (
          <ProjectCard
            project={item}
            onPress={() => navigation.navigate('FloorPlanViewer', { projectId: item.Proj_ID })}
            onOpenVersions={() => navigation.navigate('ProjectStats', { projectId: item.Proj_ID })}
          />
        )}
```

3. Extend `ProjectCard` and place the badge beside the score:
```tsx
function ProjectCard({
  project,
  onPress,
  onOpenVersions,
}: {
  project: Project;
  onPress: () => void;
  onOpenVersions: () => void;
}) {
```
and in the footer row, replace the lone `ScoreBadge` with:
```tsx
        <View className="flex-row items-center gap-2">
          <ScoreBadge score={project.Proj_ComplianceScore} />
          <VersionBadge version={project.Proj_Version} onPress={onOpenVersions} />
        </View>
```

- [ ] **Step 3: Wire it into Home recents**

In `venflo-mobile/src/screens/dashboard/HomeScreen.tsx`:

1. Add the import:
```tsx
import VersionBadge from '../../components/VersionBadge';
```

2. Add the opener beside `openProject` (same nested-stack pattern, so the workspace's back button has a target):
```tsx
  const openVersions = (project: Project) => {
    navigation.navigate('ProjectsTab', {
      screen: 'ProjectStats',
      params: { projectId: project.Proj_ID },
      initial: false,
    });
  };
```

3. In the recent-project card, replace:
```tsx
              <View className="mt-2.5">
                <ScoreBadge score={project.Proj_ComplianceScore} size="sm" />
              </View>
```
with:
```tsx
              <View className="mt-2.5 flex-row items-center justify-between">
                <ScoreBadge score={project.Proj_ComplianceScore} size="sm" />
                <VersionBadge version={project.Proj_Version} onPress={() => openVersions(project)} />
              </View>
```

- [ ] **Step 4: Self-check**

Inspect all three files and confirm:
-  no other imports/behaviour changed;
-  `VersionBadge` handles `null`/`undefined` as `v1` (web parity) and renders the plain pill when `onPress` is omitted;
-  `ProjectStats` exists in `ProjectStackParamList` with `{ projectId: number }` (`navigation/types.ts:15`);
-  the badge sits inside the card's `TouchableOpacity` (nested press target; the card press still opens `FloorPlanViewer`);
-  `palette.navyTint` / `palette.blue` and `AppText variant="mono"` are established usage (StatusChip / ProjectStatsScreen).

- [ ] **Step 5: Commit**

```bash
git add venflo-mobile/src/components/VersionBadge.tsx venflo-mobile/src/screens/dashboard/ProjectListScreen.tsx venflo-mobile/src/screens/dashboard/HomeScreen.tsx
git commit -m "feat(mobile): show saved version on project cards and open history"
```

---

### Task 2: Verification

**Files:** none (verification gate; any fix gets its own commit).

- [ ] **Step 1: Inspection pass**

Re-read the diff and confirm the global constraints: exactly three files, no new Expo APIs, label semantics `v{Proj_Version ?? 1}`, card press unchanged.

- [ ] **Step 2: Regression sanity (untouched code)**

Run from the worktree:
- `backend/`: `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -q` → expect 466 passed.
- `venflo-web/`: `npm run lint` and `npm run build` → expect clean (only if node_modules is present; otherwise skip with a note).

- [ ] **Step 3: Owner smoke (optional, needs Expo Go)**

With the backend running: Projects tab cards and Home recents show `v{N}`; tapping the badge opens Stats for the correct project; tapping the card still opens the floor plan; pull-to-refresh reflects a version saved on web.

- [ ] **Step 4: No commit** unless a fix was required; if so, commit with a `fix(mobile): ...` message and repeat Step 1.
