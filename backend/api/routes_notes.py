"""FastAPI router for saved notes.

Notes are user-authored markdown the user saves from the browser
(highlights, takeaways, summaries they write). They are distinct from
chat history: a note is a deliberate, editable artifact; a chat
message is a turn in a conversation.

    POST   /notes            — create a note
    GET    /notes            — list notes (most recently edited first)
    GET    /notes/{id}       — read one note
    PATCH  /notes/{id}       — edit a note's title and/or body
    DELETE /notes/{id}       — delete a note
"""
from __future__ import annotations

import os
import sys
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/notes", tags=["notes"])


def _get_repo():
    """Lazy-load the Repository (shared across the history routes)."""
    from routes_conversations import _get_repo as _shared  # type: ignore # noqa: PLC0415
    return _shared()


# ── Models ───────────────────────────────────────────────────────────
class CreateNoteRequest(BaseModel):
    title: str = Field(..., max_length=300)
    body: str = Field(...)
    source_url: Optional[str] = Field(None, description="Page the note was taken from.")
    source_title: Optional[str] = None


class UpdateNoteRequest(BaseModel):
    title: Optional[str] = Field(None, max_length=300)
    body: Optional[str] = None


class NoteOut(BaseModel):
    id: str
    title: str
    body: str
    source_url: Optional[str] = None
    source_title: Optional[str] = None
    created_at: int
    updated_at: int


# ── Routes ───────────────────────────────────────────────────────────
@router.post("", response_model=NoteOut)
@router.post("/", response_model=NoteOut, include_in_schema=False)
def create_note(req: CreateNoteRequest):
    if not req.body.strip():
        raise HTTPException(status_code=400, detail="body must be non-empty.")
    return NoteOut(**_get_repo().create_note(
        req.title, req.body,
        source_url=req.source_url, source_title=req.source_title,
    ))


@router.get("", response_model=list[NoteOut])
@router.get("/", response_model=list[NoteOut], include_in_schema=False)
def list_notes():
    return [NoteOut(**n) for n in _get_repo().list_notes()]


@router.get("/{note_id}", response_model=NoteOut)
def get_note(note_id: str):
    note = _get_repo().get_note(note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found.")
    return NoteOut(**note)


@router.patch("/{note_id}", response_model=NoteOut)
def update_note(note_id: str, req: UpdateNoteRequest):
    repo = _get_repo()
    ok = repo.update_note(note_id, title=req.title, body=req.body)
    if not ok:
        raise HTTPException(status_code=404, detail="Note not found.")
    return NoteOut(**repo.get_note(note_id))


@router.delete("/{note_id}")
def delete_note(note_id: str):
    ok = _get_repo().delete_note(note_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Note not found.")
    return {"deleted": True, "id": note_id}
