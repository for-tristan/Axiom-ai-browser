"""Shared config for the persistence + retrieval DB paths.

Paths are resolved relative to the repo root (the parent of
``backend/``), so they resolve to the same physical location whether
the server is launched from ``backend/api/`` (the documented workflow:
``cd backend/api && uvicorn main:app``) or from the repo root. Using a
relative path like ``"backend/data/axiom.sqlite"`` would create a
nested ``backend/api/backend/data/`` directory when launched from
``backend/api/`` — a real bug we hit during wiring. Anchoring to the
repo root via ``__file__`` removes that fragility.
"""
from __future__ import annotations

import os

# This file lives at backend/api/db_config.py, so the repo root is two
# levels up. Resolved once, at import time, into an absolute path.
_REPO_ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))

#: Directory for all runtime data (gitignored). Created on demand.
DATA_DIR = os.path.join(_REPO_ROOT, "backend", "data")

#: The application database — chat history, notes, uploads, explanations.
#: Created on first run by the migration runner; not committed to git.
APP_DB_PATH = os.path.join(DATA_DIR, "axiom.sqlite")

#: The retrieval layer's data directory (its own retrieval.sqlite +
#: per-doc FAISS index files live here). Owned by services/retrieval.
RETRIEVAL_DATA_DIR = os.path.join(DATA_DIR, "retrieval")
