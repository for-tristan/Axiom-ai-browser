"""Answer generation via the NVIDIA NIM API.

BUG-03 fix: the LLM client is now instantiated lazily on first use instead of
at module import time. Previously `llm = LLMClient()` ran at import, and
LLMClient.__init__ raises ValueError if NVIDIA_API_KEY is missing — so the
whole module failed to import. The importlib fallback in pipeline.py then
silently swallowed that ImportError, leaving "answer generation unavailable"
with no clue why.

With lazy init, the import always succeeds. The error (missing key, network
down) only surfaces when an answer is actually requested, and is caught
with a clear fallback message + logged traceback.
"""
import logging

from llm_client import LLMClient, LLMServiceError
from prompts import SYSTEM_PROMPT_SOURCES, SYSTEM_PROMPT_CHAT
from context_builder import build_context
from citations import extract_citations

_logger = logging.getLogger(__name__)

# Shared LLM client — created once on first use, not at import time.
# This avoids crashing the module import when NVIDIA_API_KEY is missing.
_llm: "LLMClient | None" = None


def _get_llm() -> "LLMClient":
    """Return the shared LLMClient, initializing it lazily on first call."""
    global _llm
    if _llm is None:
        _llm = LLMClient()  # raises ValueError with a clear message if key missing
    return _llm


def _build_messages(question, pages, system_prompt=None):
    """Build the messages list: system prompt + sources + user question."""
    if system_prompt is None:
        system_prompt = SYSTEM_PROMPT_SOURCES
    context = build_context(pages) if pages else ""
    user_content = f"Sources:\n{context}\n\nQuestion: {question}" if context else question
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_content},
    ]


def generate_answer(question, pages, system_prompt=None):
    """Generate the full answer text from the LLM.

    Returns a friendly fallback string if the LLM call fails (missing key,
    service busy, network error) instead of raising.
    """
    messages = _build_messages(question, pages, system_prompt)
    try:
        result = _get_llm().chat(messages)
    except (ValueError, LLMServiceError) as exc:
        _logger.error("LLM call failed: %s", exc)
        return "I couldn't generate an answer at this time. Please try again."
    if result is None:
        return "I couldn't generate an answer at this time. Please try again."
    return result


def answer_with_citations(question, pages, system_prompt=None):
    """Generate an answer with extracted citations."""
    answer = generate_answer(question, pages, system_prompt)
    if not answer:
        answer = "I couldn't generate an answer at this time. Please try again."
    return {
        "answer": answer,
        "citations": extract_citations(answer, pages) if pages else [],
    }


def answer_chat(question):
    """AI Chat mode — direct LLM answer, no sources, no citations.

    Like ChatGPT: the LLM uses its own knowledge to answer.
    """
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT_CHAT},
        {"role": "user", "content": question},
    ]
    try:
        result = _get_llm().chat(messages)
    except (ValueError, LLMServiceError) as exc:
        _logger.error("LLM chat call failed: %s", exc)
        return "I couldn't generate an answer at this time. Please try again."
    if result is None:
        return "I couldn't generate an answer at this time. Please try again."
    return result
