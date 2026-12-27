-- Migration 0001: initial schema.
--
-- Applies database/schema/schema.sql in full. This is the bootstrap
-- migration; the runner records it as applied so it won't re-run.
-- Future schema changes add 0002_*.sql, 0003_*.sql, etc.

@database/schema/schema.sql
