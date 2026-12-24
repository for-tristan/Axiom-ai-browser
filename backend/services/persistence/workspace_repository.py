"""Persistence for research workspaces, their sources and their reports.

Same conventions as ``repository.py``: IDs are ``uuid4().hex``, timestamps
are integer Unix-epoch seconds (UTC), and a fresh SQLite connection is
opened per call so the class is thread-safe without a lock.

Tables (created by database/migrations/0002_workspaces_reports.sql):
    workspaces, workspace_items (pages + notes), reports
"""
from __future__ import annotations

import json
import os
import sqlite3
import time
import uuid
from pathlib import Path
from typing import Optional

# Sources are stored as plain text; cap each one so a huge page cannot
# bloat the database (the AI only reads the first few thousand chars of
# every source anyway).
MAX_ITEM_CHARS = 20000
PREVIEW_CHARS = 220


class WorkspaceRepository:
    """CRUD over workspaces, workspace_items and reports."""

    def __init__(self, db_path: str | os.PathLike) -> None:
        self.db_path = str(db_path)
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)

    # ── helpers ─────────────────────────────────────────────────────

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    @staticmethod
    def _now() -> int:
        return int(time.time())

    @staticmethod
    def _uid() -> str:
        return uuid.uuid4().hex

    @staticmethod
    def _item_summary(row: sqlite3.Row) -> dict:
        content = row["content"] or ""
        return {
            "id": row["id"],
            "workspace_id": row["workspace_id"],
            "kind": row["kind"],
            "title": row["title"],
            "url": row["url"],
            "preview": content[:PREVIEW_CHARS].strip(),
            "content_length": len(content),
            "created_at": row["created_at"],
        }

    @staticmethod
    def _report_summary(row: sqlite3.Row) -> dict:
        return {
            "id": row["id"],
            "workspace_id": row["workspace_id"],
            "title": row["title"],
            "topic": row["topic"],
            "generated_by": row["generated_by"],
            "created_at": row["created_at"],
        }

    @staticmethod
    def _report_full(row: sqlite3.Row) -> dict:
        data = WorkspaceRepository._report_summary(row)
        data["content"] = row["content"]
        try:
            data["citations"] = json.loads(row["citations_json"] or "[]")
        except (ValueError, TypeError):
            data["citations"] = []
        return data

    def _touch(self, conn: sqlite3.Connection, workspace_id: str) -> None:
        conn.execute(
            "UPDATE workspaces SET updated_at = ? WHERE id = ?",
            (self._now(), workspace_id),
        )

    # ── workspaces ──────────────────────────────────────────────────

    def create_workspace(self, name: str, description: str = "") -> dict:
        wid = self._uid()
        now = self._now()
        conn = self._connect()
        try:
            conn.execute(
                "INSERT INTO workspaces (id, name, description, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (wid, name, description, now, now),
            )
            conn.commit()
        finally:
            conn.close()
        return {
            "id": wid, "name": name, "description": description,
            "created_at": now, "updated_at": now,
            "source_count": 0, "report_count": 0,
        }

    def list_workspaces(self, limit: int = 200) -> list[dict]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT w.id, w.name, w.description, w.created_at, w.updated_at, "
                "(SELECT COUNT(*) FROM workspace_items i WHERE i.workspace_id = w.id) AS source_count, "
                "(SELECT COUNT(*) FROM reports r WHERE r.workspace_id = w.id) AS report_count "
                "FROM workspaces w ORDER BY w.updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        finally:
            conn.close()
        return [dict(r) for r in rows]

    def get_workspace(self, workspace_id: str) -> Optional[dict]:
        """One workspace with its source summaries and report summaries."""
        conn = self._connect()
        try:
            ws = conn.execute(
                "SELECT id, name, description, created_at, updated_at "
                "FROM workspaces WHERE id = ?",
                (workspace_id,),
            ).fetchone()
            if ws is None:
                return None
            items = conn.execute(
                "SELECT id, workspace_id, kind, title, url, content, created_at "
                "FROM workspace_items WHERE workspace_id = ? ORDER BY created_at ASC, rowid ASC",
                (workspace_id,),
            ).fetchall()
            reports = conn.execute(
                "SELECT id, workspace_id, title, topic, generated_by, created_at "
                "FROM reports WHERE workspace_id = ? ORDER BY created_at DESC, rowid DESC",
                (workspace_id,),
            ).fetchall()
        finally:
            conn.close()
        data = dict(ws)
        data["items"] = [self._item_summary(r) for r in items]
        data["reports"] = [self._report_summary(r) for r in reports]
        return data

    def update_workspace(
        self,
        workspace_id: str,
        name: Optional[str] = None,
        description: Optional[str] = None,
    ) -> bool:
        sets: list[str] = []
        params: list = []
        if name is not None:
            sets.append("name = ?")
            params.append(name)
        if description is not None:
            sets.append("description = ?")
            params.append(description)
        conn = self._connect()
        try:
            exists = conn.execute(
                "SELECT 1 FROM workspaces WHERE id = ?", (workspace_id,)
            ).fetchone()
            if exists is None:
                return False
            if sets:
                sets.append("updated_at = ?")
                params.append(self._now())
                params.append(workspace_id)
                conn.execute(
                    f"UPDATE workspaces SET {', '.join(sets)} WHERE id = ?", params
                )
                conn.commit()
        finally:
            conn.close()
        return True

    def delete_workspace(self, workspace_id: str) -> bool:
        conn = self._connect()
        try:
            cur = conn.execute("DELETE FROM workspaces WHERE id = ?", (workspace_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    # ── sources (pages + notes) ─────────────────────────────────────

    def add_item(
        self,
        workspace_id: str,
        kind: str,
        title: str,
        url: Optional[str],
        content: str,
    ) -> Optional[dict]:
        iid = self._uid()
        now = self._now()
        content = (content or "")[:MAX_ITEM_CHARS]
        conn = self._connect()
        try:
            exists = conn.execute(
                "SELECT 1 FROM workspaces WHERE id = ?", (workspace_id,)
            ).fetchone()
            if exists is None:
                return None
            conn.execute(
                "INSERT INTO workspace_items "
                "(id, workspace_id, kind, title, url, content, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (iid, workspace_id, kind, title, url, content, now),
            )
            self._touch(conn, workspace_id)
            conn.commit()
            row = conn.execute(
                "SELECT id, workspace_id, kind, title, url, content, created_at "
                "FROM workspace_items WHERE id = ?",
                (iid,),
            ).fetchone()
        finally:
            conn.close()
        return self._item_summary(row)

    def get_item(self, workspace_id: str, item_id: str) -> Optional[dict]:
        """One source including its full text."""
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT id, workspace_id, kind, title, url, content, created_at "
                "FROM workspace_items WHERE id = ? AND workspace_id = ?",
                (item_id, workspace_id),
            ).fetchone()
        finally:
            conn.close()
        if row is None:
            return None
        data = self._item_summary(row)
        data["content"] = row["content"] or ""
        return data

    def list_items_full(
        self, workspace_id: str, item_ids: Optional[list[str]] = None
    ) -> list[dict]:
        """Sources with full text, oldest first (used to build a report)."""
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT id, workspace_id, kind, title, url, content, created_at "
                "FROM workspace_items WHERE workspace_id = ? "
                "ORDER BY created_at ASC, rowid ASC",
                (workspace_id,),
            ).fetchall()
        finally:
            conn.close()
        wanted = set(item_ids) if item_ids else None
        out = []
        for r in rows:
            if wanted is not None and r["id"] not in wanted:
                continue
            data = self._item_summary(r)
            data["content"] = r["content"] or ""
            out.append(data)
        return out

    def delete_item(self, workspace_id: str, item_id: str) -> bool:
        conn = self._connect()
        try:
            cur = conn.execute(
                "DELETE FROM workspace_items WHERE id = ? AND workspace_id = ?",
                (item_id, workspace_id),
            )
            if cur.rowcount > 0:
                self._touch(conn, workspace_id)
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    # ── reports ─────────────────────────────────────────────────────

    def create_report(
        self,
        workspace_id: str,
        title: str,
        topic: str,
        content: str,
        citations: list[dict],
        generated_by: str,
    ) -> Optional[dict]:
        rid = self._uid()
        now = self._now()
        conn = self._connect()
        try:
            exists = conn.execute(
                "SELECT 1 FROM workspaces WHERE id = ?", (workspace_id,)
            ).fetchone()
            if exists is None:
                return None
            conn.execute(
                "INSERT INTO reports "
                "(id, workspace_id, title, topic, content, citations_json, generated_by, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (rid, workspace_id, title, topic, content,
                 json.dumps(citations, ensure_ascii=False), generated_by, now),
            )
            self._touch(conn, workspace_id)
            conn.commit()
            row = conn.execute(
                "SELECT id, workspace_id, title, topic, content, citations_json, "
                "generated_by, created_at FROM reports WHERE id = ?",
                (rid,),
            ).fetchone()
        finally:
            conn.close()
        return self._report_full(row)

    def list_reports(self, workspace_id: str) -> list[dict]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT id, workspace_id, title, topic, generated_by, created_at "
                "FROM reports WHERE workspace_id = ? ORDER BY created_at DESC, rowid DESC",
                (workspace_id,),
            ).fetchall()
        finally:
            conn.close()
        return [self._report_summary(r) for r in rows]

    def get_report(self, report_id: str) -> Optional[dict]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT id, workspace_id, title, topic, content, citations_json, "
                "generated_by, created_at FROM reports WHERE id = ?",
                (report_id,),
            ).fetchone()
        finally:
            conn.close()
        return None if row is None else self._report_full(row)

    def delete_report(self, report_id: str) -> bool:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT workspace_id FROM reports WHERE id = ?", (report_id,)
            ).fetchone()
            if row is None:
                return False
            conn.execute("DELETE FROM reports WHERE id = ?", (report_id,))
            self._touch(conn, row["workspace_id"])
            conn.commit()
            return True
        finally:
            conn.close()
