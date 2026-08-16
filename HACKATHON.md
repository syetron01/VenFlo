# VenFlo — Hackathon Worktree

**Theme:** Resilient Systems — AI-enabled systems for disaster preparedness,
monitoring, and response coordination.

This is a **git worktree**, not a copy. It shares one repository with the
capstone checkout at `D:\Development\VenFlo`, on branch
`hackathon/resilient-systems`, branched from the capstone's `main`.

Work here freely — nothing you do lands on `main` until someone merges it.

## Isolation from the capstone

| | Capstone (`D:\Development\VenFlo`) | Hackathon (here) |
|---|---|---|
| Branch | `main` | `hackathon/resilient-systems` |
| Database | `venflo` | `venflo_hackathon` |
| Backend port | 8000 | **8001** |
| Frontend port | 5173 | **5174** |

Both stacks can run at the same time. The database split matters most: demo
seed data and schema experiments here never touch capstone data.

## Setup (already done, repeat only on a fresh clone)

```
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe init_db.py          # creates venflo_hackathon

cd ..\venflo-web
npm install
```

## Running

```
# backend
cd backend
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --reload-dir app --port 8001

# frontend (separate terminal)
cd venflo-web
npm run dev
```

Use `--reload-dir app` — plain `--reload` also watches `backend/storage/`,
where the simulation writes run payloads, so running a simulation would
trigger a reload mid-request.

Always invoke uvicorn as `.venv\Scripts\python.exe -m uvicorn`. A bare
`uvicorn` resolves through PATH and picks up the global interpreter, which
does not have this project's dependencies.

## Moving work between the two

```
# from the capstone checkout, take a finished hackathon feature:
git merge hackathon/resilient-systems        # or cherry-pick specific commits
```

Keep the port changes in `vite.config.js` out of any merge back to `main`.

## Where the theme fit is weak

The theme has three pillars. VenFlo covers one.

- **Preparedness** — strong. Fire code compliance, egress validation,
  evacuation modelling. This is the existing product.
- **Monitoring** — nearly absent. Everything is design-time; no live data.
- **Response coordination** — absent. Nothing reaches a responder.

### The cheapest way to cover the third pillar is already in the schema

`SharedLink` exists in `backend/app/models.py` and
`migrations/001_initial_schema.sql`: tokenized view-only sharing, QR/link plus
passcode, optionally referencing a `FlowAnalyticsReport`. It holds the only
password-hash column in the database. **It has zero endpoints — dead schema.**

Building it turns the pitch into: a QR code at the venue entrance that a fire
marshal or responding BFP unit scans to get the floor plan, exit locations and
widths, occupant load, modelled evacuation time (RSET), and where the
simulation says the crowd will jam.

That is response coordination built from data the system already computes, and
because it is KB-spec'd it is capstone work too — not throwaway.

A monitoring gesture on top: the spec'd "flag on-site issue" flow (a marshal
walking the venue reporting a blocked exit against the plan) is unbuilt and
would read as field monitoring even as a responsive web view.

## Demo safety

Verified working — build the demo on these:

- Konva blueprint editor: drag, snapping, wall-constrained doors/windows, live
  clearance measurement overlay
- Compliance check: violations pinned at real coordinates with measured value,
  required value and RA 9514 citation
- Crowd simulation: playback, heatmap, per-minute chart
- Flow analytics CSV export

- **Export BFP-Compliant Audit (PDF)** — a real 2-page document structured
  after BFP Form BFP-QSF-FSED-061, with every finding carrying its measured
  value, required value, coordinates and RA 9514 clause.
- **Emergency Response Brief** — QR code → public responder view.

Do **not** demo:

- AI venue capture — an explicit placeholder; no Gemini, no OpenCV
- 2FA — no server-side implementation
- **Any RSET-vs-ASET verdict.** ASET is `60 + 0.6 × floor area`, a placeholder
  with no heat release rate or fire growth curve. Show RSET alone; it comes
  from validated simulation and will survive questions. ASET will not. The
  audit PDF states this exclusion explicitly rather than printing a margin.

## No subscription tiers

Tier gating is disabled throughout. Every account has every feature: the full
asset library, unlimited projects, crowd simulation, and the BFP audit export.

This is deliberate and worth saying out loud if a judge asks about the business
model. Putting evacuation simulation and the compliance audit behind a paywall
means the organisers who can least afford it get the version that cannot check
whether people can get out. The subscription model stays in the Business Model
Canvas as future monetisation; it is not enforced in the product.

`require_premium` in `backend/app/auth/middleware.py` is kept as a
pass-through, so the gate has exactly one place to be re-enabled and the call
sites still document which features were once premium.

## Pitch notes

Lead with the regulatory anchor, not the AI. The differentiator is that RA 9514
is codified as citable, explainable rules — Cvent and Planner 5D do not do
this, and Pathfinder assumes a fire engineer is driving it.

Show the validation early: RiMEA Test 6, RiMEA Test 12, and Wuppertal 2018 at
4% deviation. Results are committed under `backend/validation/output/`. Almost
nothing at a hackathon is validated against a published experiment.

On "AI-enabled": do not apologise for the deterministic core — invert it.
*"We deliberately do not use a black box to decide whether you will survive a
fire. Every finding names the rule, the measured value, the required value and
the legal citation. The AI is in the agent-based crowd model and the
natural-language interface, not in the safety verdict."*
