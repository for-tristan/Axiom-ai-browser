"""Persistence repository for the Axiom application database.

This module is the single application-facing API over the SQLite
database created by ``database.migrations.runner.migrate``. It owns the
five history tables (conversations, messages, notes, pdf_uploads,
page_explanations) and exposes typed CRUD methods. The retrieval
layer's own SQLite (retrieval.sqlite) is a *separate* concern and is
not touched here.

Why a single Repository class (not one repo per table):
* The application DB is small and single-user. A single object with
  clearly-named methods (``create_conversation``, ``add_message``,
  ``list_notes``, ...) reads more clearly than four repos wired through
  a session factory, and there is no ORM to hide behind.
* One ``db_path`` constructor arg; a fresh connection is opened per call
  (matches the retrieval Store's pattern, which is fine for the read/
  write volumes here) so the repository is thread-safe without a lock.

ID + timestamp conventions:
* IDs are ``uuid4().hex`` generated here, exposed in API responses.
* Timestamps are integer Unix-epoch seconds (UTC), matching schema.sql
  and the retrieval layer.
"""
from __future__ import annotations

import json
import os
import sqlite3
import time
import uuid
from pathlib import Path
from typing import Any, Optional

# Default DB location — created on first migrate() call. Kept under
# backend/data/ (gitignored runtime data), alongside retrieval.sqlite.
DEFAULT_DB_PATH = os.path.join("backend", "data", "axiom.sqlite")


