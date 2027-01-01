# AGENT.md — VenFlo Repository Guide

## Repo Structure

```
D:\Development\VenFlo\
├── CLAUDE.md                              # Project ground truth (read first)
├── AGENT.md                               # This file — repo navigation for agents
├── venflo_knowledge_base/                 # AUTHORITATIVE SPEC (35 topic-scoped .md files)
│   ├── 00-overview.md                     # Start here: project identity + full file index
│   ├── 01-02-…                            # Front matter (acknowledgement, dedication)
│   ├── 03-08-…                            # Chapter I: Introduction (rationale → glossary)
│   ├── 09-12-…                            # Chapter II: Literature + comparative matrix
│   ├── 13-27-…                            # Chapter III: Methodology, design, specs
│   ├── 28-references.md                   # Bibliography
│   ├── 29-33-…                            # Appendices (surveys, compliance records)
│   └── 34-team-composition.md             # Team bios
├── VENFLO-FINAL.md                        # Monolithic full manuscript (~454 KB)
├── VENFLO-FINAL-REVISIONS-DOCS-VER.md     # Revised manuscript (~242 KB)
└── venflo_knowledge_base.zip              # Zipped KB backup
```

## Priority Rule

**KB > monolithic .md files.** If the knowledge base and `VENFLO-FINAL.md` / `VENFLO-FINAL-REVISIONS-DOCS-VER.md` disagree on a fact, the KB is correct. The monolithic files are pre-extraction sources; the KB files were extracted and cleaned from them.

## Quick KB Navigation

For a given task, read the relevant KB file(s) before writing code or answering:

| You need to know about… | Read KB file(s) |
|---|---|
| Project identity, full file index | `00-overview.md` |
| Tech stack, software/hardware specs | `26-…technology-stack-specifications.md` |
| Database schema (tables, columns, types) | `24-…data-dictionary.md` (full column-level), `23-…database-design-erd.md` (entity relationships) |
| UI screens (web) | `20-…user-interface-design-web.md` |
| UI screens (mobile) | `21-…user-interface-design-mobile.md` |
| Program workflow (planner + admin flows) | `15-…program-workflow.md` |
| Modules, features, Planner/Admin access | `27-…program-specification-list-of-modules.md` |
| Sprint plan, methodology | `13-…software-engineering-methodology.md` |
| Project schedule (tasks + owners + dates) | `17-…gantt-chart-pert-chart.md` |
| Scope and limitations | `05-…scope-and-limitations-of-the-study.md` |
| Glossary of domain terms | `08-…definition-of-terms.md` |
| Competitors, how VenFlo differs | `12-…comparative-matrix.md` |
| Free vs. Premium tier features | `22-…storyboard.md` |
| Team roles, module ownership | `34-team-composition.md`, `27-…list-of-modules.md` |
| Network architecture | `25-…network-design.md` |
| Survey data (planners, officials, attendees) | `30-…`, `31-…`, `32-…` |
| Validation results | `16-…validation-board.md` |

## Key Facts (Don't Re-derive These)

- **Frontend:** React.js + Tailwind CSS + Konva.js + Redux + Socket.io (web); React Native + Expo (mobile, Android only for v1)
- **Backend:** FastAPI (Python) — single unified backend. Express.js for API routing/middleware
- **Database:** PostgreSQL + PostGIS (spatial), Firebase (auth/realtime), Google Cloud Storage (files)
- **AI:** Gemini API (vision + chat), OpenCV (geometry), heuristic constraint solver (placement), Social Force Model agent-based simulation (crowds), Space Syntax Engine (accessibility)
- **Users:** Event Planner (primary) and System Administrator. Fire Safety Officials and Event Attendees were surveyed but are not platform users
- **Scope:** MICE events only. Indoor enclosed venues. Single-room rectangular/near-rectangular for camera capture
- **Tiers:** Free (2 projects, manual setup, no simulation, no export) vs. Premium (unlimited, AI capture, simulation, auto-fix, preliminary RA 9514 report export)
- **Timeline:** 10 sprints, June–November 2026. Currently in development phase (Aug–Nov 2026)

## Task Conventions

### When working on a feature:
1. Check `27-…list-of-modules.md` to confirm the module exists in the spec and who owns it
2. Check `20-…` or `21-…` for the UI design of the relevant screen
3. Check `24-…data-dictionary.md` for the database tables involved
4. Check `15-…program-workflow.md` for the expected user flow
5. Match the terminology in `08-…definition-of-terms.md`

### When writing database code:
- Table/column names follow `{Abbr}_{Name}` convention (`Proj_Name`, `AsstP_X`, `Frcode_Metric`)
- All 15 tables are documented in `24-…data-dictionary.md` with exact types, sizes, and nullability
- Entity relationships are in `23-…database-design-erd.md`
- PostgreSQL + PostGIS for spatial data; Firebase for auth

### When writing frontend code:
- Web: React.js + Tailwind CSS + Konva.js (2D canvas) + Redux (state)
- Mobile: React Native + Expo + Redux
- Mobile is view-only for layouts (no drag-drop editing, no simulation)
- Free tier gates: max 2 projects, no AI capture, standard assets only, no simulation, no RA 9514 report export

### When writing AI/algorithm code:
- Compliance engine is deterministic (rule-based), not ML
- Gemini API is used for: (a) vision — classify/segment wall/door/window regions in venue photos, (b) chat — answer planner questions about detected elements
- Heuristic Constraint Solver is for asset placement optimization
- Social Force Model (agent-based) is for crowd simulation
- Space Syntax Engine is for topological accessibility analysis
- All AI outputs must be reviewable/adjustable by the planner ("Balanced Integration" principle)

### Agent isolation:
- This project IS a git repository (remote: github.com/syetron01/VenFlo).
  Work on the appropriate person branch (bryce/frontend, dariel/backend,
  hansong/qa, marc/data) — see README_FOR_TEAM.md. Do not bypass version control.
- Write to `D:\Development\VenFlo\` for any code output.
- KB files in `venflo_knowledge_base\` are source-of-truth documents; do not modify them unless explicitly instructed.
- `List of Modules.md` is a user-supplied, read-only feature list. AI agents may read it but must not edit, reformat, or correct it; make any proposed revisions in a separate document unless the human owner explicitly authorizes editing it.
