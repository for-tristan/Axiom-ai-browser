"""AI Notes generator.

Takes a page (title + text) and returns structured study notes.
- Short pages are sent to the LLM directly.
- Long pages are indexed in the shared retrieval Store, and only the most
  relevant chunks are sent to the LLM.
"""
from __future__ import annotations

import logging
import os
import sys

_logger = logging.getLogger(__name__)

# Pages longer than this (in characters) go through retrieval.
LONG_PAGE_CHARS = 6000
TOP_K_PER_QUERY = 4
MAX_CONTEXT_CHARS = 9000

FAILURE_MARKER = "I couldn't generate an answer"

SYSTEM_PROMPT_NOTES = """You are the AI Notes assistant of Axiom, an AI-powered web browser.
Turn the page content you are given into clear, well-organized study notes.

Rules:
- Use ONLY the information in the provided content. Do not invent facts.
- Write in Markdown.
- Start with a one-line summary.
- Then use short headings and bullet points for the key ideas.
- Keep definitions, numbers, names and dates exactly as in the content.
- End with a short "Key takeaways" list (3 to 5 bullets).
- Reply in the same language as the content."""

# Queries used to pick the most useful chunks of a long page.
_RETRIEVAL_QUERIES = [
    "main idea and summary of the page",
    "key facts, definitions and important terms",
    "important numbers, dates and names",
    "conclusions and takeaways",
]


def _import_ai_chat():
    """Make services/ai_chat importable and return generate_answer."""
    here = os.path.dirname(os.path.abspath(__file__))
    ai_chat_dir = os.path.normpath(os.path.join(here, "..", "ai_chat"))
    if ai_chat_dir not in sys.path:
        sys.path.insert(0, ai_chat_dir)
    from answer_generator import generate_answer  # type: ignore # noqa: PLC0415
    return generate_answer


def _select_context(text: str, title: str, store) -> str:
    """Return the text to send to the LLM (whole page, or top chunks)."""
    cleaned = " ".join(text.split())
    if len(cleaned) <= LONG_PAGE_CHARS or store is None:
        return cleaned[:MAX_CONTEXT_CHARS]

    from routes_documents import _chunk_text  # type: ignore # noqa: PLC0415

    chunks = _chunk_text(cleaned, 1200, 200)
    doc_id = store.new_doc_id(prefix="notes")
    try:
        store.upsert_doc(
            doc_id=doc_id,
            chunks=chunks,
            source_type="notes",
            title=title or None,
            replace=True,
        )
        picked: dict[int, dict] = {}
        for q in _RETRIEVAL_QUERIES:
            for hit in store.query(doc_id, q, k=TOP_K_PER_QUERY):
                picked[hit["ordinal"]] = hit
    except Exception as exc:  # noqa: BLE001
        _logger.warning("Retrieval failed, falling back to page start: %s", exc)
        return cleaned[:MAX_CONTEXT_CHARS]
    finally:
        # The temporary index is not needed after selection.
        try:
            store.delete_doc(doc_id)
        except Exception:  # noqa: BLE001
            pass

    # Keep the original page order so the notes follow the page's flow.
    ordered = [picked[o]["text"] for o in sorted(picked)]
    return " ".join(ordered)[:MAX_CONTEXT_CHARS]


def generate_notes(title: str, url: str, text: str, store=None) -> str:
    """Generate Markdown notes. Raises RuntimeError if the LLM fails."""
    if not text or not text.strip():
        raise ValueError("text must be non-empty.")

    context = _select_context(text, title, store)
    generate_answer = _import_ai_chat()
    pages = [{"title": title or url or "Page", "url": url or "", "content": context}]
    answer = generate_answer(
        "Write study notes for this page.", pages, system_prompt=SYSTEM_PROMPT_NOTES
    )
    if not answer or answer.startswith(FAILURE_MARKER):
        raise RuntimeError("The AI could not generate notes right now.")
    return answer.strip()
