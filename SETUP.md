# VenFlo teammate setup (Windows / PowerShell)

This guide gets a new development computer ready to edit and run VenFlo. Commands assume **PowerShell** and a fresh clone in your user directory. You may clone elsewhere; keep the backend, web app, and mobile app in separate terminals.

## What is in this repository

| Directory | Stack | Local address |
| --- | --- | --- |
| `backend/` | Python, FastAPI, PostgreSQL/PostGIS | `http://localhost:8000` |
| `venflo-web/` | React, Vite | `http://localhost:5173` |
| `venflo-mobile/` | React Native, Expo SDK 57 | Expo development server; Android emulator or device |

For web work, set up the backend, database, and web app. Set up the mobile app only if you will edit or test it. The backend needs a local PostgreSQL database for useful API requests. `GET /health` alone does **not** test the database connection.

## 1. Install tools

Install these on your computer before cloning:

| Tool | Needed for | Version / notes |
| --- | --- | --- |
| Git | All work | Install Git for Windows and enable its command-line tools. |
| Node.js and npm | Web and mobile | Use Node.js **22.12 or later** (Node 24 also works with the web lockfile). The web dependency tree requires at least Node 20.19, 22.12, or 24. npm comes with Node. |
| Python | Backend | Python **3.10–3.14**. During Windows installation, enable **Add python.exe to PATH**. |
| PostgreSQL with PostGIS | Backend database | PostgreSQL **15+** and the PostGIS package matching your PostgreSQL major version. On Windows, the PostgreSQL installer/StackBuilder can install PostGIS. Remember the password chosen for the `postgres` maintenance user. |
| Code editor | Editing | VS Code or another editor of your choice. |
| Android Studio, Android SDK, and an Android Virtual Device | Android mobile testing | Optional for web/backend work. Install the SDK Platform-Tools so `adb` is available. A physical Android device is another option. |

Open a **new** PowerShell after installation and check:

```powershell
git --version
node --version
npm --version
python --version
psql --version
```

`psql` may require adding PostgreSQL's `bin` directory to PATH; the app can still run without the `psql` command if PostgreSQL is installed and running. Check that the PostgreSQL Windows service is started in **Services**, or with `Get-Service *postgres*`. In pgAdmin or `psql`, confirm PostGIS is available on the server. Installing only PostgreSQL without PostGIS is insufficient: migration `001_initial_schema.sql` runs `CREATE EXTENSION postgis`.

## 2. Clone and select a branch

```powershell
cd $env:USERPROFILE
git clone https://github.com/syetron01/VenFlo.git
cd .\VenFlo
git status --short
git branch -a
```

Ask the team which branch to use for your assigned work, then switch to it. The existing team branch names are listed in [README_FOR_TEAM.md](README_FOR_TEAM.md), but confirm the current assignment before choosing one. Do not run `git pull --rebase` with uncommitted work. Before starting a new edit, check `git status` and coordinate changes to shared files.

## 3. Backend Python environment

From the clone root:

```powershell
cd .\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Use `.venv\Scripts\python.exe` in later commands. This works even if PowerShell blocks `Activate.ps1`; there is no need to change the machine-wide execution policy. Keep the terminal in `backend/` when running the API or `init_db.py`, because the application loads `.env` from that working directory.

Edit `backend/.env` for your **local** machine. A minimal local configuration is:

```dotenv
DATABASE_URL=postgresql://venflo:venflo@localhost:5432/venflo
DB_ECHO=false
FIREBASE_CREDENTIALS=
GCS_BUCKET=venflo-storage
GEMINI_API_KEY=
DEMO_CAPTURE_DIMENSIONS=
JWT_SECRET=local-development-only-change-this
ENV=development
DEBUG=true
```

`DATABASE_URL` is the database used by both migrations and the API. If you choose a different local role, password, port, or database name, change the URL accordingly. Keep `FIREBASE_CREDENTIALS` empty for local demo login. `GEMINI_API_KEY` is optional for ordinary project, compliance, and simulation work; the AI assistant and photo-based venue capture need a valid key. Ask the project owner for access if your assignment needs those features. `DEMO_CAPTURE_DIMENSIONS` should stay empty: a value overrides measured room size on the estimated-scale capture path. `.env` files are ignored by Git; do not commit keys, service-account JSON, or passwords.

### Create the local database and apply migrations

Make sure PostgreSQL and the matching PostGIS package are installed and the server is running. `init_db.py` creates the `venflo` login role and database, enables extensions, and applies every numbered file in `backend/migrations/` in order. On a fresh machine, supply an admin connection to the existing `postgres` maintenance database:

```powershell
.\.venv\Scripts\python.exe init_db.py --admin-url 'postgresql://postgres:YOUR_POSTGRES_PASSWORD@localhost:5432/postgres'
```

Replace `YOUR_POSTGRES_PASSWORD` with your **local** PostgreSQL admin password. If it has URL-reserved characters such as `@`, `:`, `/`, `?`, or `#`, percent-encode them in the URL. This command puts the password in terminal history, so use a disposable local admin password or a local password file/pgAdmin workflow if that matters on your computer. The bootstrap creates the app role as a **local-development superuser** so it can create extensions; do not use this bootstrap against a shared or production database.

If you created the `venflo` role and database in pgAdmin already, and `DATABASE_URL` can connect to them, run the script without `--admin-url` to apply migrations:

```powershell
.\.venv\Scripts\python.exe init_db.py
```

Success ends with `Database 'venflo' is up to date (... migrations tracked).` The script is designed to rerun after pulling new numbered migrations. It also backfills migration records when it finds an existing untracked `Project` table, so use a fresh, dedicated local database for initial setup. Never point this guide's commands at the hosted Supabase database. Do not edit old applied migration files; add the next numbered SQL migration for schema changes.

To inspect the local database with `psql`:

```powershell
psql 'postgresql://venflo:venflo@localhost:5432/venflo' -c 'SELECT PostGIS_Version();'
psql 'postgresql://venflo:venflo@localhost:5432/venflo' -c 'SELECT COUNT(*) FROM schema_migrations;'
```

If you changed the local app credentials, use your values in these checks.

## 4. Run the backend

In terminal 1, from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Open `http://localhost:8000/docs` for the API explorer. Run `Invoke-RestMethod http://localhost:8000/health` in another terminal to confirm the server starts. Then make a database-backed request to confirm migrations and credentials:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8000/auth/dev-login -ContentType 'application/json' -Body '{"email":"planner@venflo.com"}'
```

The response should include a `token` and user. Stop the server with **Ctrl+C**. Leave it running while testing web or mobile API flows.

## 5. Web app

In terminal 2, from the clone root:

```powershell
cd .\venflo-web
npm ci
npm run dev
```

Open `http://localhost:5173`. `npm ci` uses the committed `package-lock.json` and is the repeatable first install. In local development, leave `VITE_API_URL` **unset**: Vite proxies `/api/*` to `http://localhost:8000/*`. If you already have a `VITE_API_URL` set in your shell or a web `.env` file, remove it for a normal local setup, or it can bypass the local backend.

On the login screen, sign in with a seeded email. Planner accounts accept any non-empty password in this build; the admin account requires `ADMIN_PASSWORD` and then the current Manila time code (hour + minutes + day). The demo account chips were removed from the login page. These users are seeded by migration `002_seed_data.sql`:

| Email | Access |
| --- | --- |
| `planner@venflo.com` | Premium planner |
| `free@venflo.com` | Free planner |
| `admin@venflo.com` | Admin — password + time code |

The admin password defaults to `VenFloAdmin!2026`; override it with `ADMIN_PASSWORD` in `backend/.env` (or the Render environment). At 3:56 on 3 November the time code is `3563`, and the server accepts the current minute and one minute either side.

The backend's development authentication accepts the returned UID token for planners. Admin sessions use a signed token issued only after the password and time code. This is for local development only; do not expose a development-mode backend to an untrusted network.

