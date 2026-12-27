"""FastAPI router for upload/explanation history.

Two read-mostly histories the user can browse, ChatGPT-style:

  /pdf-uploads      — every PDF the user has uploaded for chat.
                      Each record links (via id, which equals the
                      retrieval doc_id) to the indexed text in the
                      retrieval layer, so the user can re-open a PDF
                      for Q&A without re-uploading.

  /page-explanations — every time the user asked "explain this page",
                      we keep the page + the AI's explanation. The
                      page text may also be indexed (doc_id links to
                      the retrieval layer) for later Q&A.

The actual *upload + index + chat* flow lives in the chat/documents
routes; this route only records the history and lets the user list /
delete entries. Recording happens from the documents route when a PDF
is indexed, so the frontend does a single upload call.

    GET    /pdf-uploads                          — list uploads
    GET    /pdf-uploads/{id}                     — (via list)
    DELETE /pdf-uploads/{id}                     — remove the record
    GET    /page-explanations                    — list explanations
    DELETE /page-explanations/{id}               — remove the record
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(tags=["history"])


def _get_repo():
    from routes_conversations import _get_repo as _shared  # type: ignore # noqa: PLC0415
    return _shared()


# ── Models ───────────────────────────────────────────────────────────
class PdfUploadOut(BaseModel):
    id: str
    filename: str
    title: Optional[str] = None
    page_count: Optional[int] = None
    chunk_count: int
    file_size_bytes: Optional[int] = None
    created_at: int


class PageExplanationOut(BaseModel):
    id: str
    page_url: str
    page_title: Optional[str] = None
    question: str
    explanation: str
    doc_id: Optional[str] = None
    created_at: int


# ── PDF uploads ──────────────────────────────────────────────────────
@router.get("/pdf-uploads", response_model=list[PdfUploadOut])
def list_pdf_uploads():
    return [PdfUploadOut(**u) for u in _get_repo().list_pdf_uploads()]


@router.delete("/pdf-uploads/{upload_id}")
def delete_pdf_upload(upload_id: str):
    ok = _get_repo().delete_pdf_upload(upload_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Upload not found.")
    return {"deleted": True, "id": upload_id}


# ── Page explanations ────────────────────────────────────────────────
@router.get("/page-explanations", response_model=list[PageExplanationOut])
def list_page_explanations():
    return [PageExplanationOut(**e) for e in _get_repo().list_page_explanations()]


@router.delete("/page-explanations/{explanation_id}")
def delete_page_explanation(explanation_id: str):
    ok = _get_repo().delete_page_explanation(explanation_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Explanation not found.")
    return {"deleted": True, "id": explanation_id}
