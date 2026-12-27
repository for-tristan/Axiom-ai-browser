"""Tests for the shared retrieval layer (Engineer A's deliverable).

Most tests use a deterministic fake embedder so the FAISS + SQLite + LRU
logic is fully testable offline — no NVIDIA API key required. The live
test at the bottom is skipped unless ``NVIDIA_API_KEY`` is set, so it
runs in CI-with-secrets but not on a bare dev machine.

Run:
    cd backend && python -m pytest services/retrieval/test_retrieval.py -v
"""
from __future__ import annotations

import os
import shutil
import tempfile
from typing import List

import numpy as np
import pytest

from services.retrieval.embedder import Embedder
from services.retrieval.store import Store
from services.retrieval.vector_store import VectorStore


# ---------------------------------------------------------------------------
# Fake embedder — deterministic, no network. Maps text to a stable vector so
# tests can reason about what FAISS should retrieve.
# ---------------------------------------------------------------------------
class FakeEmbedder:
    """Deterministic embedding stand-in for offline tests.

    Embeds text as a 16-dim vector where each dim is the count of one of 16
    "letter buckets" (char code mod 16). Two texts with similar letter
    distributions end up with a high cosine similarity, which is all the
    retrieval tests need. A small constant background is added to every
    dimension so no two vectors are ever perfectly orthogonal — this
    matches real embedders (which never produce a 0-similarity pair) and
    keeps FAISS's top-k search returning ``k`` results, not fewer.
    """

    def __init__(self, dim: int = 16) -> None:
        self._dim = dim

    @property
    def dim(self) -> int:
        return self._dim

    def embed_texts(self, texts: List[str], input_type: str = "passage") -> List[List[float]]:
        if input_type not in ("passage", "query"):
            raise ValueError(f"bad input_type {input_type!r}")
        return [self._vec(t) for t in texts]

    def embed_query(self, question: str) -> List[float]:
        return self._vec(question)

    def _vec(self, text: str) -> List[float]:
        v = [0.1] * self._dim  # small background so nothing is orthogonal
        for ch in text.lower():
            idx = ord(ch) % self._dim
            v[idx] += 1.0
        return v


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------
@pytest.fixture()
def tmp_data_dir():
    d = tempfile.mkdtemp(prefix="retrieval_test_")
    try:
        yield d
    finally:
        shutil.rmtree(d, ignore_errors=True)


@pytest.fixture()
def store(tmp_data_dir):
    return Store(data_dir=tmp_data_dir, embedder=FakeEmbedder(dim=16), index_cache_size=4)


# ---------------------------------------------------------------------------
# VectorStore — the FAISS wrapper
# ---------------------------------------------------------------------------
class TestVectorStore:
    def test_add_and_search_returns_ids_in_order(self, tmp_data_dir):
        vs = VectorStore(dim=4, index_path=os.path.join(tmp_data_dir, "x.index"))
        ids = vs.add([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]])
        assert ids == [0, 1, 2]
        assert vs.ntotal == 3

    def test_search_returns_most_similar_first(self):
        vs = VectorStore(dim=4)
        vs.add([
            [1.0, 0.0, 0.0, 0.0],  # similar to query
            [0.0, 0.0, 0.0, 1.0],  # orthogonal
            [0.9, 0.1, 0.0, 0.0],  # very similar to query
        ])
        hits = vs.search([0.95, 0.05, 0.0, 0.0], k=2)
        assert len(hits) == 2
        # The two vectors pointing the same way as the query should win.
        top_ids = {hits[0][0], hits[1][0]}
        assert top_ids == {0, 2}

    def test_search_on_empty_index_returns_empty(self):
        vs = VectorStore(dim=4)
        assert vs.search([1, 0, 0, 0], k=5) == []

    def test_search_k_larger_than_ntotal_returns_all(self):
        vs = VectorStore(dim=4)
        vs.add([[1, 0, 0, 0], [0, 1, 0, 0]])
        hits = vs.search([1, 0, 0, 0], k=10)
        assert len(hits) == 2

    def test_save_and_reload_roundtrip(self, tmp_data_dir):
        path = os.path.join(tmp_data_dir, "roundtrip.index")
        vs = VectorStore(dim=4)
        vs.add([[1, 0, 0, 0], [0, 1, 0, 0]])
        vs.save(path)
        assert os.path.exists(path)

        vs2 = VectorStore(dim=4, index_path=path)
        assert vs2.ntotal == 2
        hits = vs2.search([1, 0, 0, 0], k=1)
        assert hits[0][0] == 0

    def test_save_is_atomic_no_tmp_left(self, tmp_data_dir):
        path = os.path.join(tmp_data_dir, "atomic.index")
        vs = VectorStore(dim=4)
        vs.add([[1, 0, 0, 0]])
        vs.save(path)
        # No leftover .tmp files after a successful save.
        leftovers = [f for f in os.listdir(tmp_data_dir) if ".tmp." in f]
        assert leftovers == []

    def test_dim_mismatch_on_load_raises(self, tmp_data_dir):
        path = os.path.join(tmp_data_dir, "mismatch.index")
        vs = VectorStore(dim=4)
        vs.add([[1, 0, 0, 0]])
        vs.save(path)
        with pytest.raises(ValueError, match="dim"):
            VectorStore(dim=8, index_path=path)

    def test_wrong_shaped_vectors_raise(self):
        vs = VectorStore(dim=4)
        with pytest.raises(ValueError, match="shape"):
            vs.add([[1, 0, 0]])  # dim 3, expected 4


