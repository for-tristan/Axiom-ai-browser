"""FastAPI router for research workspaces and research reports.

A workspace groups the sources (saved web pages and notes) of one research
topic. A report is a structured write-up of those sources, with citations.

    POST   /workspaces                              — create a workspace
    GET    /workspaces                              — list workspaces
    GET    /workspaces/{id}                         — one workspace + sources + reports
    PATCH  /workspaces/{id}                         — rename / change description
    DELETE /workspaces/{id}                         — delete (sources + reports too)

    POST   /workspaces/{id}/items                   — add a page (URL / text) or a note
    GET    /workspaces/{id}/items/{item_id}         — one source with its full text
    DELETE /workspaces/{id}/items/{item_id}         — remove a source

    POST   /workspaces/{id}/reports                 — generate a report from the sources
    GET    /workspaces/{id}/reports                 — list the workspace's reports
    GET    /reports/{report_id}                     — one report (markdown + citations)
    DELETE /reports/{report_id}                     — delete a report

Report generation uses the same NVIDIA LLM as the chat. When the AI service
is not available (for example NVIDIA_API_KEY is not set) the report is built
extractively from the sources instead, and ``generated_by`` is "extractive"
rather than "ai", so the feature keeps working without a key.
"""
from __future__ import annotations

import logging
import os
import re
import sys
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(tags=["workspaces"])
_logger = logging.getLogger(__name__)

# Limits that keep a single report request reasonably small.
MAX_REPORT_SOURCES = 12
EXTRACTIVE_CHARS_PER_SOURCE = 360

_repo = None


# ── Lazy loaders ─────────────────────────────────────────────────────
def _services_dir() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", "services"))


def _add_service_paths(*folders: str) -> None:
    base = _services_dir()
    for folder in folders:
        path = os.path.join(base, folder)
        if path not in sys.path:
            sys.path.insert(0, path)


def _get_repo():
    """Lazy-load the WorkspaceRepository over the migrated SQLite DB."""
    global _repo
    if _repo is not None:
        return _repo
    here = os.path.dirname(os.path.abspath(__file__))
    repo_root = os.path.normpath(os.path.join(here, "..", ".."))
    if repo_root not in sys.path:
        sys.path.insert(0, repo_root)
    from db_config import APP_DB_PATH  # type: ignore # noqa: PLC0415
    from database.migrations.runner import migrate  # type: ignore # noqa: PLC0415
    from backend.services.persistence.workspace_repository import (  # type: ignore # noqa: PLC0415
        WorkspaceRepository,
    )
    migrate(APP_DB_PATH)
    _repo = WorkspaceRepository(APP_DB_PATH)
    return _repo


# ── Models ───────────────────────────────────────────────────────────
class CreateWorkspaceRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = Field("", max_length=1000)


class UpdateWorkspaceRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    description: Optional[str] = Field(None, max_length=1000)


class WorkspaceSummary(BaseModel):
    id: str
    name: str
    description: str = ""
    created_at: int
    updated_at: int
    source_count: int = 0
    report_count: int = 0


class AddItemRequest(BaseModel):
    kind: str = Field("page", description="'page' or 'note'.")
    title: Optional[str] = Field(None, max_length=300)
    url: Optional[str] = Field(None, description="Page address (kind='page').")
    content: Optional[str] = Field(
        None,
        description="Text of the page or note. For a page, when omitted the "
        "backend downloads and cleans the URL itself.",
    )


class ItemOut(BaseModel):
    id: str
    workspace_id: str
    kind: str
    title: str
    url: Optional[str] = None
    preview: str = ""
    content_length: int = 0
    created_at: int


class ItemDetail(ItemOut):
    content: str = ""


class CitationOut(BaseModel):
    number: int
    title: str
    url: str = ""


class ReportSummary(BaseModel):
    id: str
    workspace_id: str
    title: str
    topic: str = ""
    generated_by: str = "ai"
    created_at: int


