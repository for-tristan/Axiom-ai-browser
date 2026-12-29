"""Run from the backend folder:  python test_embed.py"""
import os
from pathlib import Path

from dotenv import load_dotenv
from openai import OpenAI

here = Path(__file__).resolve().parent
for env_file in [here.parent / ".env", *here.rglob(".env")]:
    load_dotenv(env_file)

key = os.getenv("NVIDIA_API_KEY")
if not key:
    raise SystemExit("NVIDIA_API_KEY was not found in any .env file")

client = OpenAI(base_url="https://integrate.api.nvidia.com/v1", api_key=key,
                timeout=30, max_retries=0)

MODELS = [
    "nvidia/llama-nemotron-embed-1b-v2",
    "nvidia/llama-3.2-nv-embedqa-1b-v2",
    "nvidia/nv-embedqa-e5-v5",
    "nvidia/nemotron-3-embed-1b",
    "baai/bge-m3",
]

for name in MODELS:
    for extra in ({"input_type": "passage", "truncate": "END"}, {}):
        try:
            reply = client.embeddings.create(
                input=["Hello from Axiom"], model=name,
                encoding_format="float", extra_body=extra,
            )
            print("OK    ", name, len(reply.data[0].embedding), extra)
            break
        except Exception as error:
            problem = str(error)[:150]
    else:
        print("FAILED", name, problem)