# Admin Platform Health Monitoring — Design

**Date:** 2026-10-01
**Status:** Approved design, implementing
**Feature area:** Module 2 (Admin) — Monitor Platform Health; Admin Dashboard + Admin Settings
**KB references:** `18-…functional-decomposition-diagram.md` (M2_SA2), `19-…use-case-diagram-dfd.md`,
`20-…user-interface-design-web.md:53,61`, `22-…storyboard.md:33`

## Goal

Give administrators a real, read-only platform health report on the System Command Center
and in Admin Settings. Nothing is reported that the platform cannot actually measure. The
public `GET /health` endpoint stays a simple liveness response for Render; detailed
diagnostics live behind `require_admin`.

## What is measured

`backend/app/platform_health.py` runs three probes per request:

| Check | Probe | Healthy when |
|---|---|---|
| API Availability (`api`) | Event-loop scheduling delay via `asyncio.sleep(0)` round trip | delay < 250 ms |
| Database Connectivity (`database`) | `SELECT 1` on the request's read-only session | query completes |
| Fire Code Rule Loading (`fire_code_rules`) | Active-rule count grouped by `Frcode_Category` | at least 1 active rule |

Each probe is wrapped by `run_check` with its own `asyncio.wait_for` timeout
(defaults: API 2 s, database 8 s, rules 8 s — configurable, sized for the
Render→Supabase Tokyo round trip and cold starts).

Each check returns: `id`, `label`, `status`, `durationMs`, `message`, `checkedAt`, and
optional `details` (rule counts per category). Failures log the real exception
server-side and return a generic message; credentials and internal errors never reach
the UI.

### API probe limitation

The probe runs inside the API process, so it proves the current request is being served
and measures event-loop responsiveness. It cannot detect a dead worker that is not
serving requests; Render's external check on `/health` is the liveness mechanism for
that. This limitation is documented in the module docstring.

## Status meanings

- **healthy** — all three probes completed and passed. No action needed.
- **degraded** — the platform is serving and the database responds, but a non-critical
  capability is impaired: no active Fire Code rules are loaded, or the rules probe
  failed/timed out. Compliance checking cannot be trusted against the current rule set.
- **unavailable** — a critical dependency failed or timed out: API responsiveness or
  database connectivity. Project, layout, and compliance operations cannot be trusted.

Overall status is the worst per-check status. If the database probe is unavailable, the
rules probe is skipped with an explicit "Skipped because the database probe did not
succeed." result instead of hanging for a second timeout.

The admin endpoint always returns HTTP 200 with a `status` field (a 5xx would make the
client throw and hide the diagnostics) and sets `Cache-Control: no-store`.

## Explicitly not measured

Returned in `notMeasured[]`; these never affect the overall status and carry no
hardcoded values:

| Item | Why |
|---|---|
| System Uptime | No availability history is recorded; no process start time is exported |
| API Latency | No latency metrics are aggregated; per-check durations are single samples, not averages |
| Queued Jobs | Simulations run in-process via `anyio.to_thread`; there is no background job queue |
| Rule Category Health | Rule categories have no per-category probe; only that the active rule set loads is verified |

## Response contract

```json
{
  "status": "healthy | degraded | unavailable",
  "checkedAt": "2026-10-01T12:00:00+00:00",
  "checks": [
    { "id": "api", "label": "API Availability", "status": "healthy",
      "durationMs": 0.8, "message": "...", "checkedAt": "..." },
    { "id": "database", "label": "Database Connectivity", "status": "healthy",
      "durationMs": 7.2, "message": "...", "checkedAt": "..." },
    { "id": "fire_code_rules", "label": "Fire Code Rule Loading", "status": "healthy",
      "durationMs": 5.1, "message": "8 active rules loaded across 4 categories.",
      "details": { "activeRuleCount": 8, "categoryCount": 4, "categories": { "...": 3 } },
      "checkedAt": "..." }
  ],
  "notMeasured": [
    { "id": "uptime", "label": "System Uptime", "reason": "..." }
  ]
}
```

## Frontend

