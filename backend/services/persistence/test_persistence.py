"""Tests for the persistence repository + migration runner.

These are fast offline tests against a temp SQLite DB (no NVIDIA key,
no network). They lock in the CRUD contract the API routes rely on:
conversation create/list/get/rename/delete, message append with
ordinal derivation and citations, and notes CRUD.
"""
import os
import sys
import tempfile

import pytest

# Make both the repo root and backend/ importable. This test file lives
# at backend/services/persistence/test_persistence.py, so:
#   repo root = three levels up (axiom_wire/)
#   backend/  = two levels up
# The repo root is needed for `database.migrations.runner` and
# `backend.services.persistence.repository`; backend/ is needed so
# `services.persistence...` style imports (if any) also resolve.
HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
BACKEND_DIR = os.path.normpath(os.path.join(HERE, "..", ".."))
for p in (REPO_ROOT, BACKEND_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from database.migrations.runner import migrate  # type: ignore # noqa: E402
from backend.services.persistence.repository import Repository  # type: ignore # noqa: E402


@pytest.fixture()
def repo():
    """A fresh Repository over a temp DB, schema already migrated."""
    fd, path = tempfile.mkstemp(suffix=".sqlite")
    os.close(fd)
    migrate(path)
    yield Repository(path)
    os.remove(path)


# ── conversations / messages ──────────────────────────────────────────
def test_create_conversation_returns_record(repo):
    c = repo.create_conversation("Hello")
    assert c["title"] == "Hello"
    assert c["id"]
    assert c["created_at"] == c["updated_at"]
    assert repo.get_conversation(c["id"])["title"] == "Hello"


def test_list_conversations_newest_first(repo):
    a = repo.create_conversation("a")
    b = repo.create_conversation("b")
    # Touch a after b so a is newer.
    repo.touch_conversation(a["id"])
    listed = repo.list_conversations()
    assert [c["id"] for c in listed] == [a["id"], b["id"]]


def test_add_message_derives_ordinals(repo):
    c = repo.create_conversation("c")
    m1 = repo.add_message(c["id"], "user", "hi")
    m2 = repo.add_message(c["id"], "assistant", "hello")
    m3 = repo.add_message(c["id"], "user", "bye")
    assert [m["ordinal"] for m in (m1, m2, m3)] == [0, 1, 2]
    got = repo.get_conversation(c["id"])
    assert len(got["messages"]) == 3
    assert got["messages"][0]["content"] == "hi"


def test_add_message_unknown_conversation_raises(repo):
    with pytest.raises(KeyError):
        repo.add_message("nope", "user", "x")


def test_add_message_bad_role_raises(repo):
    c = repo.create_conversation("c")
    with pytest.raises(ValueError):
        repo.add_message(c["id"], "system", "x")


def test_citations_round_trip_as_json(repo):
    c = repo.create_conversation("c")
    cits = [{"number": 1, "title": "A", "url": "u1"},
            {"number": 2, "title": "B", "url": "u2"}]
    repo.add_message(c["id"], "assistant", "see sources", citations=cits)
    got = repo.get_conversation(c["id"])
    assert got["messages"][0]["citations"] == cits


def test_delete_conversation_cascades_messages(repo):
    c = repo.create_conversation("c")
    repo.add_message(c["id"], "user", "hi")
    assert repo.delete_conversation(c["id"]) is True
    assert repo.get_conversation(c["id"]) is None
    # Re-deleting returns False (already gone).
    assert repo.delete_conversation(c["id"]) is False


def test_rename_conversation(repo):
    c = repo.create_conversation("old")
    assert repo.rename_conversation(c["id"], "new") is True
    assert repo.get_conversation(c["id"])["title"] == "new"
    # Empty title is rejected.
    assert repo.rename_conversation(c["id"], "   ") is False
    # Unknown id → False.
    assert repo.rename_conversation("nope", "x") is False


# ── notes ─────────────────────────────────────────────────────────────
def test_note_crud(repo):
    n = repo.create_note("Title", "body", source_url="https://x", source_title="X")
    assert repo.list_notes()[0]["title"] == "Title"
    assert repo.get_note(n["id"])["body"] == "body"
    assert repo.update_note(n["id"], body="changed") is True
    assert repo.get_note(n["id"])["body"] == "changed"
    assert repo.update_note(n["id"], title="t2") is True
    assert repo.get_note(n["id"])["title"] == "t2"
    assert repo.delete_note(n["id"]) is True
    assert repo.get_note(n["id"]) is None


def test_update_note_no_fields_returns_existence(repo):
    n = repo.create_note("t", "b")
    assert repo.update_note(n["id"]) is True   # exists
    assert repo.update_note("nope") is False   # doesn't exist


# ── pdf uploads / page explanations ────────────────────────────────────
def test_pdf_upload_record_and_list(repo):
    repo.record_pdf_upload("pdf-doc-1", "report.pdf", chunk_count=42, file_size_bytes=1000)
    uploads = repo.list_pdf_uploads()
    assert len(uploads) == 1
    assert uploads[0]["filename"] == "report.pdf"
    assert uploads[0]["chunk_count"] == 42
    assert repo.delete_pdf_upload(uploads[0]["id"]) is True
    assert repo.list_pdf_uploads() == []


def test_page_explanation_record_and_list(repo):
    repo.record_page_explanation("https://p.com", "explain?", "it is X",
                                 page_title="P", doc_id="doc-1")
    exps = repo.list_page_explanations()
    assert len(exps) == 1
    assert exps[0]["question"] == "explain?"
    assert exps[0]["doc_id"] == "doc-1"
    assert repo.delete_page_explanation(exps[0]["id"]) is True
    assert repo.list_page_explanations() == []


# ── migration runner ───────────────────────────────────────────────────
def test_migrate_is_idempotent(tmp_path):
    db = str(tmp_path / "idem.sqlite")
    applied1 = migrate(db)
    applied2 = migrate(db)
    assert applied1 == ["0001_initial_schema.sql"]
    assert applied2 == []
    import sqlite3
    conn = sqlite3.connect(db)
    tables = {r[0] for r in conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table'"
    ).fetchall()}
    conn.close()
    assert {"conversations", "messages", "notes", "_migrations"} <= tables


def test_migrate_creates_all_application_tables(tmp_path):
    db = str(tmp_path / "tables.sqlite")
    migrate(db)
    import sqlite3
    conn = sqlite3.connect(db)
    tables = {r[0] for r in conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table'"
    ).fetchall()}
    conn.close()
    expected = {"conversations", "messages", "notes",
                "pdf_uploads", "page_explanations", "_migrations"}
    assert expected <= tables
