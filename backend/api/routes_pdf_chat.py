"""FastAPI router for PDF Chat.

    POST /pdf/upload          - upload a PDF (multipart "file"); it is read,
                                split by page, indexed, and recorded in history.
    POST /pdf/{doc_id}/ask    - ask a question about an uploaded PDF.

Answers come only from the PDF and cite the page numbers.
"""
from __future__ import annotations

import os
import sys
from typing import Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

router = APIRouter(prefix="/pdf", tags=["pdf-chat"])

MAX_PDF_BYTES = 25 * 1024 * 1024


class UploadResponse(BaseModel):
    doc_id: str
    filename: str
    page_count: int
    chunk_count: int
    upload_id: Optional[str] = None


class AskRequest(BaseModel):
    question: str = Field(..., description="Question about the PDF.")
    k: int = Field(5, ge=1, le=10, description="How many passages to retrieve.")


class PdfCitation(BaseModel):
    number: int
    page: Optional[int] = None
    title: str


class PdfSource(BaseModel):
    number: int
    page: Optional[int] = None
    text: str


class AskResponse(BaseModel):
    doc_id: str
    answer: str
    citations: list[PdfCitation]
    sources: list[PdfSource]


class TextResponse(BaseModel):
    """Plain extracted text of a PDF, with no indexing/retrieval. Used by the
    browser's in-app PDF viewer so the AI can read a dropped/opened PDF "like a
    normal page" (getPageContent) without the user having to upload it for
    Q&A. The text is the pages joined with a "Page N" header per page so the
    model can still tell pages apart if it wants to cite them."""
    filename: str
    page_count: int
    text: str
    char_count: int


def _services_dir() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", "services"))


def _load_pdf_chat():
    sd = _services_dir()
    for p in (sd, os.path.join(sd, "pdf_chat")):
        if p not in sys.path:
            sys.path.insert(0, p)
    try:
        from dotenv import load_dotenv  # noqa: PLC0415
        load_dotenv(os.path.join(sd, "ai_chat", ".env"))
    except Exception:  # noqa: BLE001
        pass
    import pdf_chat  # type: ignore # noqa: PLC0415
    return pdf_chat


@router.post("/upload", response_model=UploadResponse)
async def upload_pdf(file: UploadFile = File(...)):
    data = await file.read()
    if len(data) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="PDF is larger than 25 MB.")
    pc = _load_pdf_chat()
    filename = file.filename or "document.pdf"
    try:
        pages = pc.extract_pages(data)
        total_pages = pc.page_count(data)
    except RuntimeError as exc:
        # Raised by pdf_chat when pymupdf is missing — surface the install
        # hint so the user knows exactly what to install, instead of a
        # bare 500. Status 500 because it's a server setup problem, not bad
        # input.
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not pages:
        raise HTTPException(
            status_code=400,
            detail="No text found in this PDF (it may be a scanned image).",
        )
    chunks = pc.build_chunks(pages)

    from routes_documents import _get_store  # type: ignore # noqa: PLC0415
    store = _get_store()
    doc_id = store.new_doc_id(prefix="pdf")
    try:
        store.upsert_doc(
            doc_id=doc_id, chunks=chunks, source_type="pdf",
            title=filename, source_url_or_filename=filename, replace=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=f"Indexing failed: {exc}") from exc

    upload_id = None
    try:
        from routes_conversations import _get_repo  # type: ignore # noqa: PLC0415
        rec = _get_repo().record_pdf_upload(
            doc_id, filename, title=filename, page_count=total_pages,
            chunk_count=len(chunks), file_size_bytes=len(data),
        )
        upload_id = rec["id"]
    except Exception:  # noqa: BLE001
        pass  # history is a bonus; the PDF is already indexed and usable

    return UploadResponse(
        doc_id=doc_id, filename=filename, page_count=total_pages,
        chunk_count=len(chunks), upload_id=upload_id,
    )


@router.post("/{doc_id}/ask", response_model=AskResponse)
def ask_pdf(doc_id: str, req: AskRequest):
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="question must be non-empty.")
    pc = _load_pdf_chat()
    from routes_documents import _get_store  # type: ignore # noqa: PLC0415
    store = _get_store()
    rec = store.get_doc(doc_id)
    if rec is None or rec.get("source_type") != "pdf":
        raise HTTPException(status_code=404, detail=f"Unknown PDF: {doc_id!r}")
    try:
        hits = store.query(doc_id, req.question, k=req.k)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=f"Retrieval failed: {exc}") from exc
    # Show the model the passages in page order, so [1], [2] read naturally.
    hits = sorted(hits, key=lambda h: h.get("ordinal", 0))
    result = pc.answer_pdf_question(
        req.question, rec.get("title") or rec.get("source_url_or_filename") or "PDF", hits
    )
    return AskResponse(doc_id=doc_id, **result)


@router.post("/text", response_model=TextResponse)
async def pdf_text(file: UploadFile = File(...)):
    """Extract the plain text of a PDF without indexing it.

    Unlike /pdf/upload (which indexes the PDF for retrieval-based Q&A), this
    just returns the concatenated page text. The browser's in-app PDF viewer
    calls this so the AI can read a dropped/opened PDF the same way it reads a
    normal web page (via the getPageContent prop) — no upload/index step, the
    PDF is treated like any other "current page" the user is on.
    """
    data = await file.read()
    if len(data) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="PDF is larger than 25 MB.")
    pc = _load_pdf_chat()
    filename = file.filename or "document.pdf"
    try:
        pages = pc.extract_pages(data)
        total_pages = pc.page_count(data)
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not pages:
        # A scanned/image-only PDF has no extractable text. Return empty so
        # the AI falls back to its general behavior instead of erroring.
        return TextResponse(filename=filename, page_count=total_pages, text="", char_count=0)
    # Join pages with a "Page N" header so the model can still tell pages
    # apart (and cite "page N") if it wants to, mirroring how /pdf/ask cites.
    text = "\n\n".join(f"Page {p['page']}\n{p['text']}" for p in pages)
    return TextResponse(filename=filename, page_count=total_pages, text=text, char_count=len(text))