- `adminApi.getPlatformHealth()` calls `GET /admin/health` with a 15 s client-side
  `AbortSignal.timeout` so a stalled backend cannot spin the UI forever.
- `adminSlice` stores `platformHealth`, `healthStatus` (`idle|loading|succeeded|failed`),
  `healthError`. A failed refresh keeps the previous report so the UI can show stale data.
- `PlatformHealthPanel` is presentational (props only) and has two variants:
  - `dashboard`: overall status pill, last checked, stale indicator, Refresh, issues
    needing attention, and links to System Logs / Admin Settings.
  - `settings`: full per-check rows with durations and details, a Run diagnostics action,
    and the full `notMeasured` list with reasons.
- Stale threshold is 5 minutes, re-evaluated on a 30 s tick. Data is hydrated once per
  admin layout mount alongside the existing admin fetches.

## Redesign (second pass)

### Dashboard presentation

Platform Health is the first section after the page head, unframed (the three check cards
are the only cards — no card inside a card):

```
Platform Health                                            [Refresh]
[icon] Healthy · 3 of 3 checks passed    Last checked Oct 1, 7:51 PM

[ API card ]        [ Database card ]        [ Fire Code Rules card ]
```

- Summary text (`summaryText`) is derived from measured check statuses only:
  `Healthy · 3 of 3 checks passed`.
- Each card carries an icon, a plain-language status word (API → Reachable,
  Database → Connected, Fire Code Rules → Ready; other statuses → Degraded /
  Unavailable), and one sentence about what was checked. The rules sentence uses the
  measured `details.activeRuleCount`.
- Status is never colour-only: every card and the summary include text plus an icon.
- Failing cards add affected-work copy and a relevant link: API/Database → System Logs,
  Fire Code Rules → Fire Code Rules management.
- `Not measured` is removed from the dashboard; it lives under **Additional monitoring**
  in Admin Settings.

### State rules

| State | Presentation |
|---|---|
| Healthy / Degraded / Unavailable | Summary as above; failing cards explain impact and link |
| Loading, no report | Spinner + “Checking platform health…”, disabled button, skeleton cards |
| Refreshing, report present | Last report stays; button reads “Checking…”, disabled |
| Failed refresh, report present | Summary reads “Refresh failed — showing last result”; subline carries the last successful time and status. A green Healthy summary is never presented as current |
| Failed, no report | “Could not load platform health” + error + Retry |
| Stale (>5 min) | Status stays but is flagged “Stale data · Over 5 minutes old — refresh for current results.” |

### Timeout budget

- Server worst case: 18 s (`DEFAULT_TIMEOUTS` = 2 + 8 + 8; locked by a backend test).
- Client: `PLATFORM_HEALTH_CLIENT_TIMEOUT_MS = 20_000` in
  `venflo-web/src/utils/platformHealth.js`, used by `adminApi.getPlatformHealth()`;
  a frontend test asserts it stays above the server worst case.

### Dashboard label corrections

- “Active Users” counts `User_Status === 'active'` only.
- System Logs module meta and the System Logs screen use `countLogsFromToday`
  (local-day comparison, same convention as the log filters) — “1 event today”.
- “Needs review” is rendered only when at least one critical log exists; at zero the
  card shows a neutral “Clear” pill.

## Tests

- Backend (`backend/tests/test_platform_health.py`): healthy report shape, degraded
  (zero rules / rules timeout), unavailable (database or API failure), timeout mapping
  and duration, skipped rules probe, admin access (planner → 403), error hygiene
  (probe exception text never appears in the response), pure status classifiers, and the
  18 s timeout budget.
- Frontend: `PlatformHealthOverview.test.jsx` (summary counts, card words/sentences,
  impact + links, failed-refresh never shown as current, loading, stale, refresh
  callback, no Additional monitoring on the dashboard), `PlatformHealthPanel.test.jsx`
  (settings detail + Additional monitoring), `AdminDashboard.test.jsx` (label
  corrections), `adminMetrics.test.js` (today count), `platformHealth.test.js`
  (timeout budget, summary helpers).


