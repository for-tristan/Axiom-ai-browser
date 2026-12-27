"""Offline tests for PDF Chat (no API key, no embeddings, no real database)."""
import os
import sys

import pymupdf
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

API_DIR = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "api"))
SERVICES_DIR = os.path.normpath(os.path.join(API_DIR, "..", "services"))
for _p in (API_DIR, SERVICES_DIR, os.path.join(SERVICES_DIR, "pdf_chat")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import pdf_chat  # noqa: E402
import routes_conversations  # noqa: E402,F401
import routes_documents  # noqa: E402,F401
import routes_pdf_chat as rpc  # noqa: E402


def make_pdf(page_texts):
    doc = pymupdf.open()
    for t in page_texts:
        page = doc.new_page()
        if t:
            page.insert_text((72, 72), t)
    data = doc.tobytes()
    doc.close()
    return data


class FakeStore:
    """Stands in for the retrieval Store (no embeddings needed)."""

    def __init__(self):
        self.docs = {}

    @staticmethod
    def new_doc_id(prefix="doc"):
        return f"{prefix}-fake"

    def upsert_doc(self, doc_id, chunks, source_type, title, source_url_or_filename, replace=True):
        self.docs[doc_id] = {"chunks": chunks, "source_type": source_type, "title": title}

    def get_doc(self, doc_id):
        d = self.docs.get(doc_id)
        return None if d is None else {"doc_id": doc_id, "source_type": d["source_type"], "title": d["title"]}

    def query(self, doc_id, question, k=5):
        return [
            {"chunk_id": i, "text": c["text"], "source_locator": c["source_locator"], "ordinal": i, "score": 1.0}
            for i, c in enumerate(self.docs[doc_id]["chunks"][:k])
        ]


class FakeRepo:
    def __init__(self):
        self.uploads = []

    def record_pdf_upload(self, doc_id, filename, **kw):
        self.uploads.append((doc_id, filename, kw))
        return {"id": "up-1"}


@pytest.fixture
def client(monkeypatch):
    store, repo = FakeStore(), FakeRepo()
    monkeypatch.setattr(routes_documents, "_get_store", lambda: store)
    monkeypatch.setattr(routes_conversations, "_get_repo", lambda: repo)
    monkeypatch.setattr(
        pdf_chat, "_import_ai_chat",
        lambda: (lambda q, pages, system_prompt=None: {
            "answer": "Hemangioma is a vascular tumor [1].",
            "citations": [{"number": 1, "title": pages[0]["title"], "url": ""}],
        }),
    )
    app = FastAPI()
    app.include_router(rpc.router)
    c = TestClient(app)
    c.store, c.repo = store, repo
    return c


def upload(client, data, name="lecture.pdf"):
    return client.post("/pdf/upload", files={"file": (name, data, "application/pdf")})


def test_extract_pages_skips_empty_and_keeps_numbers():
    pages = pdf_chat.extract_pages(make_pdf(["first page text", "", "third page text"]))
    assert [p["page"] for p in pages] == [1, 3]


def test_chunks_never_mix_pages():
    pages = [{"page": 1, "text": "a" * 3000}, {"page": 2, "text": "short"}]
    chunks = pdf_chat.build_chunks(pages, size=1200, overlap=100)
    assert len(chunks) > 2
    assert chunks[-1] == {"text": "short", "source_locator": "p. 2"}
    assert all(c["source_locator"] == "p. 1" for c in chunks[:-1])


def test_upload_indexes_and_records_history(client):
    r = upload(client, make_pdf(["hemangioma notes", "lymphangioma notes"]))
    assert r.status_code == 200
    body = r.json()
    assert body["doc_id"] == "pdf-fake"
    assert body["page_count"] == 2 and body["chunk_count"] == 2
    assert body["upload_id"] == "up-1"
    assert client.store.docs["pdf-fake"]["source_type"] == "pdf"
    assert client.repo.uploads[0][1] == "lecture.pdf"


def test_upload_rejects_non_pdf(client):
    r = upload(client, b"this is not a pdf", "x.pdf")
    assert r.status_code == 400


def test_upload_rejects_empty_file(client):
    assert upload(client, b"").status_code == 400


def test_upload_rejects_pdf_without_text(client):
    r = upload(client, make_pdf(["", ""]))
    assert r.status_code == 400
    assert "scanned" in r.json()["detail"]


def test_ask_returns_answer_with_page_citation(client):
    upload(client, make_pdf(["hemangioma notes", "lymphangioma notes"]))
    r = client.post("/pdf/pdf-fake/ask", json={"question": "What is hemangioma?"})
    assert r.status_code == 200
    body = r.json()
    assert "[1]" in body["answer"]
    assert body["citations"][0]["page"] == 1
    assert [s["page"] for s in body["sources"]] == [1, 2]


def test_ask_unknown_pdf_is_404(client):
    r = client.post("/pdf/nope/ask", json={"question": "hi"})
    assert r.status_code == 404


def test_ask_blank_question_is_400(client):
    upload(client, make_pdf(["text"]))
    assert client.post("/pdf/pdf-fake/ask", json={"question": "  "}).status_code == 400


def test_ask_refuses_non_pdf_doc(client):
    client.store.docs["page-1"] = {"chunks": [], "source_type": "page", "title": "t"}
    assert client.post("/pdf/page-1/ask", json={"question": "hi"}).status_code == 404
