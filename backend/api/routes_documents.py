"""FastAPI router for document retrieval (the RAG layer).

This is the route that finally wires the retrieval package
(``backend/services/retrieval``) into the live API. Until this route
existed, the retrieval Store/Embedder was dead code — imported only by
its own tests. The /documents endpoints below are the production
entry points for PDF Chat and saved-page Q&A:

    POST /documents           — index a document's text (chunk + embed +
                                store). Returns a doc_id to query later.
    POST /documents/{doc_id}/query
                              — retrieve the top-k chunks for a question
                                from an indexed document.
    GET  /documents           — list indexed documents.
    GET  /documents/{doc_id}  — one document's metadata.
    DELETE /documents/{doc_id}— remove a document + its index.

Chunking is done here (the retrieval Store takes already-chunked text)
because chunking policy is a feature concern, not a storage concern:
PDF chat wants page-aware chunking, notes want heading-aware chunking.
A simple, robust overlap-chunker is provided here; richer strategies
can be added without touching the Store.
"""
from __future__ import annotations

import os
import sys
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/documents", tags=["retrieval"])


# ── Request / response models ──────────────────────────────────────────
class IndexRequest(BaseModel):
    """Index a document's text into the retrieval store."""
    text: str = Field(..., description="The full text of the document.")
    source_type: str = Field(
        "page",
        description="One of 'pdf', 'page', 'notes'. Used for listing/filter.",
    )
    title: Optional[str] = Field(None, description="Document title, for listing.")
    source_url_or_filename: Optional[str] = Field(
        None, description="Origin URL or filename, for listing."
    )
    chunk_size: int = Field(
        1200, description="Target chars per chunk.", ge=200, le=8000
    )
    chunk_overlap: int = Field(
        200, description="Chars of overlap between adjacent chunks.", ge=0, le=2000
    )


class QueryRequest(BaseModel):
    question: str = Field(..., description="The search question.")
    k: int = Field(5, description="How many chunks to retrieve.", ge=1, le=20)


class IndexResponse(BaseModel):
    doc_id: str
    chunk_count: int
    source_type: str
    title: Optional[str] = None
    source_url_or_filename: Optional[str] = None


class QueryHit(BaseModel):
    chunk_id: int
    text: str
    source_locator: Optional[str] = None
    ordinal: int
    score: float


class QueryResponse(BaseModel):
    doc_id: str
    question: str
    hits: list[QueryHit]


class DocSummary(BaseModel):
    doc_id: str
    source_type: str
    title: Optional[str] = None
    source_url_or_filename: Optional[str] = None
    chunk_count: int
    created_at: int


class DocDetail(DocSummary):
    faiss_index_path: str
    dim: int


# ── Lazy store accessor ────────────────────────────────────────────────
# The Store is created once and cached. We import the package lazily so
# the API still boots if a heavy dep (faiss / openai) is missing — the
# error only surfaces when a /documents call is actually made. This
# mirrors the pattern used by routes_chat.py.
_store = None
_store_services_dir_added = False


def _get_store():
    global _store, _store_services_dir_added
    if _store is not None:
        return _store
    if not _store_services_dir_added:
        here = os.path.dirname(os.path.abspath(__file__))
        services_dir = os.path.normpath(os.path.join(here, "..", "services"))
        if services_dir not in sys.path:
            sys.path.insert(0, services_dir)
        _store_services_dir_added = True
    from db_config import RETRIEVAL_DATA_DIR  # type: ignore # noqa: PLC0415
    from retrieval import Store  # type: ignore # noqa: PLC0415
    _store = Store(data_dir=RETRIEVAL_DATA_DIR)
    return _store


