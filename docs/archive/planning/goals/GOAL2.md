# GOAL 2 — Database Design & Integration

**Status:** Done

> Updated 2026-08-16 after a codebase audit; this file previously read
> "Not Started" for work that was already built.
>
> PostgreSQL + PostGIS schema is built: 21 tables across 6 migrations (`backend/migrations/`), applied via `python init_db.py`. All 15 tables from the KB data dictionary exist. Note: the four PostGIS GEOMETRY columns are declared and indexed but no code reads or writes them — all geometry is plain Python float math.
**Dependencies:** Requires GOAL 1 (frontend exists to be wired later)
**Sprint alignment:** Sprint 5–6 (Admin foundations, DB work)

## Objective

Design and build VenFlo's relational database: the full 15-table schema from the KB, with migrations and realistic seed data. The database must exactly match the KB data dictionary and ERD — it becomes the single source of truth that GOAL 3's API reads/writes.

## KB References

- `venflo_knowledge_base/24-chapter3-data-dictionary.md` — column-level spec for all 15 tables (naming pattern `{TableAbbr}_{ColumnName}`)
- `venflo_knowledge_base/23-chapter3-database-design-erd.md` — entity relationships (Mermaid ERD)
- `venflo_knowledge_base/26-chapter3-technology-stack-specifications.md` — PostgreSQL + PostGIS (spatial geometry support)
- `venflo_knowledge_base/27-chapter3-program-specification-list-of-modules.md` — which entities the modules need

## Locked Tech Decisions

- PostgreSQL + PostGIS (spatial geometries, polygons, coordinates)
- SQL migrations (e.g., Alembic or plain SQL migration files) so the schema is reproducible
- Naming convention strictly follows `{TableAbbr}_{ColumnName}` per the data dictionary
- Firebase stays for auth/realtime/notifications in GOAL 3 — NOT re-created as tables here (User table is the app-level profile, tied to Firebase UID later)

## The 15 Tables

User, Project, VenueCapture, CapturedPhoto, Asset, AssetPlacement, VenueType, FireCodeRule, ComplianceViolation, SimulationRun, FlowAnalyticsReport, SharedLink, Notification, SystemLog, Report

(Exact columns, types, PK/FK relationships from `24-…data-dictionary.md` — the KB overrides any summary here.)

## Scope

### In scope

- Create the database cluster/instance and enable PostGIS extension
- Write migration files creating all 15 tables with exact columns, constraints, PK/FK, indexes (including spatial indexes on geometry columns)
- Seed data: 2–3 venue types, a representative asset library, versioned fire-code rules, 1–2 sample users/projects/placements/violations so the app is demoable
- Referential integrity: placements reference projects+assets; violations reference rules+projects; reports/simulations reference projects; FKs cascade/restrict per ERD
- Verify schema against the KB ERD (Mermaid) — every relationship in the ERD must exist in SQL

### Out of scope

- API layer (GOAL 3), auth flow, realtime sync, file storage (GCS is GOAL 3/4)
- Non-PostgreSQL stores (Firebase auth data, GCS blobs) — those stay external per tech stack
- Data migration tooling beyond what's needed (no multi-tenant concerns yet)

## Acceptance Criteria

1. `psql`/DB client can connect to the database.
2. Running migrations from scratch produces exactly 15 tables.
3. Every table's columns and types match the data dictionary 1:1 (`{TableAbbr}_{ColumnName}` naming).
4. Every relationship in the ERD (PK–FK) in `23-…erd.md` exists, with no orphan references.
5. PostGIS extension is enabled and at least one geometry column (venue polygons, placement coordinates) exists with a spatial index.
6. Seed data loads without FK violations; app-usable sample rows exist for: 2 venue types, asset library, 2 fire code rules, 1 project with placements, 1 violation, 1 simulation run with a flow analytics report.
7. A schema export (dump or diagram) can be generated so the team can review it against the KB without running queries.

## Task Checklist (execute top-to-bottom)

1. Read `24-…data-dictionary.md` fully; build the complete table/column/constraint inventory.
2. Read `23-…erd.md`; extract every entity + relationship and reconcile with the data dictionary (KB wins on conflict).
3. Provision PostgreSQL, create the `venflo` database, enable PostGIS.
4. Write migration 001 creating all 15 tables with exact columns, types, PK/FK, constraints.
5. Add indexes: FK lookups + spatial indexes on geometry columns (venue polygons, placement positions).
6. Write seed migration with demo-safe data (users, venue types, assets, fire code rules, sample project, placements, violation, simulation + analytics report, notifications, log entries).
7. Run migrations from scratch; verify table count = 15 and no constraint errors.
8. Cross-check every FK in SQL against the ERD; fix drift.
9. Generate schema dump/diagram for team review.
10. Self-verify against acceptance criteria 1–7; fix gaps before marking Done.