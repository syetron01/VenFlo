# Version History in the Project List — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the "Statistics" surface and put version history where projects live: a **Version** column in the project register whose number opens a version-history modal, with the **Save version** buttons unchanged.

**Architecture:** The Statistics screen's content moves into a new `VersionHistoryModal` opened from the project list; the list gains a clickable `v{N}` cell fed by the existing `Proj_Version` counter; a small slice reducer keeps that counter fresh after a save. Web-only: the list endpoint already returns `Proj_Version`, and the modal reuses `fetchProjectStats` and the existing Premium CSV endpoint. Mobile keeps its own Stats screen untouched.

**Tech Stack:** React 19 + Redux Toolkit + Tailwind (web). No backend, mobile, or dependency changes.

**Spec note:** This supersedes the Statistics-screen/nav-tile portion of `docs/superpowers/specs/2026-10-01-project-version-history-design.md`; the versioning engine, endpoints, and Save version flow are unchanged.

## Global Constraints

- **Web-only.** No backend changes, no migrations, no mobile changes.
- **No new dependencies**; the web app has no test runner — verification is `npm run lint` + `npm run build` + manual smoke.
- Null metrics render "—", never 0.
- CSV export stays Premium-gated (server-enforced) and moves into the modal header.
- The Version chip shows `Proj_Version` as stored (pre-feature seed projects may show e.g. `v8` with an empty modal until their next save re-syncs).
- Modal follows `EditProjectModal` conventions: Escape/backdrop close unless busy, `role="dialog"` + `aria-modal` + `aria-labelledby`, inline `role="alert"` error.
- Run web commands from `venflo-web/`: `npm run lint`, `npm run build`.

---

### Task 1: Version column + history modal in the project list

**Files:**
- Create: `venflo-web/src/features/planner/VersionHistoryModal.jsx`
- Modify: `venflo-web/src/features/planner/ProjectList.jsx`
- Modify: `venflo-web/src/store/projectSlice.js`
- Modify: `venflo-web/src/features/canvas/LayoutEditor.jsx`
- Modify: `venflo-web/src/features/compliance/ConstraintAnalysis.jsx`

**Interfaces:**
- Consumes: `fetchProjectStats` (`projectSlice.js`), `projectApi.exportVersions`, `formatDate`/`useDateTimePrefs`, `state.projects.projectStats` (keyed by project id), `Project.Proj_Version` in `state.projects.projects`.
- Produces:
  - `<VersionHistoryModal project onClose />` — opens history for the project row.
  - `setProjectVersion({ projectId, version })` slice action — keeps the list counter in sync after a save.

- [ ] **Step 1: Create the modal**

Create `venflo-web/src/features/planner/VersionHistoryModal.jsx`:

```jsx
import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { fetchProjectStats } from '../../store/projectSlice';
import { projectApi } from '../../api/endpoints';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

/**
 * Version history for one project, opened from the project register's
 * Version column: the headline metrics with their movement since v1, then
 * the version-by-version table of what changed. A NULL metric renders as
 * "—", never 0 — "not measured" and "scored zero" are different claims,
 * and only the rule engine's safety score is measured today.
 */

const pct = (value) => (value == null ? '—' : `${Math.round(value)}%`);

function sinceV1(stats, key) {
  const values = stats.map((v) => v[key]).filter((v) => v != null);
  if (values.length < 2) return '—';
  const diff = Math.round(values[values.length - 1] - values[0]);
  if (diff === 0) return 'no change since v1';
  return `${diff > 0 ? '+' : ''}${diff} since v1`;
}

export default function VersionHistoryModal({ project, onClose }) {
  const dispatch = useDispatch();
  const prefs = useDateTimePrefs();
  const { currentUser } = useSelector((state) => state.auth);
  const { projectStats } = useSelector((state) => state.projects);
  const stats = projectStats[project.Proj_ID] || [];
  const isFree = currentUser?.User_Tier === 'free';

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    dispatch(fetchProjectStats(project.Proj_ID))
      .unwrap()
      .catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dispatch, project.Proj_ID, reloadKey]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !exporting) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, exporting]);

  const handleExport = async () => {
    if (isFree || exporting || stats.length === 0) return;
    setExporting(true);
    setExportError('');
    try {
      await projectApi.exportVersions(project.Proj_ID);
    } catch (err) {
      setExportError(err?.message || 'Could not export the version history.');
    } finally {
      setExporting(false);
    }
  };

  const latest = stats[stats.length - 1] || null;
  const cards = [
    {
      label: 'Layout Accuracy',
      value: latest?.layoutAccuracy,
      change: sinceV1(stats, 'layoutAccuracy'),
    },
    {
      label: 'Safety Compliance',
      value: latest?.safetyCompliance ?? project.Proj_ComplianceScore,
      change: sinceV1(stats, 'safetyCompliance'),
    },
    {
      label: 'Optimization',
      value: latest?.optimization ?? project.Proj_OptimizationScore,
      change: sinceV1(stats, 'optimization'),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !exporting && onClose()} />

      <div role="dialog" aria-modal="true" aria-labelledby="version-history-title"
           className="relative z-10 max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="version-history-title" className="text-[16px] font-bold text-venflo-text">
              Version history
            </h2>
            <p className="mt-0.5 text-[12px] text-venflo-text-soft">{project.Proj_Name}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExport}
              disabled={isFree || exporting || stats.length === 0}
              title={isFree ? 'Premium feature — upgrade in Account Settings' : undefined}
              className="rounded-lg border border-venflo-border px-3.5 py-2 text-[12.5px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
            >
              {exporting ? 'Preparing…' : `${isFree ? '🔒 ' : ''}Export CSV`}
            </button>
            <button onClick={onClose} disabled={exporting} aria-label="Close"
                    className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text">
              ✕
            </button>
          </div>
        </div>

        {exportError && (
          <p role="alert" className="mt-3 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {exportError}
          </p>
        )}

        {/* Headline metrics */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {cards.map((m) => (
            <div key={m.label} className="rounded-xl border border-venflo-gray-200 bg-white p-4">
              <p className="text-[11px] uppercase text-venflo-gray-500">{m.label}</p>
              <p className="mt-1 text-2xl font-bold text-venflo-gray-900">{pct(m.value)}</p>
              <p className="mt-1 text-[11px] text-venflo-text-soft">{m.change}</p>
            </div>
          ))}
        </div>

        {/* Version table */}
        <div className="mt-4 overflow-hidden rounded-xl border border-venflo-gray-200 bg-white">
          {loading ? (
            <div className="space-y-2 p-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-5 animate-pulse rounded bg-venflo-gray-100" />
              ))}
            </div>
          ) : loadFailed ? (
            <div className="p-10 text-center">
              <p className="text-[14px] font-bold text-venflo-text">Could not load the version history</p>
              <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
                The server did not answer. Check your connection and try again.
              </p>
              <button onClick={() => setReloadKey((k) => k + 1)}
                      className="mt-4 rounded-lg border border-venflo-border px-4 py-2 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50">
                Try again
              </button>
            </div>
          ) : stats.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-[14px] font-bold text-venflo-text">No versions recorded yet</p>
              <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
                A first version is saved automatically when the project gets its first asset.
                After that, use <b>Save version</b> in the Layout Editor or Constraint Analysis
                to checkpoint the layout and explain why.
              </p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-venflo-gray-200 bg-venflo-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Version</th>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-left font-semibold">Accuracy</th>
                  <th className="px-4 py-3 text-left font-semibold">Compliance</th>
                  <th className="px-4 py-3 text-left font-semibold">Optimization</th>
                  <th className="px-4 py-3 text-left font-semibold">Changes</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((v) => (
                  <tr key={v.version} className="border-b border-venflo-gray-100 align-top last:border-b-0">
                    <td className="px-4 py-3 font-medium">v{v.version}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-venflo-gray-500">
                      {v.date ? formatDate(v.date, prefs) : '—'}
                    </td>
                    <td className="px-4 py-3">{pct(v.layoutAccuracy)}</td>
                    <td className="px-4 py-3">{pct(v.safetyCompliance)}</td>
                    <td className="px-4 py-3">{pct(v.optimization)}</td>
                    <td className="px-4 py-3 text-xs text-venflo-gray-500">{v.changes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add the `setProjectVersion` slice action**

In `venflo-web/src/store/projectSlice.js`, inside `reducers`, after `updateProjectCompliance`, add:

```js
    setProjectVersion(state, action) {
      // A successful "Save version" returns the new counter; mirror it so the
      // project register's Version chip is not stale until the next fetch.
      const { projectId, version } = action.payload;
      const proj = state.projects.find((p) => String(p.Proj_ID) === String(projectId));
      if (proj) proj.Proj_Version = version;
      if (state.currentProject && String(state.currentProject.Proj_ID) === String(projectId)) {
        state.currentProject.Proj_Version = version;
      }
    },