# ---------------------------------------------------------------------------
# Store — the high-level API Engineers B and C build on
# ---------------------------------------------------------------------------
class TestStoreUpsertQuery:
    def test_upsert_then_query_returns_relevant_chunks(self, store):
        store.upsert_doc(
            doc_id="d1",
            chunks=[
                {"text": "the cat sat on the mat", "source_locator": "p.1"},
                {"text": "the dog ran in the park", "source_locator": "p.2"},
                {"text": "contract termination clause section", "source_locator": "p.3"},
            ],
            source_type="page",
            title="test page",
        )
        hits = store.query("d1", question="contract termination", k=2)
        assert len(hits) == 2
        # The chunk about the contract must rank first.
        assert "contract" in hits[0]["text"].lower()
        assert hits[0]["source_locator"] == "p.3"
        # Each hit has all the fields the contract promises.
        assert set(hits[0].keys()) == {
            "chunk_id", "faiss_id", "text", "source_locator", "ordinal", "score"
        }

    def test_query_unknown_doc_raises_keyerror(self, store):
        with pytest.raises(KeyError, match="Unknown doc_id"):
            store.query("does-not-exist", question="anything")

    def test_query_empty_question_raises(self, store):
        store.upsert_doc(doc_id="d", chunks=[{"text": "hello"}])
        with pytest.raises(ValueError, match="non-empty"):
            store.query("d", question="   ")

    def test_upsert_empty_chunks_raises(self, store):
        with pytest.raises(ValueError, match="non-empty"):
            store.upsert_doc(doc_id="d", chunks=[])

    def test_upsert_empty_doc_id_raises(self, store):
        with pytest.raises(ValueError, match="non-empty"):
            store.upsert_doc(doc_id="", chunks=[{"text": "x"}])

    def test_upsert_chunk_with_empty_text_raises(self, store):
        with pytest.raises(ValueError, match="empty text"):
            store.upsert_doc(doc_id="d", chunks=[{"text": "ok"}, {"text": "   "}])

    def test_upsert_replace_overwrites_old_chunks(self, store):
        store.upsert_doc(
            doc_id="d",
            chunks=[{"text": "old chunk alpha"}, {"text": "old chunk beta"}],
            source_type="page",
        )
        # Overwrite with one new chunk.
        store.upsert_doc(
            doc_id="d",
            chunks=[{"text": "new chunk gamma"}],
            source_type="page",
            replace=True,
        )
        rec = store.get_doc("d")
        assert rec["chunk_count"] == 1
        # The old chunk must be gone — searching it returns nothing relevant.
        hits = store.query("d", question="alpha")
        assert all("gamma" in h["text"] for h in hits)

    def test_upsert_without_replace_keeps_both_raises_on_pk(self, store):
        store.upsert_doc(doc_id="d", chunks=[{"text": "first"}])
        # Without replace, re-inserting the same doc_id hits the PRIMARY KEY
        # constraint and raises — we don't silently merge.
        with pytest.raises(Exception):
            store.upsert_doc(doc_id="d", chunks=[{"text": "second"}], replace=False)


