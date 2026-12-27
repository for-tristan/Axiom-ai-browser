"""Axiom backend API entry point.

Run locally:
    cd backend/api
    python -B -m uvicorn main:app --reload --port 8000

The -B flag disables bytecode caching (.pyc files) which can cause stale
code to run on Windows/OneDrive where file timestamps are unreliable.
"""
from __future__ import annotations

import os
import sys

# Disable bytecode caching — prevents stale .pyc files from being used
# instead of the updated .py source files. This is critical on Windows
# with OneDrive where file sync can mess up timestamps.
# PYTHONDONTWRITEBYTECODE=1 is the env var equivalent that applies to
# ALL subprocesses (including the uvicorn --reload worker).
os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
sys.dont_write_bytecode = True

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routes_search import router as search_router
from routes_chat import router as chat_router
from routes_documents import router as documents_router
from routes_conversations import router as conversations_router
from routes_notes import router as notes_router
from routes_history import router as history_router
from routes_ai_notes import router as ai_notes_router
from routes_pdf_chat import router as pdf_chat_router
from routes_workspaces import router as workspaces_router

app = FastAPI(
    title="Axiom Backend API",
    description="AI browser backend — search, chat, retrieval, history.",
    version="0.1.0",
)

# Allow the Electron/React frontend (localhost:5173) to call the API.
# Also allow localhost:8000 for the API's own Swagger UI.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _run_migrations_on_startup() -> None:
    """Apply any pending DB migrations at startup.

    The application DB (chat history, notes, uploads, explanations)
    lives at backend/data/axiom.sqlite (repo-root-anchored via
    db_config so it lands in the same place regardless of launch CWD).
    Migrations are idempotent, so re-running them on every boot is
    safe and cheap; this guarantees the schema exists before the
    first persistence request arrives. The retrieval layer's own
    SQLite (retrieval.sqlite) is created lazily by its Store and is
    not touched here.
    """
    import logging  # noqa: PLC0415
    from db_config import APP_DB_PATH  # type: ignore # noqa: PLC0415
    here = os.path.dirname(os.path.abspath(__file__))
    repo_root = os.path.normpath(os.path.join(here, "..", ".."))
    if repo_root not in sys.path:
        sys.path.insert(0, repo_root)
    try:
        from database.migrations.runner import migrate  # type: ignore # noqa: PLC0415
        applied = migrate(APP_DB_PATH)
        if applied:
            logging.getLogger(__name__).info(
                "Applied DB migrations: %s", ", ".join(applied)
            )
    except Exception as exc:  # noqa: BLE001
        # Migration failure must not crash the API — chat/search still
        # work without persistence. Log loudly so it gets noticed.
        logging.getLogger(__name__).error("DB migration failed: %s", exc)


@app.get("/health")
def health():
    """Liveness probe."""
    return {"status": "ok"}


# Mount module routers.
app.include_router(search_router)
app.include_router(chat_router)
app.include_router(documents_router)
app.include_router(conversations_router)
app.include_router(notes_router)
app.include_router(history_router)
app.include_router(ai_notes_router)
app.include_router(pdf_chat_router)
app.include_router(workspaces_router)