class ReportOut(ReportSummary):
    content: str
    citations: list[CitationOut] = []


class WorkspaceDetail(BaseModel):
    id: str
    name: str
    description: str = ""
    created_at: int
    updated_at: int
    items: list[ItemOut] = []
    reports: list[ReportSummary] = []


class GenerateReportRequest(BaseModel):
    title: Optional[str] = Field(None, max_length=200)
    topic: Optional[str] = Field(
        None, max_length=500, description="What the report should focus on."
    )
    item_ids: Optional[list[str]] = Field(
        None, description="Only use these sources. Default: all of them."
    )


# ── Page fetching ────────────────────────────────────────────────────
def _host_title(url: str) -> str:
    host = urlparse(url).netloc
    return host or url


def _fetch_page(url: str) -> tuple[str, str]:
    """Download ``url`` and return (title, clean text). Empty strings on failure."""
    title = ""
    content = ""
    _add_service_paths("web_search", "web_extraction")
    try:
        from extraction_bridge import fetch_page_content, fetch_page_title  # type: ignore
        try:
            content = fetch_page_content(url) or ""
        except Exception as exc:  # noqa: BLE001
            _logger.info("extraction bridge failed for %s: %s", url, exc)
        try:
            title = fetch_page_title(url) or ""
        except Exception:  # noqa: BLE001
            title = ""
    except ImportError:
        pass

    if content.strip():
        return title, content

    # Fallback: plain download + HTML to text.
    try:
        import requests  # type: ignore
        from bs4 import BeautifulSoup  # type: ignore

        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            ),
            "Accept-Language": "en-US,en;q=0.9",
        }
        resp = requests.get(url, headers=headers, timeout=15)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        if not title and soup.title and soup.title.string:
            title = soup.title.string.strip()
        for tag in soup([
            "script", "style", "noscript", "nav", "footer", "header",
            "aside", "form", "button", "svg", "iframe",
        ]):
            tag.decompose()
        node = (
            soup.select_one("#mw-content-text")
            or soup.select_one("article")
            or soup.select_one("main")
            or soup.select_one("[role=main]")
            or soup.body
            or soup
        )
        text = re.sub(r"\s+", " ", node.get_text(" ", strip=True)).strip()
        return title, text
    except Exception as exc:  # noqa: BLE001
        _logger.info("direct fetch failed for %s: %s", url, exc)
        return title, ""


# ── Report generation ────────────────────────────────────────────────
REPORT_PROMPT = """You are the research assistant of Axiom, an AI-powered web browser.

You will receive a research focus and a set of sources (web page excerpts and personal notes), each labeled [1], [2], etc.

Write a structured research report in Markdown using ONLY the provided sources.

Use exactly these sections, as "## " headings:
## Summary
(3-4 sentences giving the big picture.)
## Key Findings
(Bullet points. Every bullet states one finding and ends with its source number, e.g. [1] or [2][3].)
## Comparison
(Only if there are 2 or more sources: where the sources agree and where they differ, with citations. Omit this section otherwise.)
## Conclusion
(2-3 sentences.)

Rules:
1. Do not use information that is not in the sources. Do not invent facts, numbers or quotes.
2. Cite the source number in square brackets after every claim.
3. Do not write a title line and do not write a "Sources" section; both are added automatically.
4. Write in the same language as the research focus.
"""


def _sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?؟])\s+", re.sub(r"\s+", " ", text).strip())
    return [p.strip() for p in parts if len(p.strip()) > 25]


def _lead(text: str, limit: int = EXTRACTIVE_CHARS_PER_SOURCE) -> str:
    """The opening sentences of ``text`` up to roughly ``limit`` characters."""
    picked: list[str] = []
    total = 0
    for sentence in _sentences(text):
        picked.append(sentence)
        total += len(sentence)
        if total >= limit:
            break
    if not picked:
        return re.sub(r"\s+", " ", text).strip()[:limit]
    return " ".join(picked)