class TestStorePersistence:
    def test_index_survives_new_store_instance(self, tmp_data_dir):
        s1 = Store(data_dir=tmp_data_dir, embedder=FakeEmbedder(dim=16))
        s1.upsert_doc(
            doc_id="persist-1",
            chunks=[{"text": "persistent chunk about cats", "source_locator": "p.1"}],
        )
        # Drop the in-memory store and make a fresh one pointing at the same dir.
        s2 = Store(data_dir=tmp_data_dir, embedder=FakeEmbedder(dim=16))
        hits = s2.query("persist-1", question="cats")
        assert hits and "cats" in hits[0]["text"]


class TestStoreListingAndDeletion:
    def test_list_docs_returns_all(self, store):
        store.upsert_doc(doc_id="a", chunks=[{"text": "a"}], source_type="page", title="A")
        store.upsert_doc(doc_id="b", chunks=[{"text": "b"}], source_type="pdf", title="B")
        docs = store.list_docs()
        ids = {d["doc_id"] for d in docs}
        assert ids == {"a", "b"}

    def test_list_docs_filter_by_source_type(self, store):
        store.upsert_doc(doc_id="a", chunks=[{"text": "a"}], source_type="page")
        store.upsert_doc(doc_id="b", chunks=[{"text": "b"}], source_type="pdf")
        pdfs = store.list_docs(source_type="pdf")
        assert [d["doc_id"] for d in pdfs] == ["b"]

    def test_get_doc_returns_record_or_none(self, store):
        store.upsert_doc(
            doc_id="x", chunks=[{"text": "hi"}], source_type="page", title="X"
        )
        rec = store.get_doc("x")
        assert rec is not None
        assert rec["title"] == "X"
        assert rec["chunk_count"] == 1
        assert store.get_doc("nope") is None

    def test_delete_doc_removes_chunks_index_and_record(self, store, tmp_data_dir):
        store.upsert_doc(doc_id="del", chunks=[{"text": "bye"}, {"text": "bye2"}])
        index_path = store.get_doc("del")["faiss_index_path"]
        assert os.path.exists(index_path)
        assert store.delete_doc("del") is True
        assert store.get_doc("del") is None
        assert not os.path.exists(index_path)
        with pytest.raises(KeyError):
            store.query("del", question="bye")

    def test_delete_unknown_doc_returns_false(self, store):
        assert store.delete_doc("never-existed") is False

    def test_new_doc_id_is_unique(self):
        a = Store.new_doc_id()
        b = Store.new_doc_id()
        assert a != b
        assert a.startswith("doc-")


class TestStoreLRUCache:
    def test_index_cache_evicts_lru(self, store):
        # cache_size=4 in the fixture; load 5 distinct docs to force eviction.
        for i in range(5):
            store.upsert_doc(doc_id=f"doc{i}", chunks=[{"text": f"content {i}"}])
        for i in range(5):
            store.query(f"doc{i}", question="content")
        # The cache should never exceed its configured size.
        assert len(store._index_cache) <= store._index_cache_size


# ---------------------------------------------------------------------------
# Live test — only runs with a real NVIDIA_API_KEY. Skipped otherwise.
# ---------------------------------------------------------------------------
@pytest.mark.skipif(not os.getenv("NVIDIA_API_KEY"), reason="needs NVIDIA_API_KEY")
class TestLiveEmbedder:
    def test_embedder_returns_correct_dimension(self):
        emb = Embedder()
        v = emb.embed_texts(["hello world"], input_type="passage")[0]
        # nemotron-3.5-embed-8b emits 4096-dim vectors.
        assert len(v) == 4096

    def test_embed_query_returns_correct_dimension(self):
        emb = Embedder()
        v = emb.embed_query("what is the termination clause?")
        assert len(v) == 4096

    def test_bad_input_type_raises(self):
        emb = Embedder()
        with pytest.raises(ValueError, match="input_type"):
            emb.embed_texts(["x"], input_type="document")

    def test_live_store_end_to_end(self, tmp_data_dir):
        store = Store(data_dir=tmp_data_dir)  # real embedder
        store.upsert_doc(
            doc_id="live-1",
            chunks=[
                {"text": "This contract may be terminated by either party with 30 days notice.", "source_locator": "p.1"},
                {"text": "The recipe calls for two cups of flour and one egg.", "source_locator": "p.2"},
            ],
            source_type="pdf",
        )
        hits = store.query("live-1", question="how can the contract be ended?", k=1)
        assert hits
        assert "terminat" in hits[0]["text"].lower()
        store.delete_doc("live-1")
