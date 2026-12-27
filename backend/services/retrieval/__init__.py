"""Shared retrieval layer for the Axiom backend.

This package is the single piece of new infrastructure backing every
retrieval-augmented-generation (RAG) feature in the chat: AI Notes,
PDF Chat, and any future feature that needs to "find the relevant chunks
of some indexed source and feed them to the LLM".

Public surface (the contract the feature engineers build against):

    from services.retrieval import Store

    store = Store(data_dir="backend/data/retrieval")
    store.upsert_doc(doc_id, chunks=[{"text": ..., "source_locator": ...}, ...])
    hits = store.query(doc_id, question="...", k=5)
    # -> [{"chunk_id", "text", "source_locator", "ordinal", "score"}, ...]
    store.delete_doc(doc_id)

Everything else in this package (embedder, vector_store) is an
implementation detail and is not part of the frozen interface.
"""
from .store import Store

__all__ = ["Store"]