## 6. Mobile app (if your work needs it)

In terminal 3, from the clone root:

```powershell
cd .\venflo-mobile
npm ci
```

For the **Android emulator on the same computer**, you may leave `venflo-mobile/.env` absent. The app defaults to `http://10.0.2.2:8000`, Android emulator's alias for the host computer. Start an Android Virtual Device in Android Studio, then run:

```powershell
npm run android
```

For a **physical Android phone**, put the phone and development computer on the same trusted Wi-Fi network. Get the computer's LAN IPv4 address with `ipconfig`, copy the example environment file, and replace the sample IP:

```powershell
Copy-Item .env.example .env
```

```dotenv
EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:8000
EXPO_PUBLIC_WEB_URL=http://YOUR_COMPUTER_LAN_IP:5173
```

Start the backend with `--host 0.0.0.0` instead of `127.0.0.1`, and run the web server with `npm run dev -- --host 0.0.0.0` if you need local share links on the phone. Allow only the needed ports on a trusted Private network. Then run `npm start` and open the Expo QR link with a compatible Expo client. `EXPO_PUBLIC_*` values are embedded into the app when Expo starts; restart/reload Expo after changing `.env`. The API URL is the backend origin **without** `/api`. The web URL is used for QR/share links; omit it to use the default deployed web origin.

If you edit mobile code, read [venflo-mobile/AGENTS.md](venflo-mobile/AGENTS.md) and the Expo SDK 57 documentation it references. Publishing OTA updates or building release APKs is a separate deployment task; local development does not require EAS credentials.

## 7. Checks before sharing changes

Run checks for the parts you changed:

```powershell
# From backend/
.\.venv\Scripts\python.exe -m pytest
```

```powershell
# From venflo-web/
npm test
npm run lint
npm run build
```

```powershell
# From venflo-mobile/
npx tsc --noEmit
node --test .\tests\mobile-parity.test.cjs .\tests\svg-artwork.test.cjs
```

If a test needs a running database, keep the local PostgreSQL service available. Check `git status --short` before committing and ensure `.env`, local media, and generated files are absent from the staged changes. Only commit files for your assignment; ask the team to review before merging.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `python`, `node`, or `psql` is not recognized | Reopen PowerShell after installing; check PATH and the installed version. Use `py -3` instead of `python` if the Windows Python launcher is installed. |
| `Cannot connect to 'venflo'` during bootstrap | Start the PostgreSQL service; verify host/port in `DATABASE_URL`; use `--admin-url` for first-time role/database creation. |
| `permission denied` / role or database could not be created | The admin URL must connect as a PostgreSQL role allowed to create roles/databases. Check the `postgres` password or create the role/database in pgAdmin. |
| `extension "postgis" is not available` | Install PostGIS for the **same PostgreSQL version/server** and rerun `init_db.py`. |
| API responds at `/health`, but login fails | Health does not query PostgreSQL. Check database URL, migration output, and that `002_seed_data.sql` was applied. |
| Web shows API errors | Start backend on port 8000; verify `VITE_API_URL` is unset locally; check `http://localhost:8000/docs`. |
| `npm ci` reports an unsupported Node engine | Install a compatible Node version and reopen PowerShell. |
| Android emulator cannot reach API | Use the emulator default `10.0.2.2:8000`; confirm backend is running. Do not use `localhost` inside the emulator. |
| Phone cannot reach API | Use the computer's LAN IP in `EXPO_PUBLIC_API_URL`, bind backend to `0.0.0.0`, and check both devices and the firewall. |
| AI venue capture says a key is missing | Add a valid `GEMINI_API_KEY` to `backend/.env` if that feature is part of your work. |

For more commands, see [DEVELOPMENT-COMMANDS.md](DEVELOPMENT-COMMANDS.md). For backend behavior and migration conventions, see [backend/README.md](backend/README.md). Repository context and terminology are in [CLAUDE.md](CLAUDE.md) and [venflo_knowledge_base/00-overview.md](venflo_knowledge_base/00-overview.md).
