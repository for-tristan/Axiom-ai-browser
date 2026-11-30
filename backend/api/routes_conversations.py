"""FastAPI router for chat conversation history (ChatGPT-style).

The chat itself is still answered by the /chat endpoint (routes_chat.py);
this route persists the conversation so the user can revisit past chats,
rename them, and delete them — the same history sidebar ChatGPT has.

    POST   /conversations                       — create a new chat
    GET    /conversations                       — list chats (newest first)
    GET    /conversations/{id}                  — one chat + its messages
    PATCH  /conversations/{id}                  — rename a chat
    DELETE /conversations/{id}                  — delete a chat (+ messages)
    POST   /conversations/{id}/messages         — append a message to a chat

The backend owns the conversation records; the frontend keeps an
``activeConversationId`` and calls these endpoints to load/save. We do
NOT silently persist every /chat call here — the frontend decides which
calls belong to a saved conversation and posts messages explicitly.
That keeps /chat's contract unchanged (it's still stateless) and makes
"ephemeral draft" chats possible.
"""
from __future__ import annotations

import os
import sys
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/conversations", tags=["conversations"])

_repo = None
_repo_ready = False


def _get_repo():
    """Lazy-load the Repository over the migrated SQLite DB.

    Uses the shared repo-root-anchored path from db_config so the DB
    lands in the same place regardless of the launch working directory.
    Migrations are run on first call if needed (startup also runs them,
    but this guards against a fresh import outside the server).
    """
    global _repo, _repo_ready
    if _repo is not None:
        return _repo
    if not _repo_ready:
        from db_config import APP_DB_PATH  # type: ignore # noqa: PLC0415
        from database.migrations.runner import migrate  # type: ignore # noqa: PLC0415
        from backend.services.persistence.repository import Repository  # type: ignore # noqa: PLC0415
        here = os.path.dirname(os.path.abspath(__file__))
        repo_root = os.path.normpath(os.path.join(here, "..", ".."))
        if repo_root not in sys.path:
            sys.path.insert(0, repo_root)
        migrate(APP_DB_PATH)
        _repo = Repository(APP_DB_PATH)
        _repo_ready = True
    return _repo


# ── Models ───────────────────────────────────────────────────────────
class CreateConversationRequest(BaseModel):
    title: str = Field("New chat", max_length=200)


class RenameConversationRequest(BaseModel):
    title: str = Field(..., max_length=200)


class CitationRef(BaseModel):
    number: int
    title: str
    url: str


class AddMessageRequest(BaseModel):
    role: str = Field(..., description="'user' or 'assistant'.")
    content: str = Field(..., description="The message text (markdown).")
    mode: Optional[str] = Field(None, description="'page' | 'ai' | 'web' | 'pdf'.")
    page_url: Optional[str] = None
    page_title: Optional[str] = None
    doc_id: Optional[str] = None
    citations: Optional[list[CitationRef]] = None


class MessageOut(BaseModel):
    id: str
    role: str
    content: str
    mode: Optional[str] = None
    page_url: Optional[str] = None
    page_title: Optional[str] = None
    doc_id: Optional[str] = None
    citations: list[dict] = []
    created_at: int
    ordinal: int


class ConversationSummary(BaseModel):
    id: str
    title: str
    created_at: int
    updated_at: int


class ConversationDetail(BaseModel):
    id: str
    title: str
    created_at: int
    updated_at: int
    messages: list[MessageOut]


# ── Routes ───────────────────────────────────────────────────────────
@router.post("", response_model=ConversationSummary)
@router.post("/", response_model=ConversationSummary, include_in_schema=False)
def create_conversation(req: CreateConversationRequest):
    return ConversationSummary(**_get_repo().create_conversation(title=req.title))


@router.get("", response_model=list[ConversationSummary])
@router.get("/", response_model=list[ConversationSummary], include_in_schema=False)
def list_conversations():
    return [ConversationSummary(**c) for c in _get_repo().list_conversations()]


@router.get("/{conversation_id}", response_model=ConversationDetail)
def get_conversation(conversation_id: str):
    conv = _get_repo().get_conversation(conversation_id)
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return ConversationDetail(
        id=conv["id"], title=conv["title"],
        created_at=conv["created_at"], updated_at=conv["updated_at"],
        messages=[MessageOut(**m) for m in conv["messages"]],
    )


@router.patch("/{conversation_id}", response_model=ConversationSummary)
def rename_conversation(conversation_id: str, req: RenameConversationRequest):
    repo = _get_repo()
    ok = repo.rename_conversation(conversation_id, req.title)
    if not ok:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    # Re-read to return the updated row.
    conv = repo.get_conversation(conversation_id)
    return ConversationSummary(
        id=conv["id"], title=conv["title"],
        created_at=conv["created_at"], updated_at=conv["updated_at"],
    )


@router.delete("/{conversation_id}")
def delete_conversation(conversation_id: str):
    ok = _get_repo().delete_conversation(conversation_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {"deleted": True, "id": conversation_id}


@router.post("/{conversation_id}/messages", response_model=MessageOut)
def add_message(conversation_id: str, req: AddMessageRequest):
    repo = _get_repo()
    try:
        msg = repo.add_message(
            conversation_id, req.role, req.content,
            mode=req.mode, page_url=req.page_url, page_title=req.page_title,
            doc_id=req.doc_id,
            citations=[c.model_dump() for c in req.citations] if req.citations else None,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return MessageOut(**msg)
