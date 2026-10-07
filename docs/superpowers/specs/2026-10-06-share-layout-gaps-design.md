# Share Layout (Emergency Response Brief) — Gap Closure Design

**Date:** 2026-10-06
**Status:** Approved design, pending implementation plan
**Feature area:** Generative Layout Design Canvas (web) + Shared backend + Mobile companion

## Goal

Close the remaining gaps between the KB's "Share Project Link & Passcode" (Share Layout)
feature and the already-shipped "Emergency Response Brief" implementation: audit-log every
credential event, allow changing a passcode without invalidating the URL/QR, deactivate
links when a project is deleted, throttle passcode brute-force attempts, show the passcode
once with a copy affordance on web (mobile already does), freeze the evacuation snapshot at
publish time, and back the new logic with tests.

## Context

The feature is already implemented and working (commit `4baf40e`, mobile parity `88789ef`):

- Backend: `backend/app/share/router.py` (create / list / revoke / meta / brief),
  `backend/app/share/security.py` (token + PBKDF2 passcode), `SharedLink` model
  (`backend/app/models.py:338`), migration `001_initial_schema.sql:276`.
- Web: `venflo-web/src/features/share/ShareBrief.jsx` (owner) and `ResponderBrief.jsx`
  (public), route `/r/:token` (`venflo-web/src/App.jsx:92`).
- Mobile: `venflo-mobile/src/screens/share/ShareProjectScreen.tsx` (owner-side only;
  viewer is web-only by design).
- Audit: `backend/app/system_log.py` `write_log()`; generate logs, revoke does not.

Known gaps verified in-source:

1. Revoke writes no `SystemLog` entry (`share/router.py:144-162`); re-generate silently
   revokes the previous link (`share/router.py:104-105`).
2. There is no way to change a passcode while keeping the token — "change the passcode" in
   the UI re-mints the link, so every printed QR dies (`ShareBrief.jsx:440-461`).
3. Deleting a project leaves its share link serving the brief (`projects/router.py:174-186`;
   `_active_link` at `share/router.py:378-393` does not check `Proj_DeletedAt`).
   Documented as a known gap in `DEVELOPMENT-ROADMAP.md:40-45`.
4. The public `/share/{token}/brief` endpoint has no failed-attempt throttling. A 4-digit
   passcode is guessable online.
5. Web never displays the passcode after it is typed (mobile shows it once via
   `justCreatedPasscode`), so it cannot be copied or read back to a venue operator.
6. `_evacuation_summary` (`share/router.py:315-364`) falls back to the latest report when
   the pinned `Far_ID` is missing, so "frozen at publish" is not truly frozen.

## Decisions

| # | Decision | Choice |
|---|---|---|
| 1 | Passcode update | New `PATCH /share/projects/{proj_id}/links/{link_id}` changes/removes the passcode on the same token. URL and QR never change |
| 2 | Update on revoked link | 404 — a revoked link cannot be revived |
| 3 | Audit granularity | One `Sharing` entry per credential event (generate, passcode update, explicit revoke, auto-revoke on regenerate, project-delete revoke). The passcode value is never logged |
| 4 | Revoke severity | `warning` for revoke/project-delete events; `info` for generate and passcode update |
| 5 | Throttle mechanism | In-memory sliding window keyed `token:client_ip`, 5 failures / 15 min, `429` + `Retry-After`. Single-process assumption true on Render today; resets on deploy — accepted for v1 |
| 6 | Throttle scope | Only passcode-protected links on `POST /share/{token}/brief`. Unknown-token 404s are not throttled |
| 7 | Show-once passcode | Web mirrors mobile: after publish or passcode change, show the typed value with Copy until the component unmounts. Irrecoverable afterward by design |
| 8 | Evacuation freeze | `_evacuation_summary` uses only the pinned `Far_ID`. No simulation at publish → permanently "not simulated". Re-publish to refresh. Compliance/occupancy stay live |
| 9 | Poster on passcode change | Value change leaves poster valid; presence change (added/removed) makes the printed passcode notice stale — UI warns to reprint |
| 10 | No new migration | All changes fit existing columns and tables |
| 11 | Mobile scope | Passcode update only; mobile has no responder viewer (unchanged) |