```

And add `setProjectVersion` to the destructured export at the bottom of the file:

```js
export const {
  setCurrentProject, createProject, deleteProject, duplicateProject,
  addPlacement, updatePlacement, removePlacement,
  autoArrange, clearCanvas, updateProjectCompliance, setProjectVersion,
} = projectSlice.actions;
```

- [ ] **Step 3: Keep the counter fresh after a save**

In `venflo-web/src/features/canvas/LayoutEditor.jsx`, add `setProjectVersion` to the existing `../../store/projectSlice` import, then update the handler:

```jsx
  const handleVersionSaved = (version) => {
    dispatch(setProjectVersion({ projectId: Number(id), version: version.ProjV_Version }));
    setShowSaveVersion(false);
    setVersionToast(`Saved v${version.ProjV_Version} to the version history.`);
    setTimeout(() => setVersionToast(''), 3500);
  };
```

In `venflo-web/src/features/compliance/ConstraintAnalysis.jsx`, add `setProjectVersion` to the existing `../../store/projectSlice` import, then update the modal's `onSaved`:

```jsx
          onSaved={(version) => {
            dispatch(setProjectVersion({ projectId: Number(id), version: version.ProjV_Version }));
            setShowSaveVersion(false);
            setToast(`Saved v${version.ProjV_Version} to the version history.`);
            setTimeout(() => setToast(''), 2800);
          }}
```

- [ ] **Step 4: Add the Version column and mount the modal in `ProjectList.jsx`**

1. Import after the `EditProjectModal` import:
```jsx
import VersionHistoryModal from './VersionHistoryModal';
```

2. State after `const [editing, setEditing] = useState(null);`:
```jsx
  const [viewingVersions, setViewingVersions] = useState(null); // project open in the version modal
```

3. Replace the desktop `<colgroup>` (six columns) with seven:
```jsx
              <colgroup>
                <col className="w-[11%]" />
                <col className="w-[17%]" />
                <col className="w-[8%]" />
                <col className="w-[18%]" />
                <col className="w-[11%]" />
                <col className="w-[25%]" />
                <col className="w-[10%]" />
              </colgroup>
```

4. Add the header after `<Th>Name</Th>`:
```jsx
                  <Th>Version</Th>
```

5. Add the cell after `<td className="px-4 py-3.5"><NameCell project={p} /></td>`:
```jsx
                    <td className="px-4 py-3.5"><VersionCell project={p} onOpen={setViewingVersions} /></td>
```

6. Mobile card: inside the `<div className="min-w-0">`, after the venue line:
```jsx
                    <div className="mt-1"><VersionCell project={p} onOpen={setViewingVersions} /></div>
```

7. Add the cell component after `VenueCell`:
```jsx
/** The stored counter, as a chip the history opens from. */
function VersionCell({ project, onOpen }) {
  const version = project.Proj_Version ?? 1;
  return (
    <button
      onClick={() => onOpen(project)}
      title={`View version history for ${project.Proj_Name}`}
      aria-label={`View version history for ${project.Proj_Name} (v${version})`}
      className="inline-flex items-center rounded-full border border-venflo-border bg-white px-2.5 py-1 font-mono text-[11.5px] font-semibold text-venflo-blue transition-colors hover:border-venflo-blue hover:bg-venflo-navy-tint"
    >
      v{version}
    </button>
  );
}
```

8. Render the modal after the `EditProjectModal` block:
```jsx
      {viewingVersions && (
        <VersionHistoryModal
          project={viewingVersions}
          onClose={() => setViewingVersions(null)}
        />
      )}