def _build_extractive_report(title: str, topic: str, pages: list[dict]) -> str:
    """A report made without the LLM: the opening of every source, cited."""
    count = len(pages)
    noun = "source" if count == 1 else "sources"
    lines = [
        f"# {title}",
        "",
        "> Built without AI by extracting the opening of each source. "
        "Set up the AI service on the backend to get a written summary and comparison.",
        "",
        "## Summary",
        f"This report brings together {count} {noun} on \"{topic}\".",
        "",
        "## Key Findings",
    ]
    for number, page in enumerate(pages, start=1):
        lead = _lead(page.get("content") or "")
        if lead:
            lines.append(f"- **{page['title']}** — {lead} [{number}]")
        else:
            lines.append(f"- **{page['title']}** — (no readable text) [{number}]")
    return "\n".join(lines)


def _try_ai_report(topic: str, pages: list[dict]) -> Optional[str]:
    """Ask the LLM for the report body. Returns None when the AI is unavailable."""
    _add_service_paths("ai_chat")
    try:
        from dotenv import load_dotenv  # type: ignore
        load_dotenv(os.path.join(_services_dir(), "ai_chat", ".env"))
    except Exception:  # noqa: BLE001
        pass
    try:
        from answer_generator import _get_llm  # type: ignore
        from context_builder import build_context  # type: ignore
        from llm_client import LLMServiceError  # type: ignore
    except Exception as exc:  # noqa: BLE001
        _logger.warning("AI report services unavailable: %s", exc)
        return None

    messages = [
        {"role": "system", "content": REPORT_PROMPT},
        {
            "role": "user",
            "content": (
                f"Research focus: {topic}\n\nSources:\n{build_context(pages)}\n\n"
                "Write the report now."
            ),
        },
    ]
    try:
        body = _get_llm().chat(messages)
    except (ValueError, LLMServiceError) as exc:
        _logger.warning("AI report generation failed: %s", exc)
        return None
    except Exception as exc:  # noqa: BLE001
        _logger.warning("AI report generation failed unexpectedly: %s", exc)
        return None
    body = (body or "").strip()
    return body or None


# ── Workspace routes ─────────────────────────────────────────────────
@router.post("/workspaces", response_model=WorkspaceSummary)
def create_workspace(req: CreateWorkspaceRequest):
    name = req.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="name must be non-empty.")
    return WorkspaceSummary(**_get_repo().create_workspace(name, req.description.strip()))


@router.get("/workspaces", response_model=list[WorkspaceSummary])
def list_workspaces():
    return [WorkspaceSummary(**w) for w in _get_repo().list_workspaces()]


@router.get("/workspaces/{workspace_id}", response_model=WorkspaceDetail)
def get_workspace(workspace_id: str):
    ws = _get_repo().get_workspace(workspace_id)
    if ws is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    return WorkspaceDetail(**ws)


@router.patch("/workspaces/{workspace_id}", response_model=WorkspaceSummary)
def update_workspace(workspace_id: str, req: UpdateWorkspaceRequest):
    repo = _get_repo()
    name = req.name.strip() if req.name is not None else None
    if name is not None and not name:
        raise HTTPException(status_code=400, detail="name must be non-empty.")
    description = req.description.strip() if req.description is not None else None
    if not repo.update_workspace(workspace_id, name=name, description=description):
        raise HTTPException(status_code=404, detail="Workspace not found.")
    for ws in repo.list_workspaces():
        if ws["id"] == workspace_id:
            return WorkspaceSummary(**ws)
    raise HTTPException(status_code=404, detail="Workspace not found.")


