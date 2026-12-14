"""Offline tests for POST /notes/generate (no API key, no database)."""
import os
import sys

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

API_DIR = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "api"))
SERVICES_DIR = os.path.normpath(os.path.join(API_DIR, "..", "services"))
for _p in (API_DIR, SERVICES_DIR, os.path.join(SERVICES_DIR, "ai_notes")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import routes_ai_notes as ran  # noqa: E402
import routes_conversations  # noqa: E402,F401
import routes_documents  # noqa: E402,F401


class FakeRepo:
    def __init__(self):
        self.created = []

    def create_note(self, title, content, source_url=None, source_title=None):
        self.created.append((title, content, source_url, source_title))
        return {"id": "note-1"}


@pytest.fixture
def client(monkeypatch):
    repo = FakeRepo()
    monkeypatch.setattr(routes_documents, "_get_store", lambda: None)
    monkeypatch.setattr(routes_conversations, "_get_repo", lambda: repo)

    import notes_generator as ng  # noqa: PLC0415
    monkeypatch.setattr(
        ng, "_import_ai_chat",
        lambda: (lambda q, pages, system_prompt=None: "## Notes\n- ok"),
    )
    app = FastAPI()
    app.include_router(ran.router)
    c = TestClient(app)
    c.repo = repo
    c.ng = ng
    return c


def test_short_page(client):
    r = client.post("/notes/generate", json={"page_title": "T", "page_content": "hello world"})
    assert r.status_code == 200
    body = r.json()
    assert body["notes"].startswith("## Notes")
    assert body["title"] == "T"
    assert body["saved_note_id"] is None
    assert client.repo.created == []


def test_save_true_persists(client):
    r = client.post(
        "/notes/generate",
        json={"page_url": "http://x", "page_title": "T", "page_content": "hello", "save": True},
    )
    assert r.status_code == 200
    assert r.json()["saved_note_id"] == "note-1"
    assert len(client.repo.created) == 1
    assert client.repo.created[0][0] == "Notes: T"


def test_empty_content_400(client):
    r = client.post("/notes/generate", json={"page_content": "   "})
    assert r.status_code == 400


def test_llm_failure_503(client, monkeypatch):
    monkeypatch.setattr(
        client.ng, "_import_ai_chat",
        lambda: (lambda q, p, system_prompt=None: "I couldn't generate an answer at this time."),
    )
    r = client.post("/notes/generate", json={"page_content": "some text"})
    assert r.status_code == 503