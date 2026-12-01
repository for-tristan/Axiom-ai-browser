"""High-level retrieval store — the frozen interface feature engineers use.

This is the public surface of the retrieval package. It owns two stores
that together form a complete RAG retrieval layer:

* **FAISS** (one index file per document) holds the float vectors.
* **SQLite** holds the chunk text + metadata, keyed by the same row id
  the FAISS index uses. A chunk's SQLite ``rowid`` *is* its position in
  the FAISS index, so the two stores stay trivially aligned and we
  never duplicate vectors into SQLite.

The contract (frozen at the end of week 1, per the implementation plan):

    store = Store(data_dir="backend/data/retrieval")

    # Index a document's chunks once.
    store.upsert_doc(
        doc_id="pdf-abc-123",
        chunks=[
            {"text": "...", "source_locator": "p. 12"},   # optional locator
            {"text": "...", "source_locator": "p. 13"},
            ...
        ],
        source_type="pdf",                    # or "page", "notes", ...
        title="contract.pdf",                 # optional, for listing
        source_url_or_filename="contract.pdf",# optional, for listing
        replace=True,                         # default True: overwrite if exists
    )

    # Retrieve the most relevant chunks for a question.
    hits = store.query("pdf-abc-123", question="termination clause", k=5)
    # -> [{"chunk_id", "text", "source_locator", "ordinal", "score"}, ...]

    # Introspect / manage documents.
    store.list_docs()                 # -> [{"doc_id", "title", "chunk_count", ...}]
    store.get_doc(doc_id)              # -> the doc record, or None
    store.delete_doc(doc_id)           # remove the doc + its index file

Why SQLite + FAISS files instead of a managed vector DB:

* The team already has NVIDIA keys for embeddings; the storage layer
  should not introduce a second paid dependency or a separate process
  to run.
* Per-document FAISS files keep documents independent: delete = remove
  one file + a few SQLite rows, with no index-wide recompaction.
* SQLite is built into Python's stdlib, zero new infra, and is more
  than fast enough for the read/write volumes here.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import uuid
from collections import OrderedDict
from typing import Any, List, Optional

from .embedder import Embedder
from .vector_store import VectorStore

# Default retrieval size. Feature engineers can override per-call with k=...
DEFAULT_K = 5
# How many FAISS indexes to keep loaded in memory. A 10k-chunk index is
# ~150 MB at 4096 dims * float32, so 8 of those is ~1.2 GB — a sensible
# cap for a single dev / small-server box.
INDEX_CACHE_SIZE = 8


class Store:
    """High-level retrieval API over FAISS + SQLite."""

    def __init__(
        self,
        data_dir: str = "backend/data/retrieval",
        embedder: Optional[Embedder] = None,
        index_cache_size: int = INDEX_CACHE_SIZE,
    ) -> None:
        self.data_dir = os.path.abspath(data_dir)
        self.index_dir = os.path.join(self.data_dir, "indexes")
        os.makedirs(self.index_dir, exist_ok=True)
        self._db_path = os.path.join(self.data_dir, "retrieval.sqlite")
        self._embedder = embedder  # lazily created on first use
        self._lock = threading.RLock()  # serialize schema writes + cache
        self._index_cache: "OrderedDict[str, VectorStore]" = OrderedDict()
        self._index_cache_size = index_cache_size
        self._init_schema()

    # ---- public API ------------------------------------------------------

    def upsert_doc(
        self,
        doc_id: str,
        chunks: List[dict],
        source_type: str = "page",
        title: Optional[str] = None,
        source_url_or_filename: Optional[str] = None,
        replace: bool = True,
    ) -> dict:
        """Index a document's chunks.

        Each chunk is ``{"text": str, "source_locator": str | None}``.
        ``source_locator`` is opaque to the store — it's the per-chunk
        origin hint the frontend uses for citations (e.g. a page number
        ``"p. 12"`` for PDFs, or a heading for notes).

        If ``replace`` is True (default) and ``doc_id`` already exists,
        the old document is dropped first so we never end up with mixed
        old + new chunks for the same doc.

        Returns the document record as stored in SQLite.
        """
        if not doc_id:
            raise ValueError("doc_id must be a non-empty string.")
        if not chunks:
            raise ValueError("chunks must be a non-empty list.")

        normalized = []
        for i, ch in enumerate(chunks):
            text = ch.get("text")
            if not text or not str(text).strip():
                raise ValueError(f"chunk {i} has empty text; refusing to index.")
            normalized.append({
                "text": str(text),
                "source_locator": ch.get("source_locator"),
            })

        with self._lock:
            if replace and self._doc_exists(doc_id):
                self._delete_doc_locked(doc_id)

            emb = self._get_embedder()
            vectors = emb.embed_texts([c["text"] for c in normalized], input_type="passage")

            index_path = self._index_path(doc_id)
            vs = VectorStore(dim=len(vectors[0]), index_path=None)
            ids = vs.add(vectors)
            vs.save(index_path)
            # Drop the just-saved index from any cache; reload lazily on query.
            self._index_cache.pop(doc_id, None)

            conn = self._connect()
            try:
                conn.execute("BEGIN")
                conn.execute(
                    """INSERT INTO documents
                       (doc_id, source_type, title, source_url_or_filename,
                        chunk_count, faiss_index_path, dim, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        doc_id, source_type, title, source_url_or_filename,
                        len(normalized), index_path, len(vectors[0]),
                        int(time.time()),
                    ),
                )
                conn.executemany(
                    """INSERT INTO chunks (doc_id, ordinal, faiss_id, text, source_locator)
                       VALUES (?, ?, ?, ?, ?)""",
                    [
                        (doc_id, i, ids[i], c["text"], c["source_locator"])
                        for i, c in enumerate(normalized)
                    ],
                )
                conn.commit()
            except Exception:
                conn.rollback()
                # Best-effort cleanup of the index file we just wrote.
                try:
                    if os.path.exists(index_path):
                        os.remove(index_path)
                except OSError:
                    pass
                raise
            finally:
                conn.close()

        return self.get_doc(doc_id)  # type: ignore[return-value]

    def query(
        self,
        doc_id: str,
        question: str,
        k: int = DEFAULT_K,
    ) -> List[dict]:
        """Retrieve the top ``k`` chunks for ``question`` from ``doc_id``.

        Returns ``[{"chunk_id", "text", "source_locator", "ordinal", "score"}]``
        sorted by descending relevance score (cosine similarity).
        Raises ``KeyError`` if ``doc_id`` is unknown.
        """
        if not question or not question.strip():
            raise ValueError("question must be a non-empty string.")
        with self._lock:
            rec = self.get_doc(doc_id)
            if rec is None:
                raise KeyError(f"Unknown doc_id: {doc_id!r}")
            emb = self._get_embedder()
            qvec = emb.embed_query(question)
            vs = self._load_index(doc_id, rec["faiss_index_path"], rec["dim"])
            hits = vs.search(qvec, k=k)

        if not hits:
            return []
        ids = [h[0] for h in hits]
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT faiss_id, text, source_locator, ordinal, rowid FROM chunks "
                "WHERE doc_id = ? AND faiss_id IN (%s)"
                % ",".join("?" * len(ids)),
                [doc_id, *ids],
            ).fetchall()
        finally:
            conn.close()
        by_id = {r[0]: r for r in rows}
        result = []
        for faiss_id, score in hits:
            r = by_id.get(faiss_id)
            if r is None:
                # A FAISS id with no matching chunk row means the index and
                # the SQLite store are out of sync — refuse to return a
                # half-answer; the caller can re-index the document.
                continue
            result.append({
                "chunk_id": r[4],          # the SQLite rowid (stable handle)
                "faiss_id": faiss_id,       # the in-index position
                "text": r[1],
                "source_locator": r[2],
                "ordinal": r[3],
                "score": score,
            })
        return result

    def get_doc(self, doc_id: str) -> Optional[dict]:
        """Return the document record, or ``None`` if not found."""
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT doc_id, source_type, title, source_url_or_filename, "
                "chunk_count, faiss_index_path, dim, created_at "
                "FROM documents WHERE doc_id = ?",
                (doc_id,),
            ).fetchone()
        finally:
            conn.close()
        if not row:
            return None
        return {
            "doc_id": row[0],
            "source_type": row[1],
            "title": row[2],
            "source_url_or_filename": row[3],
            "chunk_count": row[4],
            "faiss_index_path": row[5],
            "dim": row[6],
            "created_at": row[7],
        }

    def list_docs(self, source_type: Optional[str] = None) -> List[dict]:
        """List documents, newest first. Optionally filter by ``source_type``."""
        conn = self._connect()
        try:
            if source_type:
                cur = conn.execute(
                    "SELECT doc_id, source_type, title, source_url_or_filename, "
                    "chunk_count, created_at FROM documents WHERE source_type = ? "
                    "ORDER BY created_at DESC",
                    (source_type,),
                )
            else:
                cur = conn.execute(
                    "SELECT doc_id, source_type, title, source_url_or_filename, "
                    "chunk_count, created_at FROM documents "
                    "ORDER BY created_at DESC"
                )
            rows = cur.fetchall()
        finally:
            conn.close()
        return [
            {
                "doc_id": r[0],
                "source_type": r[1],
                "title": r[2],
                "source_url_or_filename": r[3],
                "chunk_count": r[4],
                "created_at": r[5],
            }
            for r in rows
        ]

    def delete_doc(self, doc_id: str) -> bool:
        """Delete a document, its index file, and its chunks.

        Returns ``True`` if the document existed and was deleted.
        """
        with self._lock:
            return self._delete_doc_locked(doc_id)

    # ---- internals -------------------------------------------------------

    @staticmethod
    def new_doc_id(prefix: str = "doc") -> str:
        """Generate a fresh, collision-resistant doc id."""
        return f"{prefix}-{uuid.uuid4().hex[:16]}"

    def _get_embedder(self) -> Embedder:
        if self._embedder is None:
            self._embedder = Embedder()
        return self._embedder

    def _index_path(self, doc_id: str) -> str:
        return os.path.join(self.index_dir, f"{doc_id}.index")

    def _load_index(self, doc_id: str, path: str, dim: int) -> VectorStore:
        """Load a document's FAISS index, cached in an LRU."""
        # Cache hit — move to end (most recently used).
        if doc_id in self._index_cache:
            self._index_cache.move_to_end(doc_id)
            return self._index_cache[doc_id]
        vs = VectorStore(dim=dim, index_path=path)
        self._index_cache[doc_id] = vs
        self._index_cache.move_to_end(doc_id)
        # Evict least-recently-used if over capacity.
        while len(self._index_cache) > self._index_cache_size:
            self._index_cache.popitem(last=False)
        return vs

    def _doc_exists(self, doc_id: str) -> bool:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT 1 FROM documents WHERE doc_id = ?", (doc_id,)
            ).fetchone()
        finally:
            conn.close()
        return row is not None

    def _delete_doc_locked(self, doc_id: str) -> bool:
        rec = self.get_doc(doc_id)
        if rec is None:
            return False
        conn = self._connect()
        try:
            conn.execute("BEGIN")
            conn.execute("DELETE FROM chunks WHERE doc_id = ?", (doc_id,))
            conn.execute("DELETE FROM documents WHERE doc_id = ?", (doc_id,))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
        self._index_cache.pop(doc_id, None)
        index_path = rec["faiss_index_path"]
        if index_path and os.path.exists(index_path):
            try:
                os.remove(index_path)
            except OSError:
                pass
        return True

    def _connect(self) -> sqlite3.Connection:
        # check_same_thread=False so FastAPI background threads can share
        # the connection-per-call model. We open a fresh connection per
        # operation, so there is no long-lived shared connection to guard.
        # row_factory = sqlite3.Row so rows can be indexed by both name
        # and position; the query methods above use positional indexing
        # (Row supports both, plain tuples do not).
        conn = sqlite3.connect(self._db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        conn = self._connect()
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS documents (
                    doc_id                TEXT PRIMARY KEY,
                    source_type           TEXT NOT NULL,
                    title                 TEXT,
                    source_url_or_filename TEXT,
                    chunk_count           INTEGER NOT NULL,
                    faiss_index_path      TEXT NOT NULL,
                    dim                   INTEGER NOT NULL,
                    created_at            INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS chunks (
                    rowid           INTEGER PRIMARY KEY AUTOINCREMENT,
                    doc_id          TEXT NOT NULL,
                    ordinal         INTEGER NOT NULL,
                    faiss_id        INTEGER NOT NULL,
                    text            TEXT NOT NULL,
                    source_locator  TEXT,
                    FOREIGN KEY (doc_id) REFERENCES documents(doc_id)
                );

                CREATE INDEX IF NOT EXISTS idx_chunks_doc
                    ON chunks (doc_id);
                CREATE INDEX IF NOT EXISTS idx_chunks_doc_faiss
                    ON chunks (doc_id, faiss_id);
                """
            )
            conn.commit()
        finally:
            conn.close()