class Repository:
    """Typed CRUD over the Axiom application database."""

    def __init__(self, db_path: str | os.PathLike = DEFAULT_DB_PATH) -> None:
        self.db_path = str(db_path)
        # The caller is expected to have run migrate() at startup so the
        # schema exists; we don't migrate here to keep startup ordering
        # explicit. We do ensure the parent dir exists so a fresh
        # checkout with a not-yet-migrated DB doesn't fail on connect.
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)

    # ── connection ──────────────────────────────────────────────────

    def _connect(self) -> sqlite3.Connection:
        # check_same_thread=False: FastAPI may serve from background
        # threads. We open a fresh connection per call (no shared
        # long-lived connection), so cross-thread sharing is safe.
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        # Enforce FK cascade (messages → conversation) at runtime.
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    @staticmethod
    def _now() -> int:
        return int(time.time())

    @staticmethod
    def _uid() -> str:
        return uuid.uuid4().hex

    # ── conversations ─────────────────────────────────────────────────

    def create_conversation(self, title: str = "New chat") -> dict:
        """Create a new conversation, return its record.

        The title auto-derives from the first message in most flows;
        callers pass an explicit title only when creating an empty chat.
        """
        cid = self._uid()
        now = self._now()
        conn = self._connect()
        try:
            conn.execute(
                "INSERT INTO conversations (id, title, created_at, updated_at) "
                "VALUES (?, ?, ?, ?)",
                (cid, title, now, now),
            )
            conn.commit()
        finally:
            conn.close()
        return {"id": cid, "title": title, "created_at": now, "updated_at": now, "owner": None}

    def list_conversations(self, limit: int = 100) -> list[dict]:
        """List conversations, most-recently-updated first."""
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT id, title, created_at, updated_at FROM conversations "
                "ORDER BY updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        finally:
            conn.close()
        return [
            {"id": r[0], "title": r[1], "created_at": r[2], "updated_at": r[3]}
            for r in rows
        ]

    def get_conversation(self, conversation_id: str) -> Optional[dict]:
        """Return one conversation with its messages in order, or None."""
        conn = self._connect()
        try:
            conv = conn.execute(
                "SELECT id, title, created_at, updated_at FROM conversations WHERE id = ?",
                (conversation_id,),
            ).fetchone()
            if conv is None:
                return None
            msgs = conn.execute(
                "SELECT id, role, content, mode, page_url, page_title, doc_id, "
                "citations_json, created_at, ordinal FROM messages "
                "WHERE conversation_id = ? ORDER BY ordinal",
                (conversation_id,),
            ).fetchall()
        finally:
            conn.close()
        return {
            "id": conv[0],
            "title": conv[1],
            "created_at": conv[2],
            "updated_at": conv[3],
            "messages": [self._row_to_message(m) for m in msgs],
        }

    def rename_conversation(self, conversation_id: str, title: str) -> bool:
        """Rename a conversation. Returns False if it didn't exist."""
        if not title or not title.strip():
            return False
        conn = self._connect()
        try:
            cur = conn.execute(
                "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?",
                (title.strip(), self._now(), conversation_id),
            )
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    def delete_conversation(self, conversation_id: str) -> bool:
        """Delete a conversation and its messages (cascades)."""
        conn = self._connect()
        try:
            cur = conn.execute(
                "DELETE FROM conversations WHERE id = ?", (conversation_id,)
            )
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    def touch_conversation(self, conversation_id: str) -> None:
        """Bump updated_at to now (call after adding a message)."""
        conn = self._connect()
        try:
            conn.execute(
                "UPDATE conversations SET updated_at = ? WHERE id = ?",
                (self._now(), conversation_id),
            )
            conn.commit()
        finally:
            conn.close()

    # ── messages ─────────────────────────────────────────────────────

    def add_message(
        self,
        conversation_id: str,
        role: str,
        content: str,
        *,
        mode: Optional[str] = None,
        page_url: Optional[str] = None,
        page_title: Optional[str] = None,
        doc_id: Optional[str] = None,
        citations: Optional[list[dict]] = None,
    ) -> dict:
        """Append a message to a conversation. Auto-derives ordinal.

        Raises ``KeyError`` if the conversation doesn't exist.
        """
        if role not in ("user", "assistant"):
            raise ValueError(f"role must be 'user' or 'assistant', got {role!r}")
        conn = self._connect()
        try:
            exists = conn.execute(
                "SELECT 1 FROM conversations WHERE id = ?", (conversation_id,)
            ).fetchone()
            if exists is None:
                raise KeyError(f"Unknown conversation: {conversation_id!r}")
            row = conn.execute(
                "SELECT COALESCE(MAX(ordinal), -1) + 1 FROM messages WHERE conversation_id = ?",
                (conversation_id,),
            ).fetchone()
            ordinal = row[0]
            mid = self._uid()
            now = self._now()
            citations_json = json.dumps(citations) if citations else None
            conn.execute(
                "INSERT INTO messages (id, conversation_id, role, content, mode, "
                "page_url, page_title, doc_id, citations_json, created_at, ordinal) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (mid, conversation_id, role, content, mode, page_url,
                 page_title, doc_id, citations_json, now, ordinal),
            )
            conn.execute(
                "UPDATE conversations SET updated_at = ? WHERE id = ?",
                (now, conversation_id),
            )
            conn.commit()
        finally:
            conn.close()
        return {
            "id": mid,
            "conversation_id": conversation_id,
            "role": role,
            "content": content,
            "mode": mode,
            "page_url": page_url,
            "page_title": page_title,
            "doc_id": doc_id,
            "citations": citations or [],
            "created_at": now,
            "ordinal": ordinal,
        }

    @staticmethod
    def _row_to_message(row: sqlite3.Row) -> dict:
        citations = []
        if row[7]:
            try:
                citations = json.loads(row[7])
            except (json.JSONDecodeError, TypeError):
                citations = []
        return {
            "id": row[0],
            "role": row[1],
            "content": row[2],
            "mode": row[3],
            "page_url": row[4],
            "page_title": row[5],
            "doc_id": row[6],
            "citations": citations,
            "created_at": row[8],
            "ordinal": row[9],
        }

    # ── notes ────────────────────────────────────────────────────────

    def create_note(
        self,
        title: str,
        body: str,
        *,
        source_url: Optional[str] = None,
        source_title: Optional[str] = None,
    ) -> dict:
        nid = self._uid()
        now = self._now()
        conn = self._connect()
        try:
            conn.execute(
                "INSERT INTO notes (id, title, body, source_url, source_title, "
                "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (nid, title, body, source_url, source_title, now, now),
            )
            conn.commit()
        finally:
            conn.close()
        return {
            "id": nid, "title": title, "body": body,
            "source_url": source_url, "source_title": source_title,
            "created_at": now, "updated_at": now,
        }

    def list_notes(self, limit: int = 200) -> list[dict]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT id, title, body, source_url, source_title, "
                "created_at, updated_at FROM notes ORDER BY updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        finally:
            conn.close()
        return [
            {"id": r[0], "title": r[1], "body": r[2], "source_url": r[3],
             "source_title": r[4], "created_at": r[5], "updated_at": r[6]}
            for r in rows
        ]

    def get_note(self, note_id: str) -> Optional[dict]:
        conn = self._connect()
        try:
            r = conn.execute(
                "SELECT id, title, body, source_url, source_title, "
                "created_at, updated_at FROM notes WHERE id = ?",
                (note_id,),
            ).fetchone()
        finally:
            conn.close()
        if r is None:
            return None
        return {"id": r[0], "title": r[1], "body": r[2], "source_url": r[3],
                "source_title": r[4], "created_at": r[5], "updated_at": r[6]}

    def update_note(
        self,
        note_id: str,
        *,
        title: Optional[str] = None,
        body: Optional[str] = None,
    ) -> bool:
        """Patch a note's title and/or body. Returns False if not found."""
        conn = self._connect()
        try:
            fields: list[str] = []
            params: list[Any] = []
            if title is not None:
                fields.append("title = ?")
                params.append(title)
            if body is not None:
                fields.append("body = ?")
                params.append(body)
            if not fields:
                return conn.execute(
                    "SELECT 1 FROM notes WHERE id = ?", (note_id,)
                ).fetchone() is not None
            fields.append("updated_at = ?")
            params.append(self._now())
            params.append(note_id)
            cur = conn.execute(
                f"UPDATE notes SET {', '.join(fields)} WHERE id = ?", params
            )
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    def delete_note(self, note_id: str) -> bool:
        conn = self._connect()
        try:
            cur = conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    # ── pdf uploads ──────────────────────────────────────────────────

    def record_pdf_upload(
        self,
        doc_id: str,
        filename: str,
        *,
        title: Optional[str] = None,
        page_count: Optional[int] = None,
        chunk_count: int,
        file_size_bytes: Optional[int] = None,
    ) -> dict:
        """Record that a PDF was uploaded and indexed (doc_id = retrieval id)."""
        uid = self._uid()
        now = self._now()
        conn = self._connect()
        try:
            conn.execute(
                "INSERT INTO pdf_uploads (id, filename, title, page_count, "
                "chunk_count, file_size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (uid, filename, title, page_count, chunk_count, file_size_bytes, now),
            )
            conn.commit()
        finally:
            conn.close()
        return {
            "id": uid, "doc_id": doc_id, "filename": filename, "title": title,
            "page_count": page_count, "chunk_count": chunk_count,
            "file_size_bytes": file_size_bytes, "created_at": now,
        }

    def list_pdf_uploads(self, limit: int = 100) -> list[dict]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT id, filename, title, page_count, chunk_count, "
                "file_size_bytes, created_at FROM pdf_uploads "
                "ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        finally:
            conn.close()
        return [
            {"id": r[0], "filename": r[1], "title": r[2], "page_count": r[3],
             "chunk_count": r[4], "file_size_bytes": r[5], "created_at": r[6]}
            for r in rows
        ]

    def delete_pdf_upload(self, upload_id: str) -> bool:
        conn = self._connect()
        try:
            cur = conn.execute("DELETE FROM pdf_uploads WHERE id = ?", (upload_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    # ── page explanations ───────────────────────────────────────────

    def record_page_explanation(
        self,
        page_url: str,
        question: str,
        explanation: str,
        *,
        page_title: Optional[str] = None,
        doc_id: Optional[str] = None,
    ) -> dict:
        eid = self._uid()
        now = self._now()
        conn = self._connect()
        try:
            conn.execute(
                "INSERT INTO page_explanations (id, page_url, page_title, question, "
                "explanation, doc_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (eid, page_url, page_title, question, explanation, doc_id, now),
            )
            conn.commit()
        finally:
            conn.close()
        return {
            "id": eid, "page_url": page_url, "page_title": page_title,
            "question": question, "explanation": explanation,
            "doc_id": doc_id, "created_at": now,
        }

    def list_page_explanations(self, limit: int = 100) -> list[dict]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT id, page_url, page_title, question, explanation, doc_id, "
                "created_at FROM page_explanations ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        finally:
            conn.close()
        return [
            {"id": r[0], "page_url": r[1], "page_title": r[2], "question": r[3],
             "explanation": r[4], "doc_id": r[5], "created_at": r[6]}
            for r in rows
        ]

    def delete_page_explanation(self, explanation_id: str) -> bool:
        conn = self._connect()
        try:
            cur = conn.execute(
                "DELETE FROM page_explanations WHERE id = ?", (explanation_id,)
            )
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()