## Architecture

### Backend — `backend/app/share/router.py`

**PATCH endpoint** (after `revoke_share_link`):

```python
class SharePasscodeUpdate(BaseModel):
    passcode: str | None = Field(default=None, min_length=4, max_length=10)

@router.patch("/projects/{proj_id}/links/{link_id}", response_model=ShareOut)
async def update_share_passcode(proj_id, link_id, body, current_user, db):
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    # active links only; inactive -> 404 ("Share link not found")
    ...
    before = link.Shrlk_PasscodeHash is not None
    link.Shrlk_PasscodeHash = hash_passcode(body.passcode) if body.passcode else None
    write_log(db, module="Sharing", event="Share link passcode updated",
              detail=passcode_change_detail(before, bool(body.passcode)),
              source=current_user.User_ID, subject=current_user.User_ID)
    await db.commit(); await db.refresh(link)
    return _link_to_response(link)
```

Body semantics: `{ "passcode": "1234" }` sets/replaces; `{ "passcode": null }` removes.
Empty string is rejected by the existing 4–10 constraint (422).

Pure helper (unit-testable, lives in the router module next to `_format_duration`):

```python
def passcode_change_detail(had_passcode: bool, has_passcode: bool) -> str:
    if has_passcode and had_passcode:
        return "Passcode changed"
    if has_passcode:
        return "Passcode added"
    if had_passcode:
        return "Passcode removed — link is now open to anyone with the URL"
    return "Passcode removed (was already open)"
```

**Revoke audit** — `revoke_share_link` captures the project returned by
`get_owned_project` and adds:

```python
write_log(db, severity="warning", module="Sharing",
          event="Share link revoked",
          source=current_user.User_ID, subject=current_user.User_ID,
          detail=f"'{project.Proj_Name}' — every printed code stopped working")
```

**Auto-revoke audit on regenerate** — in `create_share_link`, count deactivated rows; when
`count > 0` add a `"Share link revoked"` entry with detail
`f"Superseded by a new link for '{project.Proj_Name}'"` (severity `warning`). The existing
`"Share link generated"` entry stays unchanged.

**Project-deleted guard** — `_active_link` joins `Project` and requires
`Project.Proj_DeletedAt.is_(None)`:

```python
select(SharedLink)
.join(Project, Project.Proj_ID == SharedLink.Proj_ID)
.where(SharedLink.Shrlk_Token == token,
       SharedLink.Shrlk_IsActive == True,
       Project.Proj_DeletedAt.is_(None))
```

Unknown, revoked, and deleted-project tokens all resolve to the same 404.

**Freeze** — `_evacuation_summary` no longer calls `_latest_far_id`; when `link.Far_ID` is
`None`, or the pinned row no longer exists, it returns:

```python
{"has_simulation": False,
 "note": "No evacuation simulation was run when this brief was published."}
```

(`_latest_far_id` remains, used only by `create_share_link` for pinning.)

### Backend — `backend/app/share/throttle.py` (new)

One responsibility: failed-passcode accounting. No FastAPI or DB imports, so it is
unit-testable with a fake clock.

```python
class PasscodeThrottle:
    def __init__(self, *, max_failures=5, window_seconds=900,
                 max_keys=10_000, clock=time.monotonic): ...
    def retry_after(self, key: str) -> int | None   # seconds to wait, or None
    def record_failure(self, key: str) -> None
    def reset(self, key: str) -> None
```

- Sliding window: a `dict[str, deque[float]]`; every read prunes timestamps older than
  `window_seconds`.
- `retry_after` returns `ceil(oldest + window - now)` when the window holds
  `>= max_failures` failures, else `None`.
- `max_keys` bounds memory under token sweeps: once exceeded, pop oldest-inserted keys.
- Module singleton `throttle = PasscodeThrottle()`.

Integration in `get_response_brief` (`request` parameter already exists):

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

Comment the caveat: `request.client.host` is the proxy address behind some deployments;
acceptable for v1 because the key is namespaced per token and only slows guessing.

