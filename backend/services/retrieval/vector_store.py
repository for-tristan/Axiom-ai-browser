"""FAISS-backed vector store.

Wraps a FAISS ``IndexFlatIP`` (inner-product index over L2-normalized
vectors, which is mathematically equivalent to cosine similarity) with
disk persistence. This module is deliberately storage-shaped: it knows
about vectors and ids, nothing about documents, chunks, or text. The
higher-level :class:`~services.retrieval.store.Store` is what callers
actually use.

Design choices, and why:

* **``IndexFlatIP`` over ``IndexFlatL2``.** We normalize vectors before
  adding them, so inner product == cosine similarity. Cosine is the
  right metric for ``nemotron-3.5-embed-8b`` (it was trained for it), and
  inner-product search is faster than L2 because there's no per-vector
  sqrt in the hot path.

* **Exact, not ANN.** We use flat (brute-force) indexing rather than
  ``IndexIVFPQ`` or HNSW. Document sizes are hundreds to low-thousands
  of chunks — far below the ~100k threshold where approximate indices
  pay off. Flat search is exact, trivially serializable, and has no
  training step to get wrong.

* **Atomic persistence.** We write to a temp file and ``os.replace`` it
  onto the live index. A crash mid-write never leaves a half-written
  index file; the previous good version is always intact until the
  rename succeeds.

* **One index per document.** Each ``doc_id`` owns its own ``.index``
  file. This keeps documents independent (delete = remove one file),
  lets the high-level Store cache indexes in an LRU, and avoids the
  complexity of a single growing index with id filtering.
"""
from __future__ import annotations

import os
from typing import List, Tuple

import faiss
import numpy as np

# An index row id. FAISS returns these as 64-bit ints.
IndexId = int


class VectorStore:
    """A single FAISS inner-product index with disk persistence."""

    def __init__(self, dim: int, index_path: str | None = None) -> None:
        self.dim = int(dim)
        self.index_path = index_path
        if index_path and os.path.exists(index_path):
            self._index = faiss.read_index(index_path)
            if self._index.d != self.dim:
                raise ValueError(
                    f"Index at {index_path} has dim {self._index.d}, "
                    f"expected {self.dim}."
                )
        else:
            self._index = faiss.IndexFlatIP(self.dim)

    @property
    def ntotal(self) -> int:
        """Number of vectors currently in the index."""
        return int(self._index.ntotal)

    def add(self, vectors: List[List[float]]) -> List[IndexId]:
        """Add vectors and return their row ids.

        Vectors are L2-normalized in place before adding so that inner
        product == cosine similarity. Row ids are assigned sequentially
        (0, 1, 2, ...) by FAISS; the returned ids match the input order.
        """
        if not vectors:
            return []
        mat = np.asarray(vectors, dtype=np.float32)
        if mat.ndim != 2 or mat.shape[1] != self.dim:
            raise ValueError(
                f"Expected vectors of shape (n, {self.dim}), got {mat.shape}"
            )
        # L2-normalize rows. This is what makes IndexFlatIP == cosine.
        faiss.normalize_L2(mat)
        start = self._index.ntotal
        self._index.add(mat)
        return list(range(start, start + mat.shape[0]))

    def search(self, query_vec: List[float], k: int = 5) -> List[Tuple[IndexId, float]]:
        """Search for the k nearest vectors to ``query_vec``.

        Returns a list of ``(row_id, score)`` pairs sorted by descending
        score (cosine similarity, so higher is better). If the index has
        fewer than ``k`` vectors, all of them are returned.
        """
        if self._index.ntotal == 0:
            return []
        q = np.asarray([query_vec], dtype=np.float32)
        if q.shape[1] != self.dim:
            raise ValueError(
                f"Query has dim {q.shape[1]}, expected {self.dim}."
            )
        faiss.normalize_L2(q)  # normalize the query too
        k_eff = min(k, self._index.ntotal)
        scores, ids = self._index.search(q, k_eff)
        return [(int(i), float(s)) for i, s in zip(ids[0], scores[0]) if i >= 0]

    def save(self, index_path: str | None = None) -> None:
        """Persist the index to disk atomically.

        Writes to a sibling temp file first, then ``os.replace`` onto
        the target path so a crash never corrupts a previously-good
        index. If no path is given, the path from ``__init__`` is used.
        """
        path = index_path or self.index_path
        if not path:
            raise ValueError("No index_path set; pass one to save().")
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        tmp = f"{path}.tmp.{os.getpid()}"
        faiss.write_index(self._index, tmp)
        os.replace(tmp, path)
        self.index_path = path

    def reset(self) -> None:
        """Drop all vectors and return to an empty index."""
        self._index = faiss.IndexFlatIP(self.dim)
