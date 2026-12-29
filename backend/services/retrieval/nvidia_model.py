"""Embedding model for the retrieval layer, running locally with fastembed.

NVIDIA's hosted embedding models stopped responding, so text is embedded on
this machine. The class name is kept so the rest of the code does not change.
The model is multilingual (Arabic and English) and is downloaded on first use.
"""
from functools import lru_cache

from fastembed import TextEmbedding

MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"


@lru_cache(maxsize=1)
def _load_model() -> TextEmbedding:
    return TextEmbedding(model_name=MODEL_NAME)


class NvidiaEmbedding:
    def __init__(self, api_key: str = ""):
        self.model_name = MODEL_NAME

    def get_embedding(self, text: str, input_type: str = "passage"):
        """Embed ``text`` and return the embedding vector."""
        vector = next(iter(_load_model().embed([text])))
        return vector.tolist()