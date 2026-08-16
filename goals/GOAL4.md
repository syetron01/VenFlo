# GOAL 4 — System Integration & Intelligent Features

**Status:** In Progress

> Updated 2026-08-16 after a codebase audit; this file previously read
> "Not Started" for work that was already built.
>
> Built: the RA 9514 compliance rule engine (10 checks, real geometry) and the crowd simulation (JuPedSim 1.4.2 primary + a from-scratch Social Force Model fallback), with RiMEA/Wuppertal validation under `backend/validation/`.
> 
> Not built: AI venue capture (Gemini + OpenCV), BFP audit PDF export, Space Syntax engine, and the NLP query box (a keyword matcher today, not Gemini).
**Dependencies:** Requires GOAL 3 (API exists), GOAL 2 (DB), GOAL 1 (frontend)
**Sprint alignment:** Sprints 7–10 (Compliance validation, Flow Analytics, KB, final integration)

## Objective

Add VenFlo's intelligent layer and integrate everything into one working system: the compliance rule engine (RA 9514), the heuristic constraint engine (Auto-Arrange), the crowd-flow simulation (Social Force Model) with heatmaps, the Gemini-powered capture/chat pipeline, OpenCV geometry extraction, and BFP PDF export. This is the final GOAL — the defense-ready prototype.

## KB References