# ── Chunking ───────────────────────────────────────────────────────────
def _chunk_text(text: str, size: int, overlap: int) -> list[dict]:
    """Split ``text`` into overlapping chunks with sentence-aware boundaries.

    Each returned chunk is ``{"text", "source_locator"}`` where
    ``source_locator`` is a 1-based chunk ordinal like ``"chunk 3"`` —
    a stable, human-readable citation handle the frontend can show.
    """
    if not text or not text.strip():
        return []
    # Normalize whitespace: collapse runs of spaces/newlines into one
    # space. The retrieval model treats text as a flat string; excess
    # whitespace adds tokens without adding signal.
    cleaned = " ".join(text.split())
    if len(cleaned) <= size:
        return [{"text": cleaned, "source_locator": "chunk 1"}]

    chunks: list[dict] = []
    start = 0
    idx = 1
    while start < len(cleaned):
        end = min(start + size, len(cleaned))
        # Try to break at the last sentence boundary within the window
        # so chunks don't split mid-sentence when one is nearby.
        if end < len(cleaned):
            for sep in (". ", "? ", "! "):
                last = cleaned.rfind(sep, start + size // 2, end)
                if last != -1:
                    end = last + len(sep)
                    break
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append({"text": piece, "source_locator": f"chunk {idx}"})
            idx += 1
        # Advance with overlap; guard against zero progress.
        next_start = end - overlap
        if next_start <= start:
            next_start = end
        start = next_start
    return chunks


# ── Routes ─────────────────────────────────────────────────────────────
@router.post("", response_model=IndexResponse)
@router.post("/", response_model=IndexResponse, include_in_schema=False)
def index_document(req: IndexRequest):
    """Index a document's text. Returns the doc_id to query later."""
    if not req.text or not req.text.strip():
        raise HTTPException(status_code=400, detail="text must be non-empty.")
    if req.source_type not in ("pdf", "page", "notes"):
        raise HTTPException(
            status_code=400,
            detail="source_type must be 'pdf', 'page', or 'notes'.",
        )
    chunks = _chunk_text(req.text, req.chunk_size, req.chunk_overlap)
    if not chunks:
        raise HTTPException(status_code=400, detail="text yielded no chunks.")
    store = _get_store()
    doc_id = store.new_doc_id(prefix=req.source_type)
    try:
        rec = store.upsert_doc(
            doc_id=doc_id,
            chunks=chunks,
            source_type=req.source_type,
            title=req.title,
            source_url_or_filename=req.source_url_or_filename,
            replace=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=503, detail=f"Embedding/indexing failed: {exc}"
        ) from exc
    return IndexResponse(
        doc_id=rec["doc_id"],
        chunk_count=rec["chunk_count"],
        source_type=rec["source_type"],
        title=rec.get("title"),
        source_url_or_filename=rec.get("source_url_or_filename"),
    )


@router.post("/{doc_id}/query", response_model=QueryResponse)
def query_document(doc_id: str, req: QueryRequest):
    """Retrieve the top-k chunks for a question from an indexed document."""
    if not req.question or not req.question.strip():
        raise HTTPException(status_code=400, detail="question must be non-empty.")
    store = _get_store()
    try:
        hits = store.query(doc_id, req.question, k=req.k)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=f"Retrieval failed: {exc}") from exc
    return QueryResponse(
        doc_id=doc_id,
        question=req.question,
        hits=[QueryHit(**h) for h in hits],
    )


@router.get("", response_model=list[DocSummary])
@router.get("/", response_model=list[DocSummary], include_in_schema=False)
def list_documents(source_type: Optional[str] = None):
    """List indexed documents, newest first. Filter by source_type."""
    store = _get_store()
    return [DocSummary(**d) for d in store.list_docs(source_type=source_type)]


@router.get("/{doc_id}", response_model=DocDetail)
def get_document(doc_id: str):
    """Return one document's metadata."""
    store = _get_store()
    rec = store.get_doc(doc_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Unknown doc_id: {doc_id!r}")
    return DocDetail(**rec)


@router.delete("/{doc_id}")
def delete_document(doc_id: str):
    """Delete a document, its index file, and its chunks."""
    store = _get_store()
    deleted = store.delete_doc(doc_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Unknown doc_id: {doc_id!r}")
    return {"deleted": True, "doc_id": doc_id}
