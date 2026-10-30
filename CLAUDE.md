# VenFlo — Project Ground Truth

## What VenFlo Is

VenFlo is a **web-based, AI-powered spatial optimization and regulatory-compliance platform** for event floor planning. It helps event planners design venue layouts that are logistically efficient and compliant with Philippine fire safety law (Republic Act No. 9514, the Fire Code of the Philippines).

**Type:** Capstone Proposal — University of Cebu, College of Computer Studies, BS Information Technology  
**Team:** Dariel V. Flores, Marc Louise L. Goco, Han Song Carl C. Malalay, Bryce P. Mendez ("SlugCats")  
**Adviser:** Engr. Joel A. Lasola  
**Date:** July 2026

### Core Capabilities

1. **AI-assisted venue capture** — 4-corner photo capture → scaled 2D floor plan via Gemini + OpenCV pipeline
2. **Heuristic-driven asset placement** — constraint solver positions tables, booths, stages within venue geometry
3. **Automated fire-code compliance checking** — rule engine validates layouts against RA 9514 (aisle widths, exit clearances, occupant load)
4. **Crowd-flow simulation & analytics** — Agent-Based Model (Social Force Model) forecasts congestion, calculates RSET/ASET, visualized as 2D heatmaps
5. **Companion mobile app** — on-site venue capture, field verification, offline blueprint sync (view-only + flagging; no editing)

### Target Users

| Actor | Role |
|---|---|
| Event Planner (primary) | Creates/manages floor plans, runs compliance checks, exports preliminary RA 9514 reports |
| System Administrator | Manages fire-code rules, user accounts, assets, venue templates, system health |

### Scope

- **In scope:** MICE events (conferences, trade exhibitions) in enclosed indoor venues
- **Out of scope:** Weddings, banquets, concerts, outdoor venues, complex multi-room/irregular venues
- **Venue capture limit:** Simple single-room rectangular/near-rectangular layouts (smaller function rooms)
- **Mobile limit:** View-only + light annotation; full layout editing is web-only
- **Engine:** Rule-based deterministic engine (v1), not ML-based; explainable compliance

### Tiers

| | Free | Premium |
|---|---|---|
| Projects | Max 2 active | Unlimited |
| AI Venue Capture | ✗ | ✓ |
| Pro Asset Library | ✗ | ✓ |
| Simulation / Heatmaps | ✗ | ✓ |
| AI Auto-Fix | ✗ | ✓ |
| Export Preliminary RA 9514 Report (PDF) | ✗ | ✓ |
| Offline Sync | ✗ | ✓ |

---

## Ground Truth: Knowledge Base

The **`venflo_knowledge_base/`** directory is the authoritative specification. It contains 35 topic-scoped Markdown files extracted from the full manuscript. **When KB content and the monolithic `.md` files conflict, the KB wins.**

### KB File Index

#### Front Matter
| File | Contents |
|---|---|
| `00-overview.md` | Entry point: project identity, KB index, file manifest |
| `01-acknowledgement.md` | Acknowledgement |
| `02-dedication.md` | Dedication |

#### Chapter I — Introduction
| File | Contents |
|---|---|
| `03-…rationale-of-the-study.md` | Why VenFlo exists; RA 9514 public-safety context |
| `04-…objectives-of-the-study.md` | General and specific objectives |
| `05-…scope-and-limitations-of-the-study.md` | Scope boundaries, platform limitations |
| `06-…significance-of-the-study.md` | Stakeholder benefits |
| `07-…flow-of-the-study.md` | Input-Process-Output research framework |
| `08-…definition-of-terms.md` | Glossary (ABM, ASET/RSET, heuristic constraint engine, etc.) |

#### Chapter II — Review of Related Literature and Studies
| File | Contents |
|---|---|
| `09-…theoretical-background.md` | ABM, Space Syntax Theory, heuristic optimization |
| `10-…review-of-related-literature.md` | Crowd safety, fire code, AI layout tools |
| `11-…review-of-related-studies.md` | Prior systems informing VenFlo |
| `12-…comparative-matrix.md` | VenFlo vs. Cvent, Pathfinder, Planner 5D, OrthoGraph |