- `venflo_knowledge_base/26-chapter3-technology-stack-specifications.md` — algorithm stack: heuristic constraint solver, ABM/SFM, space syntax, OpenCV, Gemini; GCS for blobs
- `venflo_knowledge_base/27-chapter3-program-specification-list-of-modules.md` — features to implement (Auto-Arrange, violations, simulations, heatmaps, exports)
- `venflo_knowledge_base/09-chapter2-theoretical-background.md` — ABM, Space Syntax, heuristic optimization theory
- `venflo_knowledge_base/10-chapter2-review-of-related-literature.md` — crowd safety, RSET/ASET models
- `venflo_knowledge_base/08-chapter1-definition-of-terms.md` — ASET/RSET, heuristics, engine vs. optimizer naming
- `venflo_knowledge_base/33-appendix-l-o-research-compliance-records.md` — academic compliance records (consultation logs, censor's certificate, Grammarly check); NOT fire-code incident data
- `venflo_knowledge_base/32-appendix-h-j-survey-event-attendees.md` — behavior data for SFM calibration
- `venflo_knowledge_base/31-appendix-g-k-survey-fire-safety-officials.md` — rule insights
- `venflo_knowledge_base/28-references.md` — RA 9514 / NFPA 101 sources (for rule provenance)

## Locked Tech Decisions

- Compliance is a **deterministic, rule-based engine** (v1) — rules stored in FireCodeRule table, evaluated against layout geometry. NOT a trained ML model. "AI" in compliance = rule engine + Gemini chat/NLP.
- Social Force Model implemented in Python (vector-based particle sim), calibrated with Event Attendees Survey data
- Auto-Arrange = heuristic constraint solver (greedy/exhaustive search over venue geometry), not ML
- Gemini API for: four-corner photo segmentation/classification + chat/NLP answers (strict system prompt, refers to segmentation data)
- OpenCV for: geometric boundary extraction, perspective correction, scale anchoring via planner-confirmed reference length
- Assets (photos, blueprints) stored in Google Cloud Storage
- All AI outputs must be **reviewable/adjustable** by the planner — review steps before acceptance, per validation board

## Scope

### In scope

- **Compliance Rule Engine:** evaluate layout vs. active FireCodeRule set; produce ComplianceViolation records with x/y markers + human-readable explanations; path clearance checks; egress distance tracing; NLP query box backed by Gemini (canned + segmentation-aware answers)
- **Heuristic Auto-Arrange:** place assets within venue geometry respecting boundaries/aisles; reversible by planner (suggested placement only)
- **Crowd-flow simulation:** SFM run → congestion stats, bottleneck detection, RSET/ASET comparison, output as 2D heatmap; needs SimulationRun + FlowAnalyticsReport persistence
- **Venue capture pipeline:** 4-corner photo upload → Gemini segmentation (wall/door/window annotations) → OpenCV geometry extraction + scale anchoring → generated layout presented for review before use
- **PDF/CSV exports:** BFP-compliant compliance audit, flow analytics report, project stats
- **Admin rule lifecycle:** edit FireCodeRule, commit/propagate new version, rollback to earlier version (all already API-shaped in GOAL 3; wire the engine to use the active version)
- **Notifications:** push violations/compliance guidance (via Firebase)
- **Offline sync hooks:** define the sync contract for the future mobile app (data snapshot endpoints); mobile itself is out of scope
- Real-time canvas sync via Socket.io running against FastAPI (per tech stack)

### Out of scope

- React Native mobile app build (view-only spec exists; sync contract only here)
- Out-of-scope venue types (multi-room, irregular, outdoor) — rectangular single-room only
- ML-based compliance scoring or autonomous (non-reviewable) AI placement
- iOS, COLMAP, ARKit/ARCore, YOLOv8 (listed as future development in KB)

## Acceptance Criteria

1. A layout with a deliberate violation (e.g., table blocking an aisle) produces a ComplianceViolation marker with an explanation matching the violating rule text.
2. Auto-Arrange produces a valid layout: assets within bounds, no overlaps, aisle widths respected per active rule; planner can accept or adjust.
3. Simulation run on a loaded layout produces: congestion heatmap image, peak-bottleneck stats, RSET vs ASET values; persisted as a FlowAnalyticsReport.
4. Chat/NLP query about detected architectural elements, violations, or room modifications returns a sensible answer referencing the segmentation/layout data (per KB 26: strict system prompt, context-aware, segmentation-grounded).
5. Four-corner photo build produces a reviewable, scaled rectangular layout (requires Gemini + OpenCV keys; if unavailable, a documented mock fallback is acceptable for demo — clearly flagged).
6. BFP Export produces a PDF with violations list, rule references, and layout image; opens cleanly.
7. Admin edit → commit → propagate of a fire code rule changes the active ruleset the engine uses; rollback restores the previous version.
8. End-to-end demo works: create project → build layout → place assets → auto-arrange → run compliance → fix → simulate → export → share via link.
9. Free-tier users still blocked from simulation/export/violations-details at the API level.
10. All AI/engine outputs pass through a reviewable step before being treated as authoritative.

## Task Checklist (execute top-to-bottom)

1. Implement the compliance rule engine (deterministic, RA 9514 thresholds per FireCodeRule/Metric): aisle width, exit clearance, occupant load; violation detection → ComplianceViolation with geometry + explanation.
2. Wire engine to active-version rules; support admin commit/rollback flow from GOAL 3.
3. Implement egress path tracing + clearance checking in the engine; expose per-project validation endpoint.
4. Implement Space Syntax Engine: topological accessibility analysis, integration degree calculation, bottleneck detection per KB 26.
5. Implement Gemini NLP query layer (strict system prompt referencing segmentation data); integrate into API.
6. Implement heuristic constraint solver for Auto-Arrange: read venue polygon + asset library, solve placement, return suggestion; store as placements only after planner accept.
7. Implement the SFM simulation module (vector-based), calibrated with attendee survey params; compute RSET/ASET, bottlenecks, flow stats.
8. Generate heatmap images from simulation output (2D grid render).
9. Persist simulation runs + analytics reports (GOAL 2 schema); add export (PDF) endpoints for compliance audit + flow report + project stats.
10. Implement venue capture pipeline: photo upload → GCS + Gemini segmentation → OpenCV geometry/scale → reviewable layout object. **Scope constraint (KB 05):** simple rectangular/near-rectangular single-room layouts only. Larger/complex venues use admin-managed VenueType templates, not camera capture.
11. Add shared-link access to flow analytics reports (tokenized, passcode).
12. Wire Socket.io realtime canvas sync into FastAPI. (Listed late — if schedule-constrained, downgrade to post-MVP; KB 26 lists it as core stack but collaborative editing is secondary to compliance/simulation for defense readiness.)
13. Define offline-sync contract endpoints (snapshot JSON for future mobile).
14. Full end-to-end integration test of the demo flow (acceptance #8) + role/free-tier guard pass.
15. Self-verify against acceptance criteria 1–10; fix gaps before marking Done.