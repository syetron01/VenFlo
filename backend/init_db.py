"""VenFlo database bootstrap — one command for new developers.

Creates the database role + database (PostgreSQL with PostGIS) and applies
every migrations/NNN_*.sql in filename order — new files are picked up with no
change to this script. Safe to re-run: applied migrations are tracked
in the `schema_migrations` table, and an existing untracked schema is
backfilled so the script is a no-op on databases set up before tracking.

Usage:
    .venv/Scripts/python init_db.py
    # override the admin connection if your maintenance user differs:
    .venv/Scripts/python init_db.py --admin-url postgresql://postgres:postgres@localhost:5432/postgres

Requirements: PostgreSQL 15+ WITH the PostGIS extension installed
(https://postgis.net/install/ — Windows: the EDB installer or StackBuilder).
"""

import argparse
import pathlib
import sys

import psycopg2
from psycopg2 import sql
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT, parse_dsn

ROOT = pathlib.Path(__file__).resolve().parent
MIGRATIONS = sorted((ROOT / "migrations").glob("[0-9]*.sql"))

DEFAULT_DATABASE_URL = "postgresql://venflo:venflo@localhost:5432/venflo"


def load_target_dsn():
    try:
        from dotenv import load_dotenv
        load_dotenv(ROOT / ".env")
    except ImportError:
        pass
    import os
    return os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--admin-url",
        help="maintenance connection for creating the role/database "
             "(defaults to the DATABASE_URL host/user with dbname=postgres)",
    )
    args = parser.parse_args()

    target_dsn = load_target_dsn()
    parsed = parse_dsn(target_dsn)
    if args.admin_url:
        admin_dsn = dict(parse_dsn(args.admin_url))
    else:
        admin_dsn = dict(parsed)
        admin_dsn["dbname"] = "postgres"

    role = parsed.get("user", "venflo")
    password = parsed.get("password", "venflo")
    dbname = parsed.get("dbname", "venflo")

    # ---------------------------------------------------------------- 1. role + database
    try:
        conn = psycopg2.connect(**admin_dsn)
        conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        cur = conn.cursor()

        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,))
        if not cur.fetchone():
            try:
                # SUPERUSER is a local-dev convenience so the migrations can
                # CREATE EXTENSION postgis; use least privilege in production.
                cur.execute(sql.SQL("CREATE ROLE {} LOGIN PASSWORD {} SUPERUSER").format(
                    sql.Identifier(role), sql.Literal(password)))
                print(f"Created role '{role}'.")
            except psycopg2.Error as exc:
                print(f"Could not create role '{role}' ({exc}) — create it manually (see README).")

        cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (dbname,))
        if not cur.fetchone():
            try:
                cur.execute(sql.SQL("CREATE DATABASE {} OWNER {}").format(
                    sql.Identifier(dbname), sql.Identifier(role)))
                print(f"Created database '{dbname}'.")
            except psycopg2.Error as exc:
                print(f"Could not create database '{dbname}' ({exc}) — create it manually (see README).")
        conn.close()
    except psycopg2.Error as exc:
        print(f"Notice: Skipping admin role/database creation ({exc}). Proceeding to schema migrations...")

    # ---------------------------------------------------------------- 2. migrations
    try:
        conn = psycopg2.connect(target_dsn)
    except psycopg2.Error as exc:
        print(f"Cannot connect to '{dbname}' ({exc}). Fix your .env DATABASE_URL and re-run.")
        sys.exit(1)
    cur = conn.cursor()

    cur.execute("""CREATE TABLE IF NOT EXISTS schema_migrations (
        filename    TEXT PRIMARY KEY,
        applied_at  TIMESTAMPTZ NOT NULL DEFAULT now())""")
    conn.commit()

    # backfill: existing schema without tracking (databases set up by hand)
    cur.execute("SELECT COUNT(*) FROM schema_migrations")
    tracked = cur.fetchone()[0]
    if tracked == 0:
        cur.execute("SELECT to_regclass('project')")
        if cur.fetchone()[0]:
            print("Existing schema detected without migration tracking — backfilling.")
            for f in MIGRATIONS:
                cur.execute("INSERT INTO schema_migrations (filename) VALUES (%s)", (f.name,))
            conn.commit()
            print(f"Backfilled {len(MIGRATIONS)} migrations.")

    for f in MIGRATIONS:
        cur.execute("SELECT 1 FROM schema_migrations WHERE filename = %s", (f.name,))
        if cur.fetchone():
            continue
        print(f"Applying {f.name} ...")
        try:
            cur.execute(f.read_text(encoding="utf-8"))
        except psycopg2.Error as exc:
            print(f"FAILED on {f.name}: {exc}")
            if "postgis" in str(exc).lower():
                print("PostGIS is not installed on this PostgreSQL server.")
                print("Install it (https://postgis.net/install/) and re-run this script.")
            conn.rollback()
            sys.exit(1)
        cur.execute("INSERT INTO schema_migrations (filename) VALUES (%s)", (f.name,))
        conn.commit()

    print(f"Database '{dbname}' is up to date ({len(MIGRATIONS)} migrations tracked).")
    conn.close()


if __name__ == "__main__":
    main()
