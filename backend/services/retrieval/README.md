# Shared Retrieval Layer (Engineer A)

This package is the persistent retrieval layer that every RAG feature in the
Axiom chat builds on. It is the **only** new infrastructure introduced for the
AI Notes and PDF Chat features; both of those features import this package
and add their own parsing + HTTP routes on top.

## What it does

Turns "index some chunks, then find the most relevant ones for a question"
into two calls:

```python
from services.retrieval import Store

store = Store(data_dir="backend/data/retrieval")

# Index a document's chunks once.
store.upsert_doc(
    doc_id="pdf-abc-123",                 # your caller-chosen id
    chunks=[
        {"text": "...", "source_locator": "p. 12"},   # locator is opaque to us
        {"text": "...", "source_locator": "p. 13"},
    ],
    source_type="pdf",                    # "pdf" | "page" | "notes" | ...
    title="contract.pdf",                 # optional, shown in list_docs
    source_url_or_filename="contract.pdf",# optional
    replace=True,                         # overwrite if doc_id exists (default)
)

# Retrieve the top-k chunks for a question, any time later.
hits = store.query("pdf-abc-123", question="termination clause", k=5)
# -> [{"chunk_id", "faiss_id", "text", "source_locator", "ordinal", "score"}, ...]
# sorted by descending relevance (cosine similarity).

# Manage documents.
store.list_docs()                  # all docs, newest first
store.list_docs(source_type="pdf")  # filter by source type
store.get_doc(doc_id)               # one record, or None
store.delete_doc(doc_id)            # removes doc + chunks + FAISS index file
Store.new_doc_id()                  # -> "doc-<16 hex chars>"
```

## Why FAISS + SQLite and not a managed vector DB

- The team already pays for NVIDIA embeddings; the storage layer should not
  add a second paid dependency or a separate process to run.
- One FAISS file per document keeps documents independent: deleting one
  document removes one file + a few SQLite rows, no index-wide recompaction.
- SQLite is in Python's stdlib, zero new infra, fast enough for the volumes
  here (hundreds to low-thousands of chunks per document).
- The repo `.gitignore` already ignores `*.sqlite`, `*.db`, so the data
  directory never leaks into git.

## Dependencies

See `requirements.txt` — `faiss-cpu` and `numpy`. Embeddings come from the
existing `NvidiaEmbedding` wrapper in `backend/retrieval/embedding_bench/`,
reused (not duplicated) via a sys.path shim. The `openai` SDK is only loaded
lazily when a real `Embedder` is constructed, so offline tests using a fake
embedder don't need it.

## Where the data lives

`data_dir` (default `backend/data/retrieval`) contains:
- `retrieval.sqlite` — the documents + chunks metadata tables.
- `indexes/<doc_id>.index` — one FAISS file per document.

Both are gitignored. Point `data_dir` at a mounted volume if you move to a
shared server — no code change needed.

## Tests

```bash
cd backend && python -m pytest services/retrieval/test_retrieval.py -v
```

24 tests run offline with a deterministic fake embedder. 4 live tests run
only when `NVIDIA_API_KEY` is set.
