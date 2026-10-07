# Share Layout (Emergency Response Brief) Gap Closure — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the Share Layout gaps: audit-log every credential event, change passcodes without invalidating the link, kill links on project delete, throttle brute force, freeze the evacuation snapshot, show the passcode once on web, and add tests.

**Architecture:** Extend the existing `backend/app/share` FastAPI package (new pure `throttle.py`, PATCH endpoint, fuller `SystemLog` coverage), touch `projects/router.py` for delete-time deactivation, then mirror the update capability in web (`ShareBrief.jsx`) and mobile (`ShareProjectScreen.tsx`). All passcode verification/hashing stays as-is.

**Tech Stack:** FastAPI + SQLAlchemy async + pytest (backend), React + Redux + Tailwind + vitest/RTL (web), React Native + Expo (mobile).

## Global Constraints

- **Do NOT commit.** The system prompt forbids commits unless the user explicitly asks. Skip all commit steps; leave changes in the working tree.
- Do not change the token format, PBKDF2 parameters, `/meta` response, or the passcode hash format.
- Passcode lengths stay 4–10 characters; the passcode value must never appear in logs.
- Follow existing file comments/copy tone (plain, explanatory, en-dash-free prose).
- Backend tests are pure-unit (no DB harness). Run from `backend/`: `.venv/Scripts/python.exe -m pytest tests/ -v`.
- Web checks run from `venflo-web/`: `npm run lint` and `npm test`. Mobile check from `venflo-mobile/`: `npx tsc --noEmit`.

---

### Task 1: Backend — failed-passcode throttle module

**Files:**
- Create: `backend/app/share/throttle.py`
- Test: `backend/tests/test_share_throttle.py`

