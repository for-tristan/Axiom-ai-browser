"""Lightweight, dependency-free SQLite migration runner.

This is intentionally minimal — no Alembic, no ORM, no extra process to
run. The Axiom backend is a single-user desktop app backed by SQLite,
so a hand-rolled runner is simpler to operate and to understand than a
full migration framework.

How it works
------------
* Migrations live in ``database/migrations/`` as numbered SQL files:
  ``0001_initial_schema.sql``, ``0002_add_X.sql``, ``0003_fix_Y.sql``.
  They run in lexicographic (numeric) order.
* A migration may reference another file with an *include directive* on
  its own line: ``@database/schema/schema.sql``. The runner substitutes
  the referenced file's contents in place. This keeps the canonical
  schema in one file (``schema.sql``) while migrations stay ordered.
* The runner records each applied migration's filename in a
  ``_migrations`` table inside the target DB, so re-running the runner
  is idempotent — already-applied migrations are skipped.
* Every migration runs inside its own transaction; if it fails the
  transaction is rolled back and the run aborts (no half-applied
  schema). SQLite DDL is transactional, so this is safe.

Usage
-----
    from database.migrations.runner import migrate
    migrate("backend/data/axiom.sqlite")

This creates the DB file (and its parent dir) if needed, then applies
any pending migrations. Call it once at backend startup.
"""
from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

# Resolve the migrations directory relative to this file so the runner
# works regardless of the caller's current working directory.
MIGRATIONS_DIR = Path(__file__).resolve().parent
SCHEMA_DIR = MIGRATIONS_DIR.parent / "schema"


def migrate(db_path: str | os.PathLike) -> list[str]:
    """Apply all pending migrations to the SQLite DB at ``db_path``.

    Args:
        db_path: Path to the SQLite database file. Created (with its
            parent directory) if it does not exist.

    Returns:
        The list of migration filenames that were applied during this
        run (empty if the DB was already up to date).
    """
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    applied: list[str] = []
    try:
        _ensure_migrations_table(conn)
        pending = _pending_migrations(conn)
        for filename in pending:
            _apply_migration(conn, filename)
            applied.append(filename)
        conn.commit()
    finally:
        conn.close()
    return applied


def _ensure_migrations_table(conn: sqlite3.Connection) -> None:
    """Create the bookkeeping table that records applied migrations."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS _migrations (
            filename    TEXT PRIMARY KEY,
            applied_at  TEXT NOT NULL
        )
        """
    )
    conn.commit()


def _pending_migrations(conn: sqlite3.Connection) -> list[str]:
    """Return numbered .sql migration filenames not yet applied, in order."""
    all_migrations = sorted(
        f.name for f in MIGRATIONS_DIR.glob("*.sql")
        if f.is_file()
    )
    already = {
        row["filename"]
        for row in conn.execute("SELECT filename FROM _migrations").fetchall()
    }
    return [name for name in all_migrations if name not in already]


def _apply_migration(conn: sqlite3.Connection, filename: str) -> None:
    """Apply a single migration file inside a transaction."""
    sql_path = MIGRATIONS_DIR / filename
    sql = _resolve_includes(sql_path.read_text(encoding="utf-8"))
    try:
        conn.execute("BEGIN")
        conn.executescript(sql)
        # Store the apply time as an ISO-8601 UTC string (timezone-aware
        # to avoid the deprecated datetime.utcnow()).
        conn.execute(
            "INSERT INTO _migrations (filename, applied_at) VALUES (?, ?)",
            (filename, datetime.now(timezone.utc).isoformat(timespec="seconds")),
        )
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def _resolve_includes(sql: str) -> str:
    """Expand ``@path/to/file.sql`` include directives into file contents.

    Includes are single lines starting with ``@`` followed by a path
    relative to the repo root (the parent of ``database/``). Blank lines
    and ``--`` comments are left untouched.
    """
    # MIGRATIONS_DIR = <repo>/database/migrations, so the repo root is
    # two levels up.
    repo_root = MIGRATIONS_DIR.parent.parent
    out_lines: list[str] = []
    for line in sql.splitlines():
        stripped = line.strip()
        if stripped.startswith("@") and not stripped.startswith("@@"):
            include_path = stripped[1:].strip()
            target = (repo_root / include_path).resolve()
            # Guard against path traversal outside the repo.
            if repo_root.resolve() not in target.parents and target != repo_root.resolve():
                raise ValueError(
                    f"Include path {include_path!r} resolves outside the repo."
                )
            if not target.is_file():
                raise FileNotFoundError(f"Include not found: {include_path!r}")
            out_lines.append(f"-- ── begin include: {include_path} ──")
            out_lines.append(target.read_text(encoding="utf-8").rstrip())
            out_lines.append(f"-- ── end include: {include_path} ──")
        else:
            out_lines.append(line)
    return "\n".join(out_lines)