### Backend — `backend/app/projects/router.py`

`delete_project` deactivates active links in the same transaction and audits it:

```python
result = await db.execute(
    update(SharedLink)
    .where(SharedLink.Proj_ID == proj_id, SharedLink.Shrlk_IsActive == True)
    .values(Shrlk_IsActive=False)
)
if result.rowcount:
    write_log(db, severity="warning", module="Sharing",
              event="Share links revoked",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"'{project.Proj_Name}' deleted — {result.rowcount} active link(s) deactivated")
```

The existing `"Project deleted"` entry stays. `update()` is already imported from
sqlalchemy for other routers; add it here.

### Web — `venflo-web`

- `src/api/endpoints.js`: add
  `updatePasscode: (projId, linkId, passcode) => apiFetch(`/share/projects/${projId}/links/${linkId}`, { method: 'PATCH', body: { passcode: passcode || null } })`.
- `src/features/share/ShareBrief.jsx`:
  - New state `revealedPasscode` (string | null). Set on publish or regenerate when a
    passcode was typed, and on passcode change; cleared on revoke.
  - Show-once card inside the "Public link" section: mono value + Copy button + copy
    "Shown once — it cannot be read back after you leave this page."
  - "Manage the code" gains a "Change passcode" action with the `PasscodeChoice` control
    (set / replace / remove). Calls `updatePasscode`; on success updates the local link
    object, keeps the same URL/QR, toasts "Passcode changed. The QR code is unchanged —
    the old passcode no longer works." When presence changes, adds "Reprint the poster so
    the passcode notice matches."
  - "Live right now" paragraph: compliance figures are live; evacuation figures are
    frozen when the brief is published; generating a new code refreshes them.
- `src/features/share/ResponderBrief.jsx`: no structural change; the 429 detail surfaces
  through the existing gate error line.

### Mobile — `venflo-mobile`

- `src/api/endpoints.ts`: add `updatePasscode(projId, linkId, passcode?)` PATCH, returning
  `ShareLinkOut`.
- `src/screens/share/ShareProjectScreen.tsx`: when an active link exists, add a "Change
  passcode" card (FormField + "Update passcode" / "Remove passcode" actions). On success
  replace the link in state, reuse `setJustCreatedPasscode`, and show a Banner noting the
  QR code is unchanged. Copy tweak: "evacuation time frozen when the link was created".

### Tests

Backend (pure-unit, matching `backend/tests/` style — no DB harness exists):

- `backend/tests/test_share_throttle.py` — threshold, countdown, window expiry, reset,
  key isolation, stale-key pruning, `max_keys` eviction (fake clock).
- `backend/tests/test_share_router_helpers.py` — `passcode_change_detail` for all four
  transitions.

Web (vitest + RTL, patterns from `src/features/*/\*.test.jsx`):

- `src/features/share/ResponderBrief.test.jsx` — passcode gate renders when meta says so;
  wrong passcode shows the error; success renders the brief (mock `react-konva`); invalid
  token shows the not-live gate.
- `src/features/share/ShareBrief.test.jsx` — publish with passcode shows the show-once
  card; "Change passcode" PATCHes and keeps the token (`shareUrl` unchanged); revoke
  confirm calls the API.

### Out of scope

- Frozen *compliance/occupancy* snapshots (they stay live reads).
- QR/poster regeneration on passcode-value change (poster remains valid by design).
- Persistent (DB-backed) throttle counters and cross-instance coordination.
- Mobile responder viewer.
- Any change to token format, PBKDF2 parameters, `/meta`, or the passcode hash format.

## Verification

- Backend: `.venv/Scripts/python.exe -m pytest tests/ -v` (from `backend/`).
- Web: `npm run lint` and `npm test` (from `venflo-web/`).
- Mobile: `npx tsc --noEmit` (from `venflo-mobile/`).
- Manual smoke: publish → change passcode → old fails/new works and URL is unchanged;
  revoke a link and confirm the `Sharing` entry; delete a project and confirm its QR 404s;
  5 wrong passcodes return 429 with `Retry-After`.