```

- [ ] **Step 5: Lint and build**

Run (from `venflo-web/`): `npm run lint` then `npm run build`.
Expected: no warnings in touched files; build succeeds.

- [ ] **Step 6: Commit**

```bash
git add venflo-web/src/features/planner/VersionHistoryModal.jsx venflo-web/src/features/planner/ProjectList.jsx venflo-web/src/store/projectSlice.js venflo-web/src/features/canvas/LayoutEditor.jsx venflo-web/src/features/compliance/ConstraintAnalysis.jsx
git commit -m "feat(web): show version history in the project list"
```

---

### Task 2: Remove the Statistics surface

**Files:**
- Delete: `venflo-web/src/features/planner/ProjectStatisticsReports.jsx`
- Modify: `venflo-web/src/App.jsx` (remove import line 28 and route line 108)
- Modify: `venflo-web/src/layouts/PlannerLayout.jsx` (remove `'stats'` from `workflowPaths:49`, the `stats: IconAnalytics` key from `tileIconMap:176`, and the tile object at `:223`)

**Interfaces:**
- Consumes: nothing.
- Produces: no `/planner/projects/:id/stats` route (old URLs fall through to the existing `* → /` redirect); no Statistics workflow tile.

- [ ] **Step 1: Remove the route and import**

In `venflo-web/src/App.jsx`:
- Delete `import ProjectStatisticsReports from './features/planner/ProjectStatisticsReports';`
- Delete `<Route path="projects/:id/stats" element={<ProjectStatisticsReports />} />`

- [ ] **Step 2: Remove the nav entry**

In `venflo-web/src/layouts/PlannerLayout.jsx`:
- `workflowPaths` becomes `['editor', 'compliance', 'simulation', 'flow-analytics', 'share', 'review']`
- `tileIconMap` drops the `stats: IconAnalytics` entry
- delete the `{ to: id ? `/planner/projects/${id}/stats` : ..., label: 'Statistics', ... }` tile object and its comment

- [ ] **Step 3: Delete the screen**

```bash
git rm venflo-web/src/features/planner/ProjectStatisticsReports.jsx
```

- [ ] **Step 4: Verify no dangling references**

Run from the repo root:
```powershell
rg -n "ProjectStatisticsReports|/stats|tileIconMap\[.*stats|'stats'" venflo-web/src
```
Expected: only `projectApi.stats` / `fetchProjectStats` / `projectStats` matches (the data layer stays); no route, tile, or screen references.

- [ ] **Step 5: Lint and build**

Run (from `venflo-web/`): `npm run lint` then `npm run build`.
Expected: no warnings in touched files; build succeeds.

- [ ] **Step 6: Commit**

```bash
git add venflo-web/src/App.jsx venflo-web/src/layouts/PlannerLayout.jsx
git commit -m "refactor(web): retire the statistics screen in favor of the version modal"
```

(The `git rm` from Step 3 is staged and lands in the same commit; `git add -A` is an acceptable alternative if the pathspec above leaves it unstaged.)

---

### Task 3: Integration verification

**Files:** none (verification gate; any fix gets its own commit).

- [ ] **Step 1: Backend regression suite**

Run (from `backend/`): `.venv\Scripts\python.exe -m pytest tests/ -q` (or the absolute venv path if the worktree has none).
Expected: 466 passed (backend untouched).

- [ ] **Step 2: Web lint + build**

Run (from `venflo-web/`): `npm run lint`; `npm run build`
Expected: clean on touched files; build succeeds.

- [ ] **Step 3: Manual browser smoke**

With backend + web running and a planner logged in:
1. Projects list shows the **Version** column between Name and Venue; each row has a `v{N}` chip (mobile cards too).
2. Clicking the chip opens **Version history** for that project: metrics cards, version table with Date/Accuracy/Compliance/Optimization/Changes, dates in the user's format.
3. A project with no history shows "No versions recorded yet".
4. Premium user: **Export CSV** downloads the file; Free user: button is disabled with 🔒.
5. Editor → **Save version** still works; returning to the Projects list shows the incremented `v{N}` without a manual refresh.
6. The workflow rail no longer shows "Statistics"; visiting `/planner/projects/{id}/stats` redirects home.

- [ ] **Step 4: Mobile untouched**

No mobile changes were made; its own Stats screen still works. No action needed beyond noting it.

- [ ] **Step 5: No commit** unless a fix was required; if so, commit with a `fix(...)` message and re-run Steps 1-2.