#### Chapter III — Research Methodology
| File | Contents |
|---|---|
| `13-…software-engineering-methodology.md` | Agile SDLC + full 10-sprint plan (June–Nov 2026) |
| `14-…business-model-canvas.md` | Business Model Canvas |
| `15-…program-workflow.md` | Event Planner & Admin navigation flows (Mermaid diagrams) |
| `16-…validation-board.md` | Lean validation experiment & survey results (62% agreement) |
| `17-…gantt-chart-pert-chart.md` | Full task schedule with owners and dates |
| `18-…functional-decomposition-diagram.md` | 6-module system breakdown |
| `19-…use-case-diagram-dfd.md` | Actors & use cases (Event Planner, Admin) |
| `20-…user-interface-design-web.md` | Web app: 30+ screens described |
| `21-…user-interface-design-mobile.md` | Mobile app: 17 screens described |
| `22-…storyboard.md` | Free vs. Premium user journeys (web + mobile + admin) |
| `23-…database-design-erd.md` | Entity-relationship model (Mermaid ERD) |
| `24-…data-dictionary.md` | Full column-level schema for all 15 tables |
| `25-…network-design.md` | Cloud-centric network model & topology |
| `26-…technology-stack-specifications.md` | Full tech stack + software/hardware requirements |
| `27-…program-specification-list-of-modules.md` | 10 modules, ownership, Planner/Admin access matrix |

#### Back Matter
| File | Contents |
|---|---|
| `28-references.md` | Full bibliography |
| `29-appendix-a-e…` | Transmittal letters (scanned originals, summarized) |
| `30-appendix-f-i…` | Event Planner survey questionnaire + results (n=51) |
| `31-appendix-g-k…` | Fire Safety Official survey (n=6) |
| `32-appendix-h-j…` | Event Attendee survey (n=46) |
| `33-appendix-l-o…` | Compliance records (summarized from scans) |
| `34-team-composition.md` | Researcher biographical profiles |

---

## Tech Stack

### Web Application
- **Frontend:** React.js, Tailwind CSS, Konva.js (2D canvas), Redux.js (state), Socket.io (real-time sync)
- **Backend:** FastAPI (Python) — unified backend for all server-side logic
- **API Routing:** Express.js (middleware layer)

### Mobile Application
- **Framework:** React Native + Expo
- **State:** Redux.js
- **Platform:** Android (iOS in future development)

### Server / Database
- **Primary DB:** PostgreSQL + PostGIS (spatial geometry support)
- **Auth/Realtime:** Google Firebase, Firebase Functions
- **Storage:** Google Cloud Storage (venue templates, captured photos, exported blueprints)

### AI / Algorithms
- **Computer Vision:** Gemini API (classification/segmentation), OpenCV (geometry extraction)
- **Chat:** Gemini API (strict system prompt, references segmentation data)
- **Optimization:** Heuristic Constraint Solver (asset placement)
- **Simulation:** Agent-Based Model using Social Force Model (crowd dynamics)
- **Spatial Analysis:** Space Syntax Engine (topological accessibility)
- **Future:** COLMAP (3D reconstruction), ARKit/ARCore, YOLOv8

### Software Requirements
| Component | Spec |
|---|---|
| OS | Windows, Android 5+ |
| IDE | Visual Studio Code |
| Languages | Python, JavaScript |
| Browsers | Edge, Opera, Chrome |
| Mobile | Android |
| DB | Firebase, PostgreSQL |

### Hardware Requirements
| Component | Spec |
|---|---|
| **PC CPU** | 64-bit, 2.8 GHz+, Intel i7 12th Gen+ or AMD Ryzen 7 5000+ |
| **PC RAM** | 16 GB+ |
| **PC Storage** | 10 GB+ |
| **PC GPU** | Dedicated (NVIDIA GTX 1650 / AMD RX 5500+) |
| **Mobile CPU** | Octa-core, 2.0 GHz+ |
| **Mobile RAM** | 4–6 GB+ |
| **Mobile Storage** | 6 GB+ |
| **Mobile Camera** | 12 MP+ |

---

## Database — Entity Summary

15 tables (see `24-…data-dictionary.md` for full column specs):

| Table | Purpose | Key Relationships |
|---|---|---|
| **User** | Planner & Admin accounts | Parent of Project, Asset, VenueType, FireCodeRule, Notification, SystemLog |
| **Project** | Core floor plan record | Links to VenueCapture, AssetPlacement, SimulationRun, Report, ComplianceViolation, SharedLink |
| **VenueCapture** | 4-corner photo capture session outcome | Belongs to Project; has 4 CapturedPhotos |
| **CapturedPhoto** | Individual corner photo + confidence | Belongs to VenueCapture |
| **Asset** | Furniture/booth/stage definitions (admin-managed) | Referenced by AssetPlacement |
| **AssetPlacement** | Placed asset instance (x, y, rotation) | Belongs to Project, references Asset |
| **VenueType** | Reusable venue templates (admin-managed) | Referenced by Project |
| **FireCodeRule** | RA 9514 compliance thresholds (versioned) | Referenced by ComplianceViolation |
| **ComplianceViolation** | Individual rule breach (x, y, resolved flag) | Belongs to Project, references FireCodeRule |
| **SimulationRun** | Crowd simulation config + metadata | Belongs to Project; produces FlowAnalyticsReport |
| **FlowAnalyticsReport** | Post-run heatmap + stats (frozen snapshot) | Belongs to SimulationRun; can be shared via SharedLink |
| **SharedLink** | Tokenized view-only project sharing (QR/link + passcode) | Belongs to Project, optionally references FlowAnalyticsReport |
| **Notification** | System alerts (spatial violations, compliance, guidance) | Belongs to User |
| **SystemLog** | Platform-wide audit trail | References User (source) |
| **Report** | Exported outputs (PDF/CSV): compliance audit, flow analytics, project stats | Belongs to Project |

