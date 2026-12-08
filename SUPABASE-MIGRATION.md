# VenFlo — Brand-New Supabase Project Migration Guide

Step-by-step guide to spin up a fresh Supabase PostgreSQL project (in **Singapore `ap-southeast-1`**), migrate all data from your current Supabase database with **minimal downtime**, and keep an **instant 5-second rollback** ready for your defense.

---

## Step 1: Create the New Supabase Project

1. Sign in to [supabase.com](https://supabase.com) on the new account and click **New Project**.
2. Set:
   - **Name:** `venflo-prod` (or any name)
   - **Database Password:** Generate a strong password and **save it** (avoid `@`, `#`, `?`, `/` in the password so URL encoding isn't needed).
   - **Region:** **Southeast Asia (Singapore)** (`ap-southeast-1`) — matches your DigitalOcean Droplet (`sgp1`) for <2 ms DB latency.
3. Wait ~1–2 minutes until the project is ready.

---

## Step 2: Enable Required Extensions (`postgis` & `uuid-ossp`)

In your **new** Supabase project:
1. Open **SQL Editor** in the left sidebar → **New query**.
2. Run:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis;
   CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
   ```
3. Confirm it returns `Success`.

---

## Step 3: Get Both Connection Strings

In **both** your **old** and **new** Supabase projects, click **Connect** (top bar) → **Connection String** → **Session pooler** (IPv4 compatible):

- **For `pg_dump` / `pg_restore` (use Session Pooler on port `5432`):**
  - Old DB: `postgresql://postgres.gxzwggvveoijqhbmqmnu:[OLD-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require`
  - New DB: `postgresql://postgres.[NEW-REF]:[NEW-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require`
  *(Verify the exact `aws-0-...` host shown in your new project's **Connect** modal.)*

- **For `backend/.env` after migration (use Transaction Pooler on port `6543`):**
  - `postgresql://postgres.[NEW-REF]:[NEW-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require`

---

## Step 4: Dump & Restore from Your DigitalOcean Droplet

Running `pg_dump` and `pg_restore` directly on your Droplet is much faster than over home Wi-Fi.

1. **SSH into your Droplet:**
   ```powershell
   ssh root@168.144.243.0
   ```

2. **Install PostgreSQL client tools** (provides `pg_dump` and `psql`):
   ```bash
   apt update && apt install -y postgresql-client
   ```

3. **Set temporary shell variables** (replace `[...]` with your real passwords and new project ref/host):
   ```bash
   OLD_DB="postgresql://postgres.gxzwggvveoijqhbmqmnu:[OLD-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
   NEW_DB="postgresql://postgres.[NEW-REF]:[NEW-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
   ```

4. **Dump ONLY the `public` schema from the old Supabase project:**
   > Using `--schema=public --no-owner --no-acl` skips Supabase's internal `auth`/`storage`/`extensions` schemas so `pg_restore` has zero permission errors.
   ```bash
   pg_dump "$OLD_DB" --schema=public --no-owner --no-acl -Fc -f /tmp/venflo_public.dump
   ls -lh /tmp/venflo_public.dump
   ```

5. **Restore into the new Supabase project:**
   ```bash
   pg_restore --dbname="$NEW_DB" --no-owner --no-acl --exit-on-error /tmp/venflo_public.dump
   ```

---

## Step 5: Verify Row Counts Match

Run this on the Droplet to compare key table counts between the old and new databases:

```bash
QUERY="SELECT 'users' AS tbl, COUNT(*) FROM users UNION ALL SELECT 'projects', COUNT(*) FROM projects UNION ALL SELECT 'fire_code_rules', COUNT(*) FROM fire_code_rules UNION ALL SELECT 'assets', COUNT(*) FROM assets UNION ALL SELECT 'schema_migrations', COUNT(*) FROM schema_migrations;"

psql "$OLD_DB" -c "$QUERY"
psql "$NEW_DB" -c "$QUERY"
```

All counts should match identically.

---

## Step 6: Switch the Backend to the New Database (With Instant Rollback)

1. **Back up your working `.env` first** (keeps the old Supabase as an instant 5-second fallback):
   ```bash
   cp /opt/venflo/backend/.env /opt/venflo/backend/.env.old_supabase
   ```

2. **Update `DATABASE_URL` in `/opt/venflo/backend/.env`** (use **port `6543`** for the runtime pooler):
   ```bash
   nano /opt/venflo/backend/.env
   ```
   Replace `DATABASE_URL=...` with:
   ```env
   DATABASE_URL=postgresql://postgres.[NEW-REF]:[NEW-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require
   ```
   Save (`Ctrl+O`, `Enter`, `Ctrl+X`).

3. **Restart the backend and verify:**
   ```bash
   systemctl restart venflo-api
   sleep 4
   curl -s https://venflo-api.duckdns.org/health
   ```

4. **Verify in the browser (`https://venflo.vercel.app`):**
   - Sign in as Admin and check **Admin Dashboard → Platform Health**:
     - **Database (Supabase)** should be **green (`Connected`)** with lower latency (Singapore → Singapore).
     - **Fire Code Rules** should show **`9 active rules`** (or your current rule count).
   - Open an existing project, run a compliance check, and verify layouts/assets load properly.

5. **Clean up the dump file** once verified:
   ```bash
   rm -f /tmp/venflo_public.dump
   ```

---

## Emergency 5-Second Rollback

If anything unexpected happens before or during your defense, run this on the Droplet to switch back to the original Supabase immediately:

```bash
cp /opt/venflo/backend/.env.old_supabase /opt/venflo/backend/.env
chown www-data:www-data /opt/venflo/backend/.env
chmod 600 /opt/venflo/backend/.env
systemctl restart venflo-api
```
