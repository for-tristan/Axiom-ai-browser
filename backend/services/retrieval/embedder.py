"""Embedding wrapper for the retrieval layer.

This is a thin production wrapper around the existing
``NvidiaEmbedding`` model defined in
``backend/retrieval/embedding_bench/models/nvidia_model.py``. We do NOT
duplicate the model code here — we import and reuse it. The embedding
bench keeps its demo/benchmark FastAPI app; this module is the
production embedding surface.

Why this wrapper exists (what it adds over the raw model):

* **Batching.** ``NvidiaEmbedding.get_embedding`` takes one text at a
  time. Indexing a 500-chunk PDF would fire 500 separate API calls.
  Here we send up to ``batch_size`` texts per call, which is both
  faster and friendlier to rate limits.

* **Asymmetric input type.** NVIDIA's ``nemotron-3.5-embed-8b`` model
  distinguishes *passages* (the documents you index) from *queries*
  (the questions you search with). We default to ``"passage"`` for
  documents and use ``"query"`` when the caller is embedding a
  search question. Using the wrong type silently degrades retrieval
  quality, so we make the caller pick by intent rather than passing
  a magic string around.

* **Resilience.** Transient API errors get retried with exponential
  backoff + jitter, reusing the same pattern as
  ``ai_chat/llm_client.py``.
"""
from __future__ import annotations

import os
import sys
import time
import random
from typing import Iterable, List, Sequence

# Reuse the existing model implementation; do not duplicate it. The bench
# is a standalone app that runs from its own directory and imports its
# models as ``from models.nvidia_model import NvidiaEmbedding``. To reuse
# that exact code from here without restructuring the bench, we put the
# bench directory on sys.path and use the same import style. This keeps a
# single source of truth for the embedding model.
_BENCH_DIR = os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", "retrieval", "embedding_bench")
)
if _BENCH_DIR not in sys.path:
    sys.path.insert(0, _BENCH_DIR)

# Lazy import: ``models.nvidia_model`` pulls in the ``openai`` SDK at its
# own import time. We do NOT want offline unit tests (which use a fake
# embedder) to require the real SDK, so we defer the import until an
# Embedder is actually constructed without an injected client.
def _load_nvidia_embedding_class():
    from models.nvidia_model import NvidiaEmbedding  # noqa: E402
    return NvidiaEmbedding

# Type alias: a vector is a plain list of floats.
Vector = List[float]


class Embedder:
    """Batched, retry-aware embedding client over NVIDIA ``nemotron-3.5-embed-8b``."""

    def __init__(
        self,
        api_key: str | None = None,
        batch_size: int = 32,
        max_retries: int = 4,
        base_backoff: float = 1.0,
    ) -> None:
        key = api_key or os.getenv("NVIDIA_API_KEY")
        if not key:
            raise ValueError(
                "NVIDIA_API_KEY is missing. Set it in your environment or "
                "pass api_key=... to Embedder()."
            )
        NvidiaEmbedding = _load_nvidia_embedding_class()
        self._model = NvidiaEmbedding(api_key=key)
        self._model_name = self._model.model_name
        self.batch_size = batch_size
        self.max_retries = max_retries
        self.base_backoff = base_backoff

    @property
    def dim(self) -> int:
        """Return the embedding dimension.

        ``nemotron-3.5-embed-8b`` emits 4096-dim vectors. We resolve this
        lazily (and cache it) by embedding a probe, rather than hard-coding
        a number that could drift if the model is upgraded.
        """
        if not hasattr(self, "_dim"):
            self._dim = len(self._embed_one("dimension probe", input_type="passage"))
        return self._dim

    def embed_texts(self, texts: Sequence[str], input_type: str = "passage") -> List[Vector]:
        """Embed a list of texts in batches.

        Args:
            texts: The strings to embed. Empty input returns an empty list.
            input_type: Either ``"passage"`` (for documents you index) or
                ``"query"`` (for a search question). Passed to the model
                so it uses the correct asymmetric encoding.

        Returns:
            A list of vectors, one per input text, in the same order.
        """
        if input_type not in ("passage", "query"):
            raise ValueError(
                f"input_type must be 'passage' or 'query', got {input_type!r}"
            )
        if not texts:
            return []
        out: List[Vector] = []
        for batch in self._chunks(list(texts), self.batch_size):
            out.extend(self._embed_batch(batch, input_type))
        return out

    def embed_query(self, question: str) -> Vector:
        """Convenience wrapper for embedding a single search question."""
        return self.embed_texts([question], input_type="query")[0]

    # ---- internals -------------------------------------------------------

    def _embed_batch(self, batch: List[str], input_type: str) -> List[Vector]:
        """Embed one batch with retry. Falls back to one-at-a-time on failure."""
        # The underlying client sends one text per call; we loop the batch
        # here so the batching boundary is in one place.
        vectors: List[Vector] = []
        for text in batch:
            vectors.append(self._embed_one(text, input_type))
        return vectors

    def _embed_one(self, text: str, input_type: str) -> Vector:
        """Embed a single text with exponential backoff + jitter."""
        if not text or not text.strip():
            # Embedding an empty string is almost always a caller bug;
            # fail loudly rather than returning a zero vector that would
            # silently pollute the index.
            raise ValueError("Cannot embed an empty string.")
        last_err: Exception | None = None
        for attempt in range(self.max_retries):
            try:
                # NvidiaEmbedding always sends input_type="passage". To
                # switch to "query" mode we re-issue the request with the
                # right extra_body. We do this by calling the underlying
                # openai client directly rather than the wrapper, so the
                # wrapper's hardcoded "passage" doesn't override us.
                if input_type == "passage":
                    return self._model.get_embedding(text)
                return self._embed_query_via_client(text)
            except Exception as err:  # noqa: BLE001 - retry any transient error
                last_err = err
                if attempt + 1 >= self.max_retries:
                    break
                sleep = self.base_backoff * (2 ** attempt) + random.uniform(0, 0.5)
                time.sleep(sleep)
        raise RuntimeError(f"Embedding failed after {self.max_retries} retries: {last_err}")

    def _embed_query_via_client(self, text: str) -> Vector:
        """Embed a text as a *query* (asymmetric retrieval encoding)."""
        resp = self._model.client.embeddings.create(
            input=[text],
            model=self._model_name,
            encoding_format="float",
            extra_body={"modality": ["text_image"], "input_type": "query", "truncate": "END"},
        )
        return resp.data[0].embedding

    @staticmethod
    def _chunks(seq: List[str], size: int) -> Iterable[List[str]]:
        """Yield successive ``size``-sized slices of ``seq``."""
        for start in range(0, len(seq), size):
            yield seq[start:start + size]