**Interfaces:**
- Consumes: nothing.
- Produces: `PasscodeThrottle(max_failures=5, window_seconds=900, max_keys=10_000, clock=time.monotonic)` with `retry_after(key: str) -> int | None`, `record_failure(key: str) -> None`, `reset(key: str) -> None`; module singleton `throttle` (used in Task 2's brief endpoint integration — see spec; brief wiring will be done in Task 5).

- [ ] **Step 1: Write the failing test**

Create `backend/tests/test_share_throttle.py`:

```python
"""Failed-passcode throttling for public share links.

Pure accounting with an injectable clock, so the window is tested without
sleeping. Run with:  .venv/Scripts/python.exe -m pytest tests/test_share_throttle.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.share.throttle import PasscodeThrottle  # noqa: E402

KEY = "tok:203.0.113.7"


class FakeClock:
    def __init__(self, now=1000.0):
        self.now = now

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


def test_allows_attempts_below_the_threshold():
    throttle = PasscodeThrottle(clock=FakeClock())
    for _ in range(4):
        throttle.record_failure(KEY)
    assert throttle.retry_after(KEY) is None


def test_locks_out_at_the_threshold():
    throttle = PasscodeThrottle(clock=FakeClock())
    for _ in range(5):
        throttle.record_failure(KEY)
    assert throttle.retry_after(KEY) == 900


def test_lockout_counts_down_and_expires():
    clock = FakeClock()
    throttle = PasscodeThrottle(clock=clock)
    for _ in range(5):
        throttle.record_failure(KEY)

    clock.advance(300)
    assert throttle.retry_after(KEY) == 600

    clock.advance(600)
    assert throttle.retry_after(KEY) is None


def test_success_resets_the_window():
    clock = FakeClock()
    throttle = PasscodeThrottle(clock=clock)
    for _ in range(5):
        throttle.record_failure(KEY)

    throttle.reset(KEY)
    assert throttle.retry_after(KEY) is None


def test_keys_are_isolated():
    throttle = PasscodeThrottle(clock=FakeClock())
    for _ in range(5):
        throttle.record_failure(KEY)
    assert throttle.retry_after("tok:198.51.100.9") is None


def test_stale_windows_do_not_lock_after_the_window_passes():
    clock = FakeClock()
    throttle = PasscodeThrottle(clock=clock)
    for _ in range(3):
        throttle.record_failure(KEY)
    clock.advance(901)
    for _ in range(3):
        throttle.record_failure(KEY)
    # Only the last three failures count: three < five.
    assert throttle.retry_after(KEY) is None


def test_max_keys_evicts_the_oldest_key():
    throttle = PasscodeThrottle(max_keys=2, clock=FakeClock())
    throttle.record_failure("a")
    throttle.record_failure("b")
    throttle.record_failure("c")   # evicts "a"
    for _ in range(4):
        throttle.record_failure("a")
    # If "a" had survived, 1 + 4 failures would lock it out.
    assert throttle.retry_after("a") is None
```

- [ ] **Step 2: Run test to verify it fails**

Run: `.venv/Scripts/python.exe -m pytest tests/test_share_throttle.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.share.throttle'`

- [ ] **Step 3: Write the implementation**

Create `backend/app/share/throttle.py`:

```python
"""Failed-passcode throttling for public share links.

The public brief endpoint accepts guesses at a short passcode, so repeated
failures from one viewer must stop being free. This is a deliberately small
in-memory sliding window:

  * keyed by (token, client IP), so one attacker cannot lock every viewer out
    of a venue's brief and IP rotation does not reset a token's counter for
    every other address;
  * per process, which matches the single uvicorn worker this deploys as
    (render.yaml) — counters reset on deploy, which only removes a penalty;
  * no dependency and no migration, unlike a database-backed counter.

Behind a proxy `request.client.host` may be the proxy address; the key is
still namespaced per token, so the failure mode is a tighter shared bucket,
never a less protected one.
"""

import math
import time
from collections import deque


class PasscodeThrottle:
    """Sliding-window failure counter with a bounded number of keys."""

    def __init__(self, *, max_failures=5, window_seconds=900,
                 max_keys=10_000, clock=time.monotonic):
        self._max_failures = max_failures
        self._window = window_seconds
        self._max_keys = max_keys
        self._clock = clock
        self._failures: dict[str, deque[float]] = {}

    def retry_after(self, key: str) -> int | None:
        """Seconds the caller must wait, or None when under the threshold."""
        now = self._clock()
        entries = self._prune(key, now)
        if entries is None or len(entries) < self._max_failures:
            return None
        return max(1, math.ceil(entries[0] + self._window - now))

    def record_failure(self, key: str) -> None:
        now = self._clock()
        entries = self._prune(key, now)
        if entries is None:
            # Bound memory against token sweeps: drop the oldest key.
            if len(self._failures) >= self._max_keys:
                self._failures.pop(next(iter(self._failures)))
            entries = self._failures[key] = deque()
        entries.append(now)

    def reset(self, key: str) -> None:
        """Clear a key after a successful unlock."""
        self._failures.pop(key, None)

    def _prune(self, key: str, now: float) -> deque[float] | None:
        entries = self._failures.get(key)
        if entries is None:
            return None
        cutoff = now - self._window
        while entries and entries[0] <= cutoff:
            entries.popleft()
        if not entries:
            del self._failures[key]
            return None
        return entries


# One shared instance for the process. Tests construct their own.
throttle = PasscodeThrottle()
```

- [ ] **Step 4: Run test to verify it passes**

Run: `.venv/Scripts/python.exe -m pytest tests/test_share_throttle.py -v`
Expected: 7 passed

---

### Task 2: Backend — PATCH passcode endpoint + audit helper

**Files:**
- Modify: `backend/app/share/router.py` (schemas near line 60; new endpoint after `revoke_share_link` at line 162; helper near `_format_duration` at line 396)
- Test: `backend/tests/test_share_router_helpers.py`

**Interfaces:**
- Consumes: `hash_passcode` (existing), `get_owned_project`, `write_log`, `_link_to_response`.
- Produces: `SharePasscodeUpdate` body model; `PATCH /share/projects/{proj_id}/links/{link_id}` returning `ShareOut`; pure helper `passcode_change_detail(had_passcode: bool, has_passcode: bool) -> str`.

- [ ] **Step 1: Write the failing test**

Create `backend/tests/test_share_router_helpers.py`:

```python
"""Share router shaping helpers.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_share_router_helpers.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.share.router import passcode_change_detail  # noqa: E402


def test_adding_a_passcode_reads_as_added():
    assert passcode_change_detail(False, True) == "Passcode added"


def test_replacing_a_passcode_reads_as_changed():
    assert passcode_change_detail(True, True) == "Passcode changed"


def test_removing_a_passcode_names_the_consequence():
    detail = passcode_change_detail(True, False)
    assert "removed" in detail
    assert "open to anyone" in detail


def test_no_op_update_says_so():
    assert passcode_change_detail(False, False).startswith("Passcode unchanged")
```

- [ ] **Step 2: Run test to verify it fails**

Run: `.venv/Scripts/python.exe -m pytest tests/test_share_router_helpers.py -v`
Expected: FAIL with `ImportError: cannot import name 'passcode_change_detail'`

- [ ] **Step 3: Add the schema and endpoint**

In `backend/app/share/router.py`, after `ShareUnlock` (line 68) add:

```python
class SharePasscodeUpdate(BaseModel):
    # Same 4-10 constraint as creation. `null` removes the passcode and makes
    # the link open again; an empty string is rejected.
    passcode: str | None = Field(default=None, min_length=4, max_length=10)
```

After `revoke_share_link` (line 162) add:

```python
@router.patch("/projects/{proj_id}/links/{link_id}", response_model=ShareOut)
async def update_share_passcode(
    proj_id: int,
    link_id: int,
    body: SharePasscodeUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Change or remove a passcode without invalidating the link.

    The token is deliberately untouched: posters already on a wall keep
    working, and the passcode can be rotated independently of the artifact
    that carries the URL. A revoked link cannot be revived — it 404s.
    """
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(SharedLink).where(
            SharedLink.Shrlk_ID == link_id,
            SharedLink.Proj_ID == proj_id,
            SharedLink.Shrlk_IsActive == True,  # noqa: E712
        )
    )
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=404, detail="Share link not found")

    had_passcode = link.Shrlk_PasscodeHash is not None
    link.Shrlk_PasscodeHash = hash_passcode(body.passcode) if body.passcode else None
    write_log(db, severity="info", module="Sharing",
              event="Share link passcode updated",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"{passcode_change_detail(had_passcode, body.passcode is not None)}"
                     f" · '{project.Proj_Name}'")
    await db.commit()
    await db.refresh(link)
    return _link_to_response(link)
```

Add the pure helper before `_format_duration` (line 396):

```python
def passcode_change_detail(had_passcode: bool, has_passcode: bool) -> str:
    """Audit copy for a passcode transition. Never includes the value."""
    if has_passcode and had_passcode:
        return "Passcode changed"
    if has_passcode:
        return "Passcode added"
    if had_passcode:
        return "Passcode removed — link is now open to anyone with the URL"
    return "Passcode unchanged — link was already open"
```

- [ ] **Step 4: Run test to verify it passes**

Run: `.venv/Scripts/python.exe -m pytest tests/test_share_router_helpers.py -v`
Expected: 4 passed

---

### Task 3: Backend — audit entries for revoke and regenerate

**Files:**
- Modify: `backend/app/share/router.py` (`create_share_link` lines 98-125; `revoke_share_link` lines 144-162)

**Interfaces:**
- Consumes: `write_log` (existing), project from `get_owned_project`.
- Produces: `SystemLog` entries `module="Sharing"`, `event="Share link revoked"` on both explicit revoke and supersede-on-regenerate.

- [ ] **Step 1: Log superseded links on regenerate**

In `create_share_link`, replace the deactivation loop (lines 98-105) with:

```python
    existing = await db.execute(
        select(SharedLink).where(
            SharedLink.Proj_ID == proj_id,
            SharedLink.Shrlk_IsActive == True,  # noqa: E712
        )
    )
    superseded = 0
    for link in existing.scalars().all():
        link.Shrlk_IsActive = False
        superseded += 1
    if superseded:
        write_log(db, severity="warning", module="Sharing",
                  event="Share link revoked",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"Superseded by a new link for '{project.Proj_Name}'")
```

- [ ] **Step 2: Log explicit revokes**

In `revoke_share_link`, capture the project and add the log before the commit. Replace:

```python
    await get_owned_project(proj_id, current_user.User_ID, db)
```

with:

```python
    project = await get_owned_project(proj_id, current_user.User_ID, db)
```

and replace:

```python
    link.Shrlk_IsActive = False
    await db.commit()
```

with:

```python
    link.Shrlk_IsActive = False
    write_log(db, severity="warning", module="Sharing",
              event="Share link revoked",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"'{project.Proj_Name}' — every printed code stopped working")
    await db.commit()
```

- [ ] **Step 3: Verify the module still imports and the suite passes**

Run: `.venv/Scripts/python.exe -m pytest tests/ -q`
Expected: all tests pass (same count as before, no new failures)

---

### Task 4: Backend — deleted-project guard and frozen evacuation snapshot

**Files:**
- Modify: `backend/app/share/router.py` (`_active_link` lines 378-393; `_evacuation_summary` lines 315-364; `_latest_far_id` line 367)

**Interfaces:**
- Consumes: `Project` (already imported), `FlowAnalyticsReport`, `link.Far_ID`.
- Produces: `_active_link` returns 404 for tokens whose project is soft-deleted; `_evacuation_summary` reads only the pinned report.

- [ ] **Step 1: Guard `_active_link` against deleted projects**

Replace the query in `_active_link` with:

```python
    result = await db.execute(
        select(SharedLink)
        .join(Project, Project.Proj_ID == SharedLink.Proj_ID)
        .where(
            SharedLink.Shrlk_Token == token,
            SharedLink.Shrlk_IsActive == True,  # noqa: E712
            Project.Proj_DeletedAt.is_(None),
        )
    )
```

Update the docstring to mention deleted projects: "Unknown, revoked, and deleted-project tokens return the identical response..."

- [ ] **Step 2: Freeze `_evacuation_summary` to the pinned report**

Replace the fallback block (lines 323-335) with:

```python
    far = None
    if link.Far_ID:
        result = await db.execute(
            select(FlowAnalyticsReport).where(FlowAnalyticsReport.Far_ID == link.Far_ID)
        )
        far = result.scalar_one_or_none()

    if far is None:
        return {
            "has_simulation": False,
            "note": "No evacuation simulation was run when this brief was published.",
        }
```

Update the docstring: "RSET and congestion data from the report pinned when the link was published. Later simulation runs do not rewrite a brief already on a wall; the planner publishes a new code to refresh it."

- [ ] **Step 3: Note the pin-only usage on `_latest_far_id`**

Change its docstring/comment to: `"""Newest report for pinning at link-creation time. Never used to refresh an existing brief."""`

- [ ] **Step 4: Verify the suite still passes**

Run: `.venv/Scripts/python.exe -m pytest tests/ -q`
Expected: all pass

---

### Task 5: Backend — wire the throttle into the public brief route

**Files:**
- Modify: `backend/app/share/router.py` (imports near line 50; `get_response_brief` lines 179-197)

**Interfaces:**
- Consumes: `throttle` singleton from `app.share.throttle` (Task 1).
- Produces: `429` with `Retry-After` on locked-out passcode attempts.

- [ ] **Step 1: Import the throttle**

Add to the imports near line 50:

```python
from app.share.throttle import throttle
```

- [ ] **Step 2: Throttle the passcode check**

Replace the passcode block in `get_response_brief` (lines 193-195) with:

```python
    if link.Shrlk_PasscodeHash is not None:
        key = f"{token}:{request.client.host}"
        wait = throttle.retry_after(key)
        if wait is not None:
            raise HTTPException(
                status_code=429,
                detail="Too many incorrect attempts. Try again shortly.",
                headers={"Retry-After": str(wait)},
            )
        if not verify_passcode(body.passcode or "", link.Shrlk_PasscodeHash):
            throttle.record_failure(key)
            raise HTTPException(status_code=401, detail="Incorrect passcode.")
        throttle.reset(key)
```

- [ ] **Step 3: Verify the suite still passes and the app imports**

Run: `.venv/Scripts/python.exe -m pytest tests/ -q`
Expected: all pass

---

### Task 6: Backend — deactivate links when a project is deleted

**Files:**
- Modify: `backend/app/projects/router.py` (imports lines 11-21; `delete_project` lines 174-186)

**Interfaces:**
- Consumes: `SharedLink` model, `update` from sqlalchemy.
- Produces: soft-delete deactivates all active links in the same transaction + a `Sharing` audit entry.

- [ ] **Step 1: Extend imports**

Change line 11 to:

```python
from sqlalchemy import select, func, update
```

Change the model import (line 12) to include `SharedLink`:

```python
from app.models import User, Project, ProjectVersion, VenueType, SharedLink
```

- [ ] **Step 2: Deactivate + audit in delete_project**

Replace the body after the ownership guard (lines 181-186) with:

```python
    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    project.Proj_DeletedAt = func.now()
    result = await db.execute(
        update(SharedLink)
        .where(SharedLink.Proj_ID == proj_id,
               SharedLink.Shrlk_IsActive == True)  # noqa: E712
        .values(Shrlk_IsActive=False)
    )
    if result.rowcount:
        write_log(db, severity="warning", module="Sharing",
                  event="Share links revoked",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"'{project.Proj_Name}' deleted — {result.rowcount} active link(s) deactivated")
    write_log(db, severity="warning", module="Projects", event="Project deleted",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"'{project.Proj_Name}'")
    await db.commit()
```

- [ ] **Step 3: Verify the suite still passes**

Run: `.venv/Scripts/python.exe -m pytest tests/ -q`
Expected: all pass

---

### Task 7: Web — passcode update API + ShareBrief changes

**Files:**
- Modify: `venflo-web/src/api/endpoints.js` (`shareApi`, lines 359-381)
- Modify: `venflo-web/src/features/share/ShareBrief.jsx`

**Interfaces:**
- Consumes: `PATCH /share/projects/{proj_id}/links/{link_id}` from Task 2.
- Produces: `shareApi.updatePasscode(projId, linkId, passcode)`; ShareBrief "Change passcode" flow + show-once passcode card.

- [ ] **Step 1: Add the API method**

In `shareApi` after `revoke` (line 370), add:

```js
  updatePasscode: (projId, linkId, passcode) =>
    apiFetch(`/share/projects/${projId}/links/${linkId}`, {
      method: 'PATCH',
      body: { passcode: passcode || null },
    }),
```

- [ ] **Step 2: Add show-once state and reveal on publish**

In `ShareBrief.jsx`, add state after `summary` (line 36):

```js
  const [revealedPasscode, setRevealedPasscode] = useState(null);
```

In `generate` (line 132), after `setLink(created)` add:

```js
      setRevealedPasscode(usePasscode && passcode ? passcode : null);
```

In `revoke` (line 152), after `setSummary(null)` add:

```js
      setRevealedPasscode(null);
```

- [ ] **Step 3: Add the change-passcode handler**

After `revoke` (line 171), add:

```js
  /* Rotating the passcode must not cost the planner their QR codes, so this
     updates the hash on the existing token instead of re-minting the link. */
  const changePasscode = async () => {
    if (!link) return;
    setBusy(true);
    setError('');
    try {
      const updated = await shareApi.updatePasscode(
        id, link.Shrlk_ID, usePasscode && passcode ? passcode : null);
      setLink(updated);
      setRevealedPasscode(usePasscode && passcode ? passcode : null);
      setConfirming(null);
      setPasscode('');
      showToast(usePasscode
        ? 'Passcode changed. The QR code is unchanged — the old passcode no longer works.'
        : 'Passcode removed. The link is now open to anyone with the URL — the QR code still works.');
    } catch (err) {
      setError(err.message || 'Could not update the passcode.');
    } finally {
      setBusy(false);
    }
  };

  const copyPasscode = async () => {
    try {
      await navigator.clipboard.writeText(revealedPasscode);
      showToast('Passcode copied. It will not be shown again after you leave this page.');
    } catch {
      showToast('Could not copy. Write the passcode down before leaving.');
    }
  };
```

- [ ] **Step 4: Render the show-once card**

In the "Public link" section, after the closing `</div>` of the copy row (line 340), add:

```jsx
              {revealedPasscode && (
                <div className="mt-3 rounded-lg border border-venflo-accent/40 bg-venflo-accent-light p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                    Your passcode — shown once
                  </p>
                  <div className="mt-2 flex gap-2">
                    <code className="min-w-0 flex-1 rounded-lg border border-venflo-border bg-white px-3 py-2 font-mono text-[14px] tracking-widest text-venflo-gray-900">
                      {revealedPasscode}
                    </code>
                    <button
                      onClick={copyPasscode}
                      aria-label="Copy passcode"
                      className="shrink-0 rounded-lg border border-venflo-border bg-white px-3.5 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50"
                    >
                      Copy
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-venflo-text-soft">
                    It cannot be read back after you leave this page. Use “Change passcode” below
                    if you lose it.
                  </p>
                </div>
              )}
```

- [ ] **Step 5: Add the Change passcode action to "Manage the code"**

In the action row (lines 417-432), add a button between "Generate a new code" and "Revoke":

```jsx
                    <button
                      onClick={() => {
                        setUsePasscode(Boolean(link.has_passcode));
                        setPasscode('');
                        setConfirming('passcode');
                      }}
                      disabled={busy}
                      className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
                    >
                      Change passcode
                    </button>
```

Update the helper paragraph (lines 433-436) to:

```jsx
                  <p className="mt-2.5 text-[11.5px] leading-relaxed text-venflo-text-soft">
                    Change the passcode without touching the QR code. Generate a new code if the
                    poster has left the building. Revoke to take the brief offline entirely.
                  </p>
```

- [ ] **Step 6: Render the change-passcode confirm block**

After the `confirming === 'regenerate'` block (line 461), add:

```jsx
              {confirming === 'passcode' && (
                <Confirm
                  title={usePasscode ? 'Change the passcode?' : 'Remove the passcode?'}
                  body={usePasscode
                    ? 'The current passcode stops working immediately. The link and every printed QR code stay valid.'
                    : 'The brief becomes readable by anyone with the link or a printed QR code. The link itself stays valid.'}
                  action={usePasscode ? 'Update passcode' : 'Remove passcode'}
                  busy={busy}
                  disabled={usePasscode && passcode.length < 4}
                  onConfirm={changePasscode}
                  onCancel={() => {
                    setConfirming(null);
                    setUsePasscode(false);
                    setPasscode('');
                  }}
                >
                  <PasscodeChoice
                    enabled={usePasscode}
                    onToggle={setUsePasscode}
                    value={passcode}
                    onChange={setPasscode}
                    compact
                    note={usePasscode && !link.has_passcode
                      ? 'Reprint the poster afterwards so its passcode notice matches.'
                      : link.has_passcode
                        ? 'Enter a new code, or turn this off to make the link open.'
                        : null}
                  />
                </Confirm>
              )}
```

- [ ] **Step 7: Correct the "Live right now" copy for the frozen snapshot**

Replace the paragraph at lines 390-402 with:

```jsx
                  <p className="mt-3 text-[11.5px] leading-relaxed text-venflo-text-soft">
                    Compliance last verified {ago(summary.compliance.last_checked_at) || 'never'}.
                    Compliance and occupancy stay current, but evacuation figures are frozen when
                    the brief is published. Run the{' '}
                    <Link to={`/planner/projects/${id}/simulation`} className="font-semibold text-venflo-blue hover:underline">
                      simulation
                    </Link>{' '}
                    and generate a new code to refresh them.
                  </p>
```

- [ ] **Step 8: Lint**

Run: `npm run lint`
Expected: no new errors in the touched files

---

### Task 8: Web — ResponderBrief + ShareBrief tests

**Files:**
- Create: `venflo-web/src/features/share/ResponderBrief.test.jsx`
- Create: `venflo-web/src/features/share/ShareBrief.test.jsx`

**Interfaces:**
- Consumes: `shareApi` from `../../api/endpoints` (mocked), `useParams` from `react-router-dom` (mocked), `react-konva` (stubbed).
- Produces: regression coverage for the passcode gate, show-once card, passcode change, and revoke.

- [ ] **Step 1: Write the ResponderBrief tests**

Create `venflo-web/src/features/share/ResponderBrief.test.jsx`:

```jsx
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ResponderBrief from './ResponderBrief';
import { shareApi } from '../../api/endpoints';

vi.mock('react-router-dom', () => ({
  useParams: () => ({ token: 'tok-1' }),
}));

vi.mock('react-konva', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { Stage: Stub, Layer: Stub, Group: Stub, Rect: Stub, Line: Stub, Circle: Stub, Text: Stub };
});

vi.mock('../../api/endpoints', () => ({
  shareApi: { meta: vi.fn(), brief: vi.fn() },
}));

const brief = {
  venue: { venue_name: 'Grand Hall', project_name: 'Expo', width_m: 20, height_m: 15,
           floor_area_sqm: 300, event_date: null },
  occupancy: { expected: 100, code_maximum: 200, over_capacity: false },
  exits: [],
  exit_count: 0,
  evacuation: { has_simulation: false, note: 'No evacuation simulation was run when this brief was published.' },
  compliance: { safety_score: 90, last_checked_at: null, unresolved_total: 0, unresolved_critical: 0, violations: [] },
  layout: { placements: [], windows: [], doors: [] },
  generated_at: '2026-10-06T00:00:00Z',
};

describe('ResponderBrief', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the passcode gate when the link is protected', async () => {
    shareApi.meta.mockResolvedValue({ requires_passcode: true });
    render(<ResponderBrief />);
    expect(await screen.findByText(/enter the venue passcode/i)).toBeInTheDocument();
  });

  it('reports a wrong passcode without signing anyone out', async () => {
    shareApi.meta.mockResolvedValue({ requires_passcode: true });
    shareApi.brief.mockRejectedValue(new Error('Incorrect passcode.'));
    render(<ResponderBrief />);
    fireEvent.change(await screen.findByLabelText(/passcode/i), { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: /open the brief/i }));
    expect(await screen.findByText(/incorrect passcode/i)).toBeInTheDocument();
  });

  it('renders the brief after a correct passcode', async () => {
    shareApi.meta.mockResolvedValue({ requires_passcode: true });
    shareApi.brief.mockResolvedValue(brief);
    render(<ResponderBrief />);
    fireEvent.change(await screen.findByLabelText(/passcode/i), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: /open the brief/i }));
    expect(await screen.findByText('Grand Hall')).toBeInTheDocument();
  });

  it('shows the not-live gate for an unknown token', async () => {
    shareApi.meta.mockRejectedValue(new Error('This link is not valid or has been revoked.'));
    render(<ResponderBrief />);
    expect(await screen.findByText(/this link is not live/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Write the ShareBrief tests**

Create `venflo-web/src/features/share/ShareBrief.test.jsx`:

```jsx
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ShareBrief from './ShareBrief';
import { shareApi } from '../../api/endpoints';

vi.mock('react-router-dom', () => ({
  useParams: () => ({ id: '5' }),
  Link: ({ children, ...props }) => <a {...props}>{children}</a>,
}));

vi.mock('react-redux', () => ({
  useSelector: () => ({
    projects: [{ Proj_ID: 5, Proj_Name: 'Expo', Proj_VenueName: 'Grand Hall', Proj_LastCheckedAt: '2026-10-01T00:00:00Z' }],
  }),
}));

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr') },
}));