---

## Module Architecture (10 Modules)

| # | Module | Owner | Planner Access | Admin Access |
|---|---|---|---|---|
| 1 | Account & System Settings Management | Mendez | Register, Login, Profile, Password, Preferences | Login, 2FA, Profile, Manage Users, Admin Settings |
| 2 | Project & Layout Lifecycle Management | Malalay | Dashboard, Create Project, Project List, Notifications, Stats | View System Logs |
| 3 | Generative Layout Design Canvas | Flores | Venue/Asset selection, Drag-drop, Auto-Arrange, Asset Properties, Mobile viewer, Flag Issue | Manage Assets, Manage Venue Types |
| 4 | Constraint Analytics & Safety Verification | Flores | Real-time Auditing, Violation Markers, NLP Query, Path Clearances, Egress Trace, Export Preliminary RA 9514 Report | Edit Fire Code Rules, Commit/Propagate, Rollback |
| 5 | Flow Analytics & Evacuation Simulation | Flores | Live Simulation, Heatmap, Stats, Export Report | — |
| 6 | Regulatory Reference Knowledge Base | Goco | Search/Filter Fire Codes, Pin/Bookmark, View Guidelines | — |

---

## Development Schedule

Agile, 10 two-week sprints, **June – November 2026:**

| Sprint | Dates | Focus |
|---|---|---|
| 1 | Jun 8–21 | Chapter I (Introduction) |
| 2 | Jun 22 – Jul 5 | Chapter II + Methodology framework |
| 3 | Jul 6–15 | Chapter III: Analysis-Design + Build specs |
| 4 | Aug 3–16 | Auth & Access Control (web + mobile) + Admin foundations |
| 5 | Aug 17–30 | Dashboard, Notifications, Project Mgmt + Admin Account Mgmt |
| 6 | Aug 31 – Sep 13 | Layout Design Canvas + Admin Asset/Venue Mgmt |
| 7 | Sep 14–27 | Compliance Validation + Admin Fire Code Rule Mgmt |
| 8 | Sep 28 – Oct 11 | Flow Analytics & Evacuation Simulation |
| 9 | Oct 12–25 | Regulatory KB + Final Integration |
| 10 | Oct 26 – Nov 8 | Final System Integration, UAT, Deployment |

See `17-…gantt-chart-pert-chart.md` for task-level schedule with per-person assignments.

---

## Programming Conventions

### Project Rules
- **KB is authoritative.** When the KB and `VENFLO-FINAL.md` or `VENFLO-FINAL-REVISIONS-DOCS-VER.md` disagree, the KB version is correct.
- **RA 9514 is the sole legal basis.** Republic Act No. 9514 (Fire Code of the Philippines of 2008) and its 2019 Revised Implementing Rules and Regulations (RIRR) form the sole statutory basis for VenFlo compliance verdicts. NFPA standards are not independent legal authorities; simulation methods (Social Force Model, RiMEA) and research references remain strictly separate from legal compliance rules.
- **v1 is rule-based, not ML.** The compliance engine is a deterministic rule engine. Any reference to "AI" in the compliance path means the rule engine + Gemini for chat/NLP, not a trained model scoring layouts.
- **Mobile is view-only for layouts.** Mobile can view floor plans, compliance reports, and heatmaps; flag issues; and sync offline. Layout editing, asset placement, and simulation are web-only.
- **"Balanced Integration" design philosophy.** The validation board (62% agreement) showed planners prefer AI suggestions they can refine — not black-box automation. All AI-generated outputs must be reviewable and adjustable.
- **Free tier constraints are real.** Free users: max 2 projects, manual setup only, standard asset library, no simulation, no AI auto-fix, no RA 9514 report export.

### Naming Preferences
- Match the terminology defined in `08-…definition-of-terms.md` (e.g., "heuristic constraint engine" not "optimizer", "flow analytics" not "traffic analysis")
- Database columns follow the pattern: `{TableAbbr}_{ColumnName}` (e.g., `Proj_Name`, `AsstP_X`, `Frcode_Metric`)

### This is a Capstone Project
- The primary deliverables are the manuscript (already written) and the working prototype (currently being built per the sprint plan).
- The defense-ready deliverable targets November 2026.
- All work should be traceable back to the KB specification.
