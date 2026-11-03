# VenFlo Backend — FastAPI + PostgreSQL/PostGIS

Unified backend for the VenFlo platform: auth, projects, layout canvas,
compliance engine (RA 9514), crowd simulation (JuPedSim SFM), flow analytics,
knowledge base, notifications, and admin.

## Prerequisites

- **Python 3.10–3.14** (tested on 3.14)
- **PostgreSQL 15+ with PostGIS** — install the PostGIS extension too
  ([https://postgis.net/install/](https://postgis.net/install/); on Windows the
  EDB installer or StackBuilder includes it)
- Firebase is optional in development — the dev-login endpoints accept a raw
  Firebase UID as the Bearer token when Firebase is not configured.

## Setup (one-time)

```bash
cd backend

# 1. virtual environment + dependencies
python -m venv .venv
.venv\Scripts\activate          # Windows (source .venv/bin/activate on macOS/Linux)
pip install -r requirements.txt

# 2. environment
copy .env.example .env          # adjust DATABASE_URL password if your postgres differs

# 3. database — creates the venflo role/database and applies all migrations
.venv\Scripts\python init_db.py
#    on a machine where the postgres maintenance user has another password:
#    .venv\Scripts\python init_db.py --admin-url postgresql://postgres:YOURPW@localhost:5432/postgres

# 4. run
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

The frontend's Vite dev server proxies `/api/*` → `http://localhost:8000/*`.

## Seeded dev accounts (migration 002)

| Login | Role | Tier |
|---|---|---|
| `planner@venflo.com` | Event Planner | premium |
| `free@venflo.com` | Event Planner | free |
| `admin@venflo.com` | System Admin | — |

In dev mode, get a planner token with
`POST /auth/dev-login` body `{"email": "planner@venflo.com"}` and pass the
returned token as `Authorization: Bearer <token>`.

The admin account is stricter. Send
`{"email": "admin@venflo.com", "password": "<ADMIN_PASSWORD>"}`; the response
contains a short-lived `challenge_token` instead of a session. Compute the
current time code in Asia/Manila as hour + minutes + day (3:56 on 3 November is
`3563`), then `POST /auth/2fa/verify` with `{"challenge_token": ..., "code": ...}`.
That returns the signed session token. The password defaults to
`VenFloAdmin!2026` for local work; override it with `ADMIN_PASSWORD`.

## Migrations

`migrations/001_initial_schema.sql` … `005_flow_analytics_metrics.sql` are
applied in filename order by `init_db.py` and tracked in `schema_migrations`.
To add a migration, drop a new numbered `.sql` file into `migrations/` — the
next `init_db.py` run applies it. **Never edit an already-applied migration;**
add a new one instead.

## Key modules

| Path | Purpose |
|---|---|
| `app/simulation/engine_jupedsim.py` | JuPedSim 1.4.2 SFM adapter (primary engine, auto-detected) |
| `app/simulation/engine.py` | Builtin SFM-lite engine (fallback) |
| `app/simulation/router.py` | Simulation + flow analytics endpoints (premium-gated) |
| `app/compliance/router.py` | Deterministic RA 9514 rule engine |
| `validation/` | RiMEA + Wuppertal validation scripts (defense evidence) |

See `../SIMULATION-ENGINE.md` and `../COMPLIANCE-ENGINE.md` for the engine
documentation, and `../DEVELOPMENT-ROADMAP.md` for the project phases.
