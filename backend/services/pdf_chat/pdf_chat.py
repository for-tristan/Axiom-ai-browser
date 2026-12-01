"""PDF Chat: read a PDF, index it page by page, answer questions from it.

Flow:
    extract_pages(pdf_bytes)  -> [{"page": 1, "text": "..."}, ...]
    build_chunks(pages)       -> chunks with source_locator "p. N"
    (the route indexes the chunks in the shared retrieval Store)
    answer_pdf_question(...)  -> answer + citations that point to PDF pages
"""
from __future__ import annotations

import os
import re
import sys

MAX_CONTEXT_CHARS_PER_CHUNK = 1500

_PYTHON_MULTIPART_HINT = (
    "install both with:  pip install pymupdf python-multipart  "
    "(or: pip install -r backend/requirements.txt)"
)


def _import_pymupdf():
    """Import pymupdf (PyMuPDF) with an actionable error if it's missing.

    Without this, a missing pymupdf surfaces as a bare ``ModuleNotFoundError``
    that FastAPI turns into a 500, with no hint that the user just needs to
    ``pip install pymupdf``. PyMuPDF publishes its module as ``pymupdf``
    (modern) and, on older wheels, ``fitz`` — try both.
    """
    try:
        import pymupdf  # type: ignore  # noqa: PLC0415
        return pymupdf
    except ModuleNotFoundError as exc:  # noqa: PERF203
        try:
            import fitz as pymupdf  # type: ignore  # noqa: PLC0415
            return pymupdf
        except ModuleNotFoundError:
            raise RuntimeError(
                "PDF Chat needs the 'pymupdf' package (PyMuPDF) to read PDFs, "
                "and FastAPI needs 'python-multipart' to accept file uploads. "
                f"{_PYTHON_MULTIPART_HINT}"
            ) from exc

SYSTEM_PROMPT_PDF = """You are the PDF Chat assistant of Axiom, an AI-powered web browser.

You will receive excerpts from one PDF document, each labeled [1], [2], etc. Each label shows the PDF page it came from.

Rules:
1. Answer ONLY using the information in the excerpts.
2. If the excerpts do not contain the answer, say clearly that you could not find it in the PDF. Do not guess or invent information.
3. After each claim, cite the excerpt number in square brackets, for example [1] or [2][3].
4. Be clear, accurate, and concise.
5. Reply in the same language the user used in the question.
"""


def extract_pages(pdf_bytes: bytes) -> list[dict]:
    """Return [{"page": n, "text": str}] for every page that has text (n starts at 1)."""
    pymupdf = _import_pymupdf()

    if not pdf_bytes:
        raise ValueError("The file is empty.")
    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ValueError("This file is not a readable PDF.") from exc
    try:
        if doc.needs_pass:
            raise ValueError("This PDF is password protected.")
        pages = []
        for i, page in enumerate(doc, start=1):
            text = " ".join((page.get_text("text") or "").split())
            if text:
                pages.append({"page": i, "text": text})
        return pages
    finally:
        doc.close()


def page_count(pdf_bytes: bytes) -> int:
    pymupdf = _import_pymupdf()

    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        return doc.page_count
    finally:
        doc.close()


def _split_long(text: str, size: int, overlap: int) -> list[str]:
    if len(text) <= size:
        return [text]
    out, start = [], 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            for sep in (". ", "? ", "! "):
                last = text.rfind(sep, start + size // 2, end)
                if last != -1:
                    end = last + len(sep)
                    break
        piece = text[start:end].strip()
        if piece:
            out.append(piece)
        if end >= len(text):
            break
        nxt = end - overlap
        start = nxt if nxt > start else end
    return out


def build_chunks(pages: list[dict], size: int = 1200, overlap: int = 150) -> list[dict]:
    """Page-aware chunks: a chunk never mixes two pages, so "p. N" is always right."""
    chunks = []
    for p in pages:
        for piece in _split_long(p["text"], size, overlap):
            chunks.append({"text": piece, "source_locator": f"p. {p['page']}"})
    return chunks


def _page_number(locator) -> int | None:
    m = re.search(r"\d+", locator or "")
    return int(m.group()) if m else None


def _import_ai_chat():
    here = os.path.dirname(os.path.abspath(__file__))
    d = os.path.normpath(os.path.join(here, "..", "ai_chat"))
    if d not in sys.path:
        sys.path.insert(0, d)
    from answer_generator import answer_with_citations  # type: ignore # noqa: PLC0415
    return answer_with_citations


def answer_pdf_question(question: str, filename: str, hits: list[dict]) -> dict:
    """Ask the LLM using retrieved chunks. Returns answer, citations, sources.

    citations: [{"number", "page", "title"}] (only the numbers the model used)
    sources:   [{"number", "page", "text"}]  (everything that was sent)
    """
    if not hits:
        return {
            "answer": "I couldn't find anything relevant in this PDF.",
            "citations": [], "sources": [],
        }
    pages = []
    for h in hits:
        loc = h.get("source_locator") or ""
        pages.append({
            "title": f"{filename}, {loc}" if loc else filename,
            "url": "",
            "content": (h.get("text") or "")[:MAX_CONTEXT_CHARS_PER_CHUNK],
        })
    answer_with_citations = _import_ai_chat()
    result = answer_with_citations(question, pages, system_prompt=SYSTEM_PROMPT_PDF)
    citations = [
        {"number": c["number"], "page": _page_number(hits[c["number"] - 1].get("source_locator")),
         "title": c["title"]}
        for c in result.get("citations", [])
    ]
    sources = [
        {"number": i, "page": _page_number(h.get("source_locator")), "text": pages[i - 1]["content"]}
        for i, h in enumerate(hits, start=1)
    ]
    return {"answer": result.get("answer", ""), "citations": citations, "sources": sources}