vi.mock('./poster', () => ({
  renderEntrancePoster: vi.fn().mockResolvedValue('data:image/png;base64,poster'),
}));

vi.mock('../../api/endpoints', () => ({
  shareApi: {
    list: vi.fn(), create: vi.fn(), updatePasscode: vi.fn(), revoke: vi.fn(),
    meta: vi.fn(), brief: vi.fn(),
  },
}));

const link = {
  Shrlk_ID: 7, Proj_ID: 5, Shrlk_Token: 'tok-1', Shrlk_IsActive: true,
  Shrlk_CreatedAt: '2026-10-06T00:00:00Z', has_passcode: true, share_path: '/r/tok-1',
};

describe('ShareBrief', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue() } });
  });

  it('shows the passcode once after publishing', async () => {
    shareApi.list.mockResolvedValue([]);
    shareApi.create.mockResolvedValue({ ...link, share_path: '/r/new' });
    render(<ShareBrief />);

    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Passcode'), { target: { value: '2468' } });
    fireEvent.click(screen.getByRole('button', { name: /publish response brief/i }));

    expect(await screen.findByText(/shown once/i)).toBeInTheDocument();
    expect(screen.getByText('2468')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /copy passcode/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('2468');
  });

  it('changes the passcode without changing the link', async () => {
    shareApi.list.mockResolvedValue([link]);
    shareApi.brief.mockResolvedValue({
      occupancy: { expected: 10, code_maximum: 100, over_capacity: false },
      exits: [], evacuation: { has_simulation: false }, compliance: { unresolved_total: 0, unresolved_critical: 0 },
    });
    shareApi.updatePasscode.mockResolvedValue({ ...link, has_passcode: true });
    render(<ShareBrief />);

    fireEvent.click(await screen.findByRole('button', { name: /change passcode/i }));
    fireEvent.change(screen.getByLabelText('Passcode'), { target: { value: '9753' } });
    fireEvent.click(screen.getByRole('button', { name: /update passcode/i }));

    await waitFor(() => expect(shareApi.updatePasscode).toHaveBeenCalledWith('5', 7, '9753'));
    expect(await screen.findByText('9753')).toBeInTheDocument();
    expect(screen.getByDisplayValue(/\/r\/tok-1$/)).toBeInTheDocument();
  });

  it('revokes after an explicit confirm', async () => {
    shareApi.list.mockResolvedValue([link]);
    shareApi.brief.mockResolvedValue({
      occupancy: { expected: 10, code_maximum: 100, over_capacity: false },
      exits: [], evacuation: { has_simulation: false }, compliance: { unresolved_total: 0, unresolved_critical: 0 },
    });
    shareApi.revoke.mockResolvedValue(null);
    render(<ShareBrief />);

    fireEvent.click(await screen.findByRole('button', { name: /^revoke$/i }));
    fireEvent.click(screen.getByRole('button', { name: /revoke the link/i }));

    await waitFor(() => expect(shareApi.revoke).toHaveBeenCalledWith('5', 7));
  });
});
```

- [ ] **Step 3: Run the tests**

Run: `npm test`
Expected: new tests pass. If the `useParams` mock returns string ids, assertions above match the component's `String(id)` usage.

- [ ] **Step 4: Lint**

Run: `npm run lint`
Expected: no new errors

---

### Task 9: Mobile — passcode update parity

**Files:**
- Modify: `venflo-mobile/src/api/endpoints.ts` (`shareApi`, lines 182-190)
- Modify: `venflo-mobile/src/screens/share/ShareProjectScreen.tsx`

**Interfaces:**
- Consumes: `PATCH /share/projects/{proj_id}/links/{link_id}` from Task 2.
- Produces: `shareApi.updatePasscode(projId, linkId, passcode)`; "Change passcode" card with update/remove.

- [ ] **Step 1: Add the API method**

In `shareApi` after `revoke` (line 189), add:

```ts
  updatePasscode: (projId: number, linkId: number, passcode?: string | null) =>
    apiFetch<ShareLinkOut>(`/share/projects/${projId}/links/${linkId}`, {
      method: 'PATCH',
      body: { passcode: passcode ?? null },
    }),
