"""FastAPI router for AI-generated notes.

    POST /notes/generate  - generate notes from a page, optionally save them.

Saved notes use the same notes table as POST /notes (routes_notes.py),
so they show up in GET /notes next to the user's own notes.
"""
from __future__ import annotations

import os
import sys
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/notes", tags=["ai-notes"])


class GenerateNotesRequest(BaseModel):
    page_url: Optional[str] = Field(None, description="URL of the page.")
    page_title: Optional[str] = Field(None, description="Title of the page.")
    page_content: Optional[str] = Field(
        None, description="Page text from the webview. Used instead of fetching the URL."
    )
    save: bool = Field(False, description="Save the generated notes to the notes table.")


class GenerateNotesResponse(BaseModel):
    notes: str
    title: str
    saved_note_id: Optional[str] = None


def _services_dir() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", "services"))


def _load_generator():
    sd = _services_dir()
    for p in (sd, os.path.join(sd, "ai_notes")):
        if p not in sys.path:
            sys.path.insert(0, p)
    try:
        from dotenv import load_dotenv  # noqa: PLC0415
        load_dotenv(os.path.join(sd, "ai_chat", ".env"))
    except Exception:  # noqa: BLE001
        pass
    from notes_generator import generate_notes  # type: ignore # noqa: PLC0415
    return generate_notes


def _fetch_page_text(url: str) -> str:
    sd = _services_dir()
    p = os.path.join(sd, "web_extraction")
    if p not in sys.path:
        sys.path.insert(0, p)
    wsd = os.path.join(sd, "web_search")
    if wsd not in sys.path:
        sys.path.insert(0, wsd)
    try:
        from extraction_bridge import fetch_page_content  # type: ignore # noqa: PLC0415
        return fetch_page_content(url) or ""
    except Exception:  # noqa: BLE001
        return ""


@router.post("/generate", response_model=GenerateNotesResponse)
def generate(req: GenerateNotesRequest):
    text = req.page_content
    if not text and req.page_url:
        text = _fetch_page_text(req.page_url)
    if not text or not text.strip():
        raise HTTPException(
            status_code=400,
            detail="No page content. Send page_content or a fetchable page_url.",
        )

    title = req.page_title or req.page_url or "Notes"

    try:
        from routes_documents import _get_store  # type: ignore # noqa: PLC0415
        store = _get_store()
    except Exception:  # noqa: BLE001
        store = None  # retrieval unavailable: the generator falls back to the page start

    generate_notes = _load_generator()
    try:
        notes = generate_notes(title, req.page_url or "", text, store=store)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    saved_id = None
    if req.save:
        from routes_conversations import _get_repo  # type: ignore # noqa: PLC0415
        note = _get_repo().create_note(
            f"Notes: {title}"[:300], notes,
            source_url=req.page_url, source_title=req.page_title,
        )
        saved_id = note["id"]

    return GenerateNotesResponse(notes=notes, title=title, saved_note_id=saved_id)