@router.delete("/workspaces/{workspace_id}")
def delete_workspace(workspace_id: str):
    if not _get_repo().delete_workspace(workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found.")
    return {"deleted": True, "id": workspace_id}


# ── Source routes ────────────────────────────────────────────────────
@router.post("/workspaces/{workspace_id}/items", response_model=ItemOut)
def add_item(workspace_id: str, req: AddItemRequest):
    repo = _get_repo()
    kind = (req.kind or "page").strip().lower()
    if kind not in ("page", "note"):
        raise HTTPException(status_code=400, detail="kind must be 'page' or 'note'.")

    title = (req.title or "").strip()
    content = (req.content or "").strip()
    url = (req.url or "").strip() or None

    if kind == "note":
        if not content:
            raise HTTPException(status_code=400, detail="A note needs some text.")
        url = None
        title = title or "Untitled note"
    else:
        if url is None and not content:
            raise HTTPException(
                status_code=400, detail="Give a page URL or paste the page text."
            )
        if url is not None and urlparse(url).scheme not in ("http", "https"):
            raise HTTPException(
                status_code=400, detail="The URL must start with http:// or https://."
            )
        if not content and url is not None:
            fetched_title, content = _fetch_page(url)
            content = content.strip()
            title = title or fetched_title.strip()
            if not content:
                raise HTTPException(
                    status_code=422,
                    detail="Could not read this page. Paste its text instead, "
                    "or try another URL.",
                )
        title = title or (_host_title(url) if url else "Untitled page")

    item = repo.add_item(workspace_id, kind, title, url, content)
    if item is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    return ItemOut(**item)


@router.get("/workspaces/{workspace_id}/items/{item_id}", response_model=ItemDetail)
def get_item(workspace_id: str, item_id: str):
    item = _get_repo().get_item(workspace_id, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Source not found.")
    return ItemDetail(**item)


@router.delete("/workspaces/{workspace_id}/items/{item_id}")
def delete_item(workspace_id: str, item_id: str):
    if not _get_repo().delete_item(workspace_id, item_id):
        raise HTTPException(status_code=404, detail="Source not found.")
    return {"deleted": True, "id": item_id}


# ── Report routes ────────────────────────────────────────────────────
@router.post("/workspaces/{workspace_id}/reports", response_model=ReportOut)
def generate_report(workspace_id: str, req: GenerateReportRequest):
    repo = _get_repo()
    ws = repo.get_workspace(workspace_id)
    if ws is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")

    items = repo.list_items_full(workspace_id, req.item_ids)
    items = [i for i in items if (i.get("content") or "").strip()]
    if not items:
        raise HTTPException(
            status_code=400,
            detail="Add at least one source or note with some text first.",
        )
    items = items[:MAX_REPORT_SOURCES]

    topic = (req.topic or "").strip() or ws["name"]
    title = (req.title or "").strip() or f"Research report — {ws['name']}"

    pages = []
    citations = []
    for number, item in enumerate(items, start=1):
        label = item["title"] if item["kind"] == "page" else f"Note: {item['title']}"
        url = item.get("url") or ""
        pages.append({"title": label, "url": url, "content": item["content"]})
        citations.append({"number": number, "title": label, "url": url})

    body = _try_ai_report(topic, pages)
    if body is not None:
        content = f"# {title}\n\n{body}"
        generated_by = "ai"
    else:
        content = _build_extractive_report(title, topic, pages)
        generated_by = "extractive"

    report = repo.create_report(
        workspace_id, title, topic, content, citations, generated_by
    )
    if report is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    return ReportOut(**report)


@router.get("/workspaces/{workspace_id}/reports", response_model=list[ReportSummary])
def list_reports(workspace_id: str):
    repo = _get_repo()
    if repo.get_workspace(workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    return [ReportSummary(**r) for r in repo.list_reports(workspace_id)]


@router.get("/reports/{report_id}", response_model=ReportOut)
def get_report(report_id: str):
    report = _get_repo().get_report(report_id)
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found.")
    return ReportOut(**report)


@router.delete("/reports/{report_id}")
def delete_report(report_id: str):
    if not _get_repo().delete_report(report_id):
        raise HTTPException(status_code=404, detail="Report not found.")
    return {"deleted": True, "id": report_id}
