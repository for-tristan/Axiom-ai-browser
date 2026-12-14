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

/** Render markdown text as React elements (full GFM). */
export function renderMarkdown(text: string): React.ReactNode {
  return (
    <ReactMarkdown
      // remark-gfm enables tables, strikethrough, task lists, autolinks.
      remarkPlugins={[remarkGfm]}
      components={{
        // Force external links into a new tab without leaking the tab
        // context back to the new page (the standard safe-link pattern).
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        a: ({ node: _node, ...props }: AnchorProps & { node?: unknown }) => (
          <a {...props} target="_blank" rel="noopener noreferrer" />
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  );
}
