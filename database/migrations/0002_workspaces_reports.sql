-- Migration 0002: research workspaces and research reports.
--
-- A workspace groups the sources (saved pages and notes) of one research
-- topic. A report is a generated write-up of a workspace's sources, with
-- its citations. Every statement is idempotent (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS workspaces (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_items (
    id           TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    kind         TEXT NOT NULL CHECK (kind IN ('page', 'note')),
    title        TEXT NOT NULL,
    url          TEXT,
    content      TEXT NOT NULL DEFAULT '',
    created_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workspace_items_workspace
    ON workspace_items (workspace_id, created_at);

CREATE TABLE IF NOT EXISTS reports (
    id             TEXT PRIMARY KEY,
    workspace_id   TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title          TEXT NOT NULL,
    topic          TEXT NOT NULL DEFAULT '',
    content        TEXT NOT NULL,
    citations_json TEXT NOT NULL DEFAULT '[]',
    generated_by   TEXT NOT NULL DEFAULT 'ai',
    created_at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_workspace
    ON reports (workspace_id, created_at);
