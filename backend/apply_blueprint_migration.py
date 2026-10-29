"""Apply only migration 025 to the configured existing database, without bootstrap.

Run from backend: .venv/Scripts/python.exe apply_blueprint_migration.py
Does not create users/databases, change privileges, or replay other migrations.
"""
from pathlib import Path

import psycopg2

from app.config import settings


def main():
    migration = Path(__file__).parent / "migrations" / "025_planner_blueprint_capture.sql"
    with psycopg2.connect(settings.DATABASE_URL, connect_timeout=10) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '10s'")
            cursor.execute(migration.read_text(encoding="utf-8"))
            cursor.execute("SELECT to_regclass('schema_migrations')")
            if cursor.fetchone()[0]:
                cursor.execute("INSERT INTO schema_migrations (filename) SELECT %s WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE filename = %s)",
                               (migration.name, migration.name))
            cursor.execute("SELECT Capture_InputKind, Capture_BlueprintDraft FROM venuecapture LIMIT 0")
    print("Migration 025 applied. Both blueprint columns are queryable; existing capture sessions default to photos.")


if __name__ == "__main__":
    main()