```

- [ ] **Step 2: Add state and handler in ShareProjectScreen**

Add state after `justCreatedPasscode` (line 37):

```tsx
  const [newPasscode, setNewPasscode] = useState('');
```

Add handlers after `handleRevoke` (line 120):

```tsx
  const applyPasscode = async (value: string | null) => {
    if (!activeLink) return;
    setBusy(true);
    setBanner(null);
    try {
      const updated = await shareApi.updatePasscode(projectId, activeLink.Shrlk_ID, value);
      setLinks([updated]);
      setJustCreatedPasscode(value);
      setNewPasscode('');
      setBanner({
        tone: 'success',
        message: value
          ? 'Passcode updated. The QR code is unchanged — the old passcode no longer works.'
          : 'Passcode removed. The link is now open to anyone with the URL — the QR code still works.',
      });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not update the passcode.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePasscode = () => {
    const trimmed = newPasscode.trim();
    if (trimmed.length < PASSCODE_MIN || trimmed.length > PASSCODE_MAX) {
      setBanner({ tone: 'error', message: `A passcode needs ${PASSCODE_MIN}–${PASSCODE_MAX} characters.` });
      return;
    }
    return applyPasscode(trimmed);
  };

  const handleRemovePasscode = () => {
    Alert.alert('Remove the passcode?', 'The brief becomes readable by anyone with the link or QR code.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => applyPasscode(null) },
    ]);
  };
```

- [ ] **Step 3: Render the change-passcode card**

After the Copy/Share button row (line 165), before the Revoke button (line 167), add:

```tsx
            <SectionHeader title="Change passcode" />
            <Card className="p-4">
              <AppText tone="soft" className="mb-3 text-[11.5px] leading-relaxed">
                Set a new passcode or remove the current one. The link and every printed QR code stay
                valid either way.
              </AppText>
              <FormField
                label="New passcode (4–10 characters)"
                value={newPasscode}
                onChangeText={setNewPasscode}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={PASSCODE_MAX}
                placeholder="Type a new code"
              />
              <PrimaryButton
                label={busy ? 'Updating…' : 'Update passcode'}
                busy={busy}
                onPress={handleUpdatePasscode}
              />
              {activeLink.has_passcode ? (
                <TouchableOpacity onPress={handleRemovePasscode} className="mt-3 items-center rounded-lg border border-venflo-border py-2.5">
                  <AppText variant="body-semibold" tone="soft" className="text-[12px]">
                    Remove passcode
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </Card>
```

- [ ] **Step 4: Fix the frozen-snapshot copy**

Replace the sentence "and the latest simulated evacuation time" in the hint card (lines 204-207) with "and the evacuation time frozen when the link was created".

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors in the touched files (pre-existing errors, if any, unchanged)

---

### Task 10: Docs + full verification

**Files:**
- Modify: `DEVELOPMENT-ROADMAP.md` (known-gap note, lines 40-45)

**Interfaces:**
- Consumes: all prior tasks.
- Produces: roadmap reflects the fix; final verification evidence.

- [ ] **Step 1: Update the roadmap gap note**

Read `DEVELOPMENT-ROADMAP.md:35-50`, then replace the gap entry about project deletion not deactivating share links with a resolved note, e.g.:

```markdown
- ~~Deleting a project does not deactivate its share links.~~ **Resolved (2026-10-06):**
  `DELETE /projects/{id}` now deactivates active `SharedLink` rows in the same transaction,
  audits the revocation, and the public share routes reject tokens whose project is
  soft-deleted.
```

- [ ] **Step 2: Full backend test run**

Run: `.venv/Scripts/python.exe -m pytest tests/ -v` (from `backend/`)
Expected: all pass, including `test_share_throttle.py` (7) and `test_share_router_helpers.py` (4)

- [ ] **Step 3: Full web check**

Run: `npm run lint` then `npm test` (from `venflo-web/`)
Expected: lint clean; all tests pass including the two new share test files

- [ ] **Step 4: Mobile typecheck**

Run: `npx tsc --noEmit` (from `venflo-mobile/`)
Expected: no new errors

- [ ] **Step 5: Manual smoke checklist (report results, do not commit)**

1. Publish a brief with passcode `1111`; confirm show-once card + Copy.
2. Change passcode to `2222`; confirm URL unchanged, `1111` fails, `2222` opens.
3. Remove passcode; confirm link opens without entry.
4. Revoke; confirm 404 and a `Share link revoked` entry in `SystemLog`.
5. Delete the project; confirm its share URL 404s and the `Sharing` log entry exists.
6. Enter 5 wrong passcodes; confirm the 6th returns 429 with a `Retry-After` header.
7. Re-run a simulation after publishing; confirm the responder brief still shows the frozen figure until a new code is generated.
