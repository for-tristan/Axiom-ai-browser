/**
 * Markdown renderer for the AI chat.
 *
 * Uses `react-markdown` + `remark-gfm` so the assistant's responses
 * render every GitHub-Flavored Markdown feature the model is likely to
 * emit: tables, strikethrough, task lists, autolinks, nested lists,
 * fenced code blocks with language hints, headings, blockquotes, and
 * all inline formatting (bold/italic/code/links).
 *
 * Earlier this file hand-rolled a regex-based renderer that only handled
 * a subset (no tables, no strikethrough, no task lists, no nested lists,
 * no autolinks). Patching a regex parser for each missing feature is a
 * losing game because Markdown is a real grammar; `react-markdown` is the
 * standard, well-tested solution. The original reason for avoiding it
 * ("Failed to resolve import" when users skipped `npm install`) was a
 * missing-dependency problem, not a real blocker — the package is now a
 * declared dependency in package.json.
 *
 * Security: `react-markdown` does NOT render raw HTML by default (no
 * `rehype-raw`), so model output cannot inject scripts or arbitrary DOM.
 * Links get `target="_blank" rel="noopener noreferrer"` via the
 * `components` override below.
 */
import type { ComponentPropsWithoutRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type AnchorProps = ComponentPropsWithoutRef<"a">;
type TableProps = ComponentPropsWithoutRef<"table">;

/**
 * GFM only ends a table at a blank line. Models stream tables without one, so
 * the first sentence after the last row is parsed as another row and vanishes
 * into the table. Insert the missing blank line after any table block.
 * Fenced code is left untouched (it may legitimately contain pipe tables).
 */
export function padMarkdownTables(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    out.push(line);

    if (line.trimStart().startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const next = lines[i + 1];
    if (next === undefined) continue;

    // A row is a line starting with a pipe; the next line still belongs to
    // the table while it contains a pipe (rows and `| --- |` separators do).
    const endsRow = /^\s*\|/.test(line);
    if (endsRow && next.trim() !== "" && !next.includes("|")) out.push("");
  }

  return out.join("\n");
}

/** Render markdown text as React elements (full GFM). */
export function renderMarkdown(
  text: string,
  onOpenUrl?: (url: string, background?: boolean) => void,
): React.ReactNode {
  return (
    <ReactMarkdown
      // remark-gfm enables tables, strikethrough, task lists, autolinks.
      remarkPlugins={[remarkGfm]}
      components={{
        // Force external links into a new tab without leaking the tab
        // context back to the new page (the standard safe-link pattern).
        // When `onOpenUrl` is provided, intercept http(s) clicks so links open
        // inside Axiom tabs instead of escaping to shell.openExternal.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        a: ({ node: _node, href, onClick, ...props }: AnchorProps & { node?: unknown }) => (
          <a
            {...props}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              onClick?.(e);
              if (e.defaultPrevented) return;
              if (onOpenUrl && href && /^https?:\/\//i.test(href)) {
                e.preventDefault();
                onOpenUrl(href, e.ctrlKey || e.metaKey);
              }
            }}
          />
        ),
        // Wide tables scroll inside their own box instead of squeezing the
        // bubble's width (which is what made the columns look ragged).
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        table: ({ node: _node, ...props }: TableProps & { node?: unknown }) => (
          <div className="md-table-wrap">
            <table {...props} />
          </div>
        ),
      }}
    >
      {padMarkdownTables(text)}
    </ReactMarkdown>
  );
}
