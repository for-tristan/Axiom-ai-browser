"""NVIDIA embedding model client for the retrieval layer.

This is the production embedding model for the retrieval layer. It was
originally defined in ``backend/retrieval/embedding_bench/models/`` as
part of the multi-model embedding benchmark. The benchmark was a
standalone research/demo tool that has been removed from the codebase;
this file preserves the one model the production retrieval layer needs,
so there is exactly one source of truth.

Model: ``nvidia/nemotron-3.5-embed-8b`` — verified against NVIDIA's
build.nvidia.com catalog (a real, currently-listed embedding model).
It emits 4096-dimensional, L2-normalized vectors.

API parameters (verified against the model card at
https://build.nvidia.com/nvidia/nemotron-3_5-embed-8b):

* ``modality`` must be a **string** (``"text"`` for text input), NOT a
  list. The old bench code passed ``["text_image"]``, which the API does
  not document for text embedding; corrected here.
* ``input_type`` selects the asymmetric encoding: ``"passage"`` for the
  documents you index, ``"query"`` for a search question. Using the
  wrong type silently degrades retrieval quality.
* ``truncate`` = ``"END"`` truncates overlong input from the tail.
"""
from openai import OpenAI


class NvidiaEmbedding:
    def __init__(self, api_key: str):
        self.client = OpenAI(
            base_url="https://integrate.api.nvidia.com/v1",
            api_key=api_key,
        )
        self.model_name = "nvidia/nemotron-3.5-embed-8b"

    def get_embedding(self, text: str, input_type: str = "passage"):
        """Embed ``text`` and return the embedding vector.

        Args:
            text: The string to embed.
            input_type: ``"passage"`` for documents to index, or
                ``"query"`` for a search question. Passed straight to the
                model so it uses the correct asymmetric encoding.
        """
        response = self.client.embeddings.create(
            input=[text],
            model=self.model_name,
            encoding_format="float",
            extra_body={
                "modality": "text",
                "input_type": input_type,
                "truncate": "END",
            },
        )
        return response.data[0].embedding
