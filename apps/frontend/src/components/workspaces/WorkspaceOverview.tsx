import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { SiteFavicon } from "../common/SiteFavicon";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import { TrashBinIcon } from "../common/ToolbarIcons";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { buildSearchUrl } from "../../hooks/useSearchEngine";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import { useWorkspaceFiles } from "../../hooks/useWorkspaceFiles";
import type { WorkspaceFileMeta } from "../../utils/workspaceFilesStorage";
import {
  exportResearchReportMarkdown,
  useWorkspaceResearch,
} from "../../hooks/useWorkspaceResearch";
import type {
  InternalPageId,
  Tab,
  TabFolder,
  Workspace,
} from "../../types/browser";
import type { ResearchReport, SavedClip } from "../../types/workspace";

type OmniSearchMode = "tabs" | "web" | "research";

export interface WorkspaceOverviewProps {
  activeWorkspace: Workspace;
  workspaceTabs: Tab[];
  folders: TabFolder[];
  query: string;
  onQueryChange: (q: string) => void;
  homeSearchInputRef: RefObject<HTMLInputElement | null>;
  isDark: boolean;
  onAskAI: (prompt: string) => void;
  onOpenUrl?: (url: string) => void;
  onAddTab?: () => void;
  onSplitTab?: (tabId: number) => void;
  onSelectTab: (tabId: number) => void;
  onCloseTab: (tabId: number) => void;
  onTogglePinTab: (tabId: number) => void;
  onEditWorkspace: (ws: Workspace) => void;
  onSummarizeWorkspace: () => void;
  onExportSnapshot?: () => void;
  onImportSnapshot?: (file: File) => void;
  workspaces?: Workspace[];
  tabCountByWorkspace?: Record<string, number>;
  onSelectWorkspace?: (id: string) => void;
  onCreateWorkspace?: () => void;
  onMoveTabToWorkspace?: (tabId: number, workspaceId: string) => void;
  onMoveTabToFolder?: (tabId: number, folderId: string | undefined) => void;
  embeddedSidebar?: ReactNode;
  reports?: ResearchReport[];
  clips?: SavedClip[];
  onRunDeepResearch?: (query: string) => void;
  onDeleteReport?: (reportId: string) => void;
  onExportReport?: (report: ResearchReport) => void;
  onAddClip?: (quote: string, sourceTitle: string, sourceUrl: string) => void;
  onDeleteClip?: (clipId: string) => void;
  searchEngineId?: SearchEngineId;
  onOpenWorkspacePdf?: (name: string, blob: Blob, askAi?: boolean) => void;
}

const INTERNAL_PAGE_INFO: Record<
  InternalPageId,
  { icon: string; label: string; description: string }
> = {
  settings: {
    icon: "settings",
    label: "Settings",
    description: "Browser preferences & appearance",
  },
  history: {
    icon: "history",
    label: "History",
    description: "Previously visited pages",
  },
  bookmarks: {
    icon: "bookmarks",
    label: "Bookmarks",
    description: "Saved sites & folders",
  },
  downloads: {
    icon: "download",
    label: "Downloads",
    description: "Downloaded files",
  },
  workspaces: {
    icon: "grid_view",
    label: "Workspaces",
    description: "Workspace hub & open tabs",
  },
  pdf: {
    icon: "picture_as_pdf",
    label: "PDF",
    description: "In-app PDF document",
  },
};

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function getTabUrl(tab: Tab): string {
  return tab.url || tab.initialUrl || "";
}

function getTabTitle(tab: Tab): string {
  const trimmed = tab.title.trim();
  if (trimmed) return trimmed;
  if (tab.internalPage) return INTERNAL_PAGE_INFO[tab.internalPage].label;
  const url = getTabUrl(tab);
  return url ? hostnameOf(url) : "Untitled tab";
}

function getTabSubtitle(tab: Tab): string {
  if (tab.internalPage === "pdf") {
    const fileName = tab.pdfPath?.replace(/^.*[\\/]/, "").trim();
    return fileName || INTERNAL_PAGE_INFO.pdf.description;
  }
  if (tab.internalPage) {
    return INTERNAL_PAGE_INFO[tab.internalPage].description;
  }
  const raw = getTabUrl(tab);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname.replace(/\/$/, "") : "";
    return `${host}${path}`;
  } catch {
    return raw;
  }
}

function CardPreviewWireframe({ variant, color }: { variant: number; color: string }) {
  const accentSoft = `${color}1c`;
  const accentLine = `${color}3d`;

  if (variant === 1) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-2.5 flex flex-col gap-1.5"
      >
        <div className="grid grid-cols-3 gap-1.5">
          <div
            className="h-6 rounded-sm border border-outline-subtle/40"
            style={{ backgroundColor: accentSoft }}
          />
          <div className="h-6 rounded-sm bg-on-surface/[0.045] border border-outline-subtle/40" />
          <div className="h-6 rounded-sm bg-on-surface/[0.045] border border-outline-subtle/40" />
        </div>
        <div className="flex items-center gap-1.5">
          <div
            className="h-1.5 w-10 rounded-full"
            style={{ backgroundColor: accentLine }}
          />
          <div className="h-1.5 flex-1 rounded-full bg-on-surface/[0.06]" />
        </div>
      </div>
    );
  }

  if (variant === 2) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end gap-2"
      >
        <div className="w-8 flex flex-col gap-1 pb-0.5">
          <div className="h-1.5 w-full rounded-full bg-on-surface/[0.08]" />
          <div className="h-1.5 w-5/6 rounded-full bg-on-surface/[0.05]" />
          <div className="h-1.5 w-4/6 rounded-full bg-on-surface/[0.05]" />
        </div>
        <div
          className="flex-1 h-8 rounded-sm border border-outline-subtle/40 p-1.5 flex items-end gap-1"
          style={{ backgroundColor: `${color}0f` }}
        >
          <div className="w-2 h-2.5 rounded-sm bg-on-surface/[0.08]" />
          <div
            className="w-2 h-4 rounded-sm"
            style={{ backgroundColor: accentLine }}
          />
          <div className="w-2 h-3 rounded-sm bg-on-surface/[0.08]" />
          <div
            className="w-2 h-5 rounded-sm"
            style={{ backgroundColor: `${color}52` }}
          />
          <div className="w-2 h-3.5 rounded-sm bg-on-surface/[0.08]" />
          <div className="flex-1" />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end gap-2.5"
    >
      <div className="flex-1 flex flex-col gap-1.5 pb-0.5">
        <div
          className="h-1.5 w-14 rounded-full"
          style={{ backgroundColor: accentLine }}
        />
        <div className="h-1.5 w-full rounded-full bg-on-surface/[0.07]" />
        <div className="h-1.5 w-4/5 rounded-full bg-on-surface/[0.05]" />
      </div>
      <div
        className="w-12 h-8 rounded-sm border border-outline-subtle/40 shrink-0"
        style={{ backgroundColor: accentSoft }}
      />
    </div>
  );
}

function formatRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function isUrlLike(value: string): boolean {
  return /^(https?:\/\/)?(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#]\S*)?$/i.test(
    value,
  );
}

function stripMarkdownForPreview(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

function extractDocSections(markdown: string): Array<{ id: string; title: string }> {
  const sections: Array<{ id: string; title: string }> = [];
  const seen = new Map<string, number>();
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("## ") && !line.startsWith("### ")) {
      const title = stripMarkdownForPreview(line.slice(3));
      if (!title) continue;
      const base = slugifyHeading(title);
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      sections.push({
        id: count === 0 ? `doc-${base}` : `doc-${base}-${count}`,
        title,
      });
    }
  }
  return sections;
}

function toAcademicTitle(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "Untitled Research Paper";
  if (trimmed === trimmed.toLowerCase()) {
    const minor = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);
    return trimmed
      .split(/\s+/)
      .map((word, idx) =>
        idx > 0 && minor.has(word)
          ? word
          : word.charAt(0).toUpperCase() + word.slice(1),
      )
      .join(" ");
  }
  return trimmed;
}

function countWords(text: string): number {
  const cleaned = stripMarkdownForPreview(text);
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function hasLeadingNumber(text: string): boolean {
  return /^(\d+(\.\d+)*[.)]?|[IVXLCDM]+\.)\s+/.test(text.trim());
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function printStructuredReport(report: ResearchReport, workspaceName: string) {
  const printWin = window.open("", "_blank", "width=900,height=700");
  if (!printWin) return;
  const paperTitle = toAcademicTitle(report.title);
  const dateStr = new Date(report.updatedAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const words = countWords(report.markdown || report.summary || "");
  const formatInline = (str: string) =>
    escapeHtml(str)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2">$1</a>');

  const htmlParts: string[] = [];
  const lines = (report.markdown || "").split(/\r?\n/);
  let inUl = false;
  let inOl = false;
  let inCode = false;
  let h2Num = 0;
  let h3Num = 0;
  const closeLists = () => {
    if (inUl) { htmlParts.push("</ul>"); inUl = false; }
    if (inOl) { htmlParts.push("</ol>"); inOl = false; }
  };
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();
    if (line.startsWith("```")) {
      closeLists();
      if (!inCode) { htmlParts.push("<pre><code>"); inCode = true; }
      else { htmlParts.push("</code></pre>"); inCode = false; }
      continue;
    }
    if (inCode) { htmlParts.push(`${escapeHtml(raw)}\n`); continue; }
    if (!line) { closeLists(); continue; }
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\|?\s*[:-]+(?:\s*\|\s*[:-]+)+\s*\|?$/.test(lines[i + 1].trim())
    ) {
      closeLists();
      const parseRow = (r: string) =>
        r.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const headers = parseRow(line);
      htmlParts.push(`<table><thead><tr>${headers.map((h) => `<th>${formatInline(h)}</th>`).join("")}</tr></thead><tbody>`);
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|")) {
        const row = parseRow(lines[i].trim());
        htmlParts.push(`<tr>${row.map((c) => `<td>${formatInline(c)}</td>`).join("")}</tr>`);
        i += 1;
      }
      i -= 1;
      htmlParts.push("</tbody></table>");
      continue;
    }
    if (line.startsWith("## ")) {
      closeLists();
      const heading = line.slice(3).trim();
      h2Num += 1;
      h3Num = 0;
      const label = hasLeadingNumber(heading) ? heading : `${h2Num}. ${heading}`;
      htmlParts.push(`<h2>${formatInline(label)}</h2>`);
    } else if (line.startsWith("### ")) {
      closeLists();
      const heading = line.slice(4).trim();
      h3Num += 1;
      const label = hasLeadingNumber(heading) || h2Num === 0 ? heading : `${h2Num}.${h3Num} ${heading}`;
      htmlParts.push(`<h3>${formatInline(label)}</h3>`);
    } else if (line.startsWith("# ")) {
      closeLists();
      htmlParts.push(`<h2>${formatInline(line.slice(2).trim())}</h2>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (inOl) { htmlParts.push("</ol>"); inOl = false; }
      if (!inUl) { htmlParts.push("<ul>"); inUl = true; }
      htmlParts.push(`<li>${formatInline(line.replace(/^[-*]\s+/, ""))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (inUl) { htmlParts.push("</ul>"); inUl = false; }
      if (!inOl) { htmlParts.push("<ol>"); inOl = true; }
      htmlParts.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ""))}</li>`);
    } else if (line.startsWith("> ")) {
      closeLists();
      htmlParts.push(`<blockquote>${formatInline(line.slice(2))}</blockquote>`);
    } else {
      closeLists();
      htmlParts.push(`<p>${formatInline(line)}</p>`);
    }
  }
  closeLists();
  if (inCode) htmlParts.push("</code></pre>");

  const sourcesHtml = report.sources.length
    ? `<h2>References</h2><div class="refs">${report.sources
        .map((s, idx) => `<div class="ref-item"><span class="ref-num">[${idx + 1}]</span><span>${escapeHtml(s.title || s.url)}. Available: <a href="${escapeHtml(s.url)}">${escapeHtml(s.url)}</a></span></div>`)
        .join("")}</div>`
    : "";

  printWin.document.write(`<!doctype html><html><head><title>${escapeHtml(paperTitle)}</title>
<style>
  @page { margin: 22mm 20mm; }
  body { font-family: Georgia, Cambria, "Times New Roman", serif; color: #1c1917; background: #fff; max-width: 720px; margin: 36px auto; padding: 0 28px; line-height: 1.72; font-size: 11pt; }
  .running-head { display: flex; justify-content: space-between; font-size: 8.5pt; letter-spacing: 0.12em; text-transform: uppercase; color: #57534e; padding-bottom: 6px; border-bottom: 0.75pt solid #d6d3d1; margin-bottom: 28px; }
  h1 { text-align: center; font-size: 20pt; font-weight: 700; line-height: 1.25; margin: 0 0 8px; color: #0c0a09; }
  .author { text-align: center; font-size: 10pt; color: #44403c; margin-bottom: 22px; }
  .abstract { max-width: 580px; margin: 0 auto 26px; padding: 12px 16px; border-top: 0.75pt solid #292524; border-bottom: 0.75pt solid #292524; }
  .abstract-label { text-align: center; font-size: 8.5pt; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; margin-bottom: 6px; color: #292524; }
  .abstract p { margin: 0; font-size: 9.8pt; font-style: italic; text-align: justify; color: #292524; line-height: 1.62; }
  h2 { font-size: 11.5pt; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; margin: 26px 0 10px; padding-bottom: 3px; border-bottom: 0.75pt solid #a8a29e; color: #0c0a09; }
  h3 { font-size: 10.8pt; font-weight: 700; font-style: italic; margin: 16px 0 6px; color: #1c1917; }
  p { margin: 0 0 10px; text-align: justify; hyphens: auto; }
  ul, ol { margin: 6px 0 12px 22px; }
  li { margin-bottom: 4px; }
  blockquote { border-left: 2pt solid #a8a29e; margin: 14px 18px; padding: 2px 14px; color: #44403c; font-style: italic; }
  pre { background: #f5f5f4; padding: 10px 14px; font-family: "Source Code Pro", Consolas, monospace; font-size: 8.8pt; overflow-x: auto; border-top: 0.75pt solid #d6d3d1; border-bottom: 0.75pt solid #d6d3d1; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 9.5pt; border-top: 1.5pt solid #1c1917; border-bottom: 1.5pt solid #1c1917; }
  th { border-bottom: 0.75pt solid #44403c; text-align: left; padding: 6px 8px; font-weight: 700; }
  td { padding: 5px 8px; vertical-align: top; }
  .refs { margin-top: 10px; font-size: 9.5pt; }
  .ref-item { display: grid; grid-template-columns: 28px 1fr; gap: 6px; margin-bottom: 7px; }
  .ref-num { font-variant-numeric: tabular-nums; color: #44403c; }
  a { color: #1d4ed8; text-decoration: none; }
  .running-foot { margin-top: 34px; padding-top: 8px; border-top: 0.75pt solid #d6d3d1; display: flex; justify-content: space-between; font-size: 8.5pt; color: #78716c; }
  @media print { body { margin: 0 auto; padding: 0; } }
</style></head><body>
<div class="running-head"><span>${escapeHtml(workspaceName)} · Research Paper</span><span>${escapeHtml(dateStr)}${words > 0 ? ` · ${words} words` : ""}</span></div>
<h1>${escapeHtml(paperTitle)}</h1>
<div class="author">${escapeHtml(workspaceName)} Workspace Research Archive · ${report.sources.length > 0 ? `${report.sources.length} ${report.sources.length === 1 ? "Reference" : "References"}` : "No external citations"}</div>
${report.summary ? `<div class="abstract"><div class="abstract-label">Abstract</div><p>${formatInline(stripMarkdownForPreview(report.summary))}</p></div>` : ""}
${htmlParts.join("\n")}
${sourcesHtml}
<div class="running-foot"><span>${escapeHtml(workspaceName)} Workspace</span><span>End of Document</span></div>
</body></html>`);
  printWin.document.close();
  printWin.focus();
  window.setTimeout(() => { printWin.print(); }, 250);
}

function renderInlineMarkdown(
  text: string,
  onOpenLink?: (url: string) => void,
): ReactNode[] {
  const parts = text.split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g);
  return parts.map((part, index) => {
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      return (
        <a
          key={index}
          href={href}
          onClick={(e) => {
            if (onOpenLink) {
              e.preventDefault();
              onOpenLink(href);
            }
          }}
          className="text-primary underline decoration-primary/40 hover:decoration-primary underline-offset-2"
        >
          {label}
        </a>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={index}
          className="px-1.5 py-0.5 rounded bg-surface-container-high border border-outline-subtle/70 font-mono text-[12px] text-on-surface"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-on-surface">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={index} className="italic text-on-surface/95">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

type DocBlock =
  | { type: "h1"; text: string }
  | { type: "h2"; text: string; id: string }
  | { type: "h3"; text: string; id: string }
  | { type: "hr" }
  | { type: "blockquote"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "code"; lang: string; code: string }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "p"; text: string };

function ReportMarkdownBody({
  markdown,
  onOpenLink,
  paperMode = true,
}: {
  markdown: string;
  onOpenLink?: (url: string) => void;
  paperMode?: boolean;
}) {
  const blocks = useMemo<DocBlock[]>(() => {
    const out: DocBlock[] = [];
    const lines = markdown.split(/\r?\n/);
    const seen = new Map<string, number>();
    const nextId = (rawTitle: string) => {
      const base = slugifyHeading(stripMarkdownForPreview(rawTitle));
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      return count === 0 ? `doc-${base}` : `doc-${base}-${count}`;
    };

    let i = 0;
    while (i < lines.length) {
      const raw = lines[i];
      const line = raw.trim();

      if (!line) {
        i += 1;
        continue;
      }

      if (line.startsWith("```")) {
        const lang = line.slice(3).trim();
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1;
        out.push({ type: "code", lang, code: codeLines.join("\n") });
        continue;
      }

      if (/^[-*_]{3,}$/.test(line)) {
        out.push({ type: "hr" });
        i += 1;
        continue;
      }

      if (line.startsWith("### ")) {
        const text = line.slice(4).trim();
        out.push({ type: "h3", text, id: nextId(text) });
        i += 1;
        continue;
      }

      if (line.startsWith("## ")) {
        const text = line.slice(3).trim();
        out.push({ type: "h2", text, id: nextId(text) });
        i += 1;
        continue;
      }

      if (line.startsWith("# ")) {
        out.push({ type: "h1", text: line.slice(2).trim() });
        i += 1;
        continue;
      }

      if (line.startsWith("> ")) {
        const qLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith("> ")) {
          qLines.push(lines[i].trim().slice(2));
          i += 1;
        }
        out.push({ type: "blockquote", lines: qLines });
        continue;
      }

      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        /^\|?\s*[:-]+(?:\s*\|\s*[:-]+)+\s*\|?$/.test(lines[i + 1].trim())
      ) {
        const parseRow = (rowLine: string) =>
          rowLine
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim());
        const headers = parseRow(line);
        const rows: string[][] = [];
        i += 2;
        while (i < lines.length && lines[i].trim().includes("|")) {
          rows.push(parseRow(lines[i].trim()));
          i += 1;
        }
        out.push({ type: "table", headers, rows });
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
          i += 1;
        }
        out.push({ type: "ul", items });
        continue;
      }

      if (/^\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
          i += 1;
        }
        out.push({ type: "ol", items });
        continue;
      }

      out.push({ type: "p", text: line });
      i += 1;
    }

    return out;
  }, [markdown]);

  let h2Counter = 0;
  let h3Counter = 0;
  const ink = paperMode ? "text-[#1C1917]" : "text-[#ECEBE8]";
  const inkMuted = paperMode ? "text-[#57534E]" : "text-[#A8A29E]";
  const ruleSubtle = paperMode ? "border-[#D6D3D1]" : "border-white/15";
  const ruleStrong = paperMode ? "border-[#1C1917]" : "border-white/75";
  const codeBg = paperMode ? "bg-[#F5F4F0] text-[#1C1917]" : "bg-white/[0.06] text-[#ECEBE8]";

  return (
    <div
      className={`flex flex-col gap-3.5 text-[15px] leading-[1.82] ${ink}`}
      style={{ fontFamily: 'Georgia, Cambria, "Times New Roman", serif' }}
    >
      {blocks.map((block, idx) => {
        if (block.type === "hr") {
          return <hr key={idx} className={`${ruleSubtle} my-3`} />;
        }
        if (block.type === "h1") {
          return (
            <h2
              key={idx}
              className={`text-center text-[19px] font-bold tracking-[-0.01em] pt-3 pb-1 ${ink}`}
            >
              {renderInlineMarkdown(block.text, onOpenLink)}
            </h2>
          );
        }
        if (block.type === "h2") {
          h2Counter += 1;
          h3Counter = 0;
          const numbered = hasLeadingNumber(block.text)
            ? block.text
            : `${h2Counter}. ${block.text}`;
          return (
            <h3
              key={idx}
              id={block.id}
              className={`scroll-mt-6 text-[13.5px] font-bold uppercase tracking-[0.06em] pt-5 pb-1.5 border-b ${ruleSubtle} ${ink}`}
            >
              {renderInlineMarkdown(numbered, onOpenLink)}
            </h3>
          );
        }
        if (block.type === "h3") {
          h3Counter += 1;
          const numbered =
            hasLeadingNumber(block.text) || h2Counter === 0
              ? block.text
              : `${h2Counter}.${h3Counter} ${block.text}`;
          return (
            <h4
              key={idx}
              id={block.id}
              className={`scroll-mt-6 text-[14.5px] font-bold italic pt-2.5 ${ink}`}
            >
              {renderInlineMarkdown(numbered, onOpenLink)}
            </h4>
          );
        }
        if (block.type === "blockquote") {
          return (
            <blockquote
              key={idx}
              className={`pl-4 pr-2 py-0.5 border-l-2 ${ruleSubtle} italic ${inkMuted} my-1`}
            >
              {block.lines.map((qLine, qIdx) => (
                <p key={qIdx}>{renderInlineMarkdown(qLine, onOpenLink)}</p>
              ))}
            </blockquote>
          );
        }
        if (block.type === "code") {
          return (
            <pre
              key={idx}
              className={`border-y ${ruleSubtle} ${codeBg} px-4 py-3 overflow-x-auto font-mono text-[12px] leading-5`}
            >
              <code>{block.code}</code>
            </pre>
          );
        }
        if (block.type === "table") {
          return (
            <div key={idx} className="overflow-x-auto my-2">
              <table className={`w-full border-collapse text-left text-[13.5px] border-t-2 border-b-2 ${ruleStrong}`}>
                <thead className={`border-b ${ruleSubtle}`}>
                  <tr>
                    {block.headers.map((h, hIdx) => (
                      <th key={hIdx} className={`px-3 py-2 font-bold ${ink}`}>
                        {renderInlineMarkdown(h, onOpenLink)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx > 0 ? `border-t ${ruleSubtle}` : ""}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className={`px-3 py-2 align-top ${ink}`}>
                          {renderInlineMarkdown(cell, onOpenLink)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === "ul") {
          return (
            <ul key={idx} className="list-disc pl-7 space-y-1.5">
              {block.items.map((item, iIdx) => (
                <li key={iIdx}>{renderInlineMarkdown(item, onOpenLink)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "ol") {
          return (
            <ol key={idx} className="list-decimal pl-7 space-y-1.5">
              {block.items.map((item, iIdx) => (
                <li key={iIdx}>{renderInlineMarkdown(item, onOpenLink)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className={`text-justify [hyphens:auto] ${ink}`}>
            {renderInlineMarkdown(block.text, onOpenLink)}
          </p>
        );
      })}
    </div>
  );
}

const OMNI_MODES: Array<{
  id: OmniSearchMode;
  label: string;
  icon: string;
  placeholder: string;
}> = [
  {
    id: "tabs",
    label: "Ask Tabs",
    icon: "tab_search",
    placeholder: "Search tabs or ask Axiom AI...",
  },
  {
    id: "web",
    label: "Web",
    icon: "travel_explore",
    placeholder: "Search the web or enter a URL...",
  },
  {
    id: "research",
    label: "Deep Research",
    icon: "axiom-ai",
    placeholder: "Enter a topic for deep multi-source research...",
  },
];

export function WorkspaceOverview({
  activeWorkspace,
  workspaceTabs,
  folders,
  query,
  onQueryChange,
  homeSearchInputRef,
  isDark,
  onAskAI,
  onOpenUrl,
  onAddTab,
  onSplitTab,
  onSelectTab,
  onCloseTab,
  onTogglePinTab,
  onEditWorkspace,
  onSummarizeWorkspace,
  onExportSnapshot,
  onImportSnapshot,
  workspaces,
  tabCountByWorkspace,
  onSelectWorkspace,
  onCreateWorkspace,
  onMoveTabToWorkspace,
  onMoveTabToFolder,
  embeddedSidebar,
  reports,
  clips,
  onRunDeepResearch,
  onDeleteReport,
  onExportReport,
  onAddClip,
  onDeleteClip,
  searchEngineId,
  onOpenWorkspacePdf,
}: WorkspaceOverviewProps) {
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [searchMode, setSearchMode] = useState<OmniSearchMode>("tabs");
  const [activeReport, setActiveReport] = useState<ResearchReport | null>(null);
  const [reportPaperTheme, setReportPaperTheme] = useState<"paper" | "dark">("paper");
  const [copiedReportId, setCopiedReportId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: "report" | "clip" | "file";
    id: string;
    label: string;
    closeLightbox?: boolean;
  } | null>(null);
  const [openMenu, setOpenMenu] = useState<{
    tabId: number;
    x: number;
    y: number;
  } | null>(null);
  const [isAddingClip, setIsAddingClip] = useState(false);
  const [newClipQuote, setNewClipQuote] = useState("");
  const [newClipSource, setNewClipSource] = useState("");
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);

  function handleSaveManualClip() {
    const quote = newClipQuote.trim();
    if (!quote) return;
    const sourceRaw = newClipSource.trim();
    const isUrl = /^https?:\/\//i.test(sourceRaw);
    const sourceUrl = isUrl ? sourceRaw : "axiom://workspaces";
    const sourceTitle = sourceRaw || `${activeWorkspace.name} Note`;
    if (onAddClip) {
      onAddClip(quote, sourceTitle, sourceUrl);
    } else {
      researchStore.addClip({
        workspaceId: activeWorkspace.id,
        quote,
        sourceTitle,
        sourceUrl,
      });
    }
    setNewClipQuote("");
    setNewClipSource("");
    setIsAddingClip(false);
  }
  const openMenuRef = useRef<HTMLDivElement | null>(null);
  const openMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const snapshotInputRef = useRef<HTMLInputElement | null>(null);
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [isFilesDragOver, setIsFilesDragOver] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    meta: WorkspaceFileMeta;
    objectUrl: string;
  } | null>(null);

  const {
    files: workspaceFiles,
    error: filesError,
    clearError: clearFilesError,
    addFiles: addWorkspaceFiles,
    removeFile: removeWorkspaceFile,
    getFileRecord: getWorkspaceFileRecord,
  } = useWorkspaceFiles(activeWorkspace.id);

  const filteredWorkspaceFiles = useMemo(() => {
    if (searchMode !== "tabs") return workspaceFiles;
    const q = query.trim().toLowerCase();
    if (!q) return workspaceFiles;
    return workspaceFiles.filter((f) => f.name.toLowerCase().includes(q));
  }, [workspaceFiles, query, searchMode]);

  useEffect(() => {
    if (!lightboxState) return;
    const urlToRevoke = lightboxState.objectUrl;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setLightboxState(null);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      URL.revokeObjectURL(urlToRevoke);
    };
  }, [lightboxState]);

  function formatFileSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    let value = bytes;
    let idx = 0;
    while (value >= 1024 && idx < units.length - 1) {
      value /= 1024;
      idx += 1;
    }
    return `${value < 10 && idx > 0 ? value.toFixed(1) : Math.round(value)} ${units[idx]}`;
  }

  function fileKindIcon(file: WorkspaceFileMeta): string {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (file.kind === "pdf") return "picture_as_pdf";
    if (file.kind === "image") return "image";
    if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext) || file.mimeType.startsWith("video/")) return "movie";
    if (["mp3", "wav", "ogg", "m4a", "flac"].includes(ext) || file.mimeType.startsWith("audio/")) return "audio_file";
    if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "folder_zip";
    if (["js", "ts", "tsx", "jsx", "py", "html", "css", "json", "xml", "yml", "yaml"].includes(ext)) return "code";
    if (file.kind === "document") return "description";
    return "insert_drive_file";
  }

  async function triggerFileDownload(file: WorkspaceFileMeta) {
    const rec = await getWorkspaceFileRecord(file.id);
    if (!rec) return;
    const url = URL.createObjectURL(rec.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleOpenWorkspaceFile(file: WorkspaceFileMeta, askAi = false) {
    const rec = await getWorkspaceFileRecord(file.id);
    if (!rec) return;
    if (file.kind === "image") {
      const objectUrl = URL.createObjectURL(rec.blob);
      setLightboxState({ meta: file, objectUrl });
      return;
    }
    if (file.kind === "pdf" && onOpenWorkspacePdf) {
      onOpenWorkspacePdf(file.name, rec.blob, askAi);
      return;
    }
    const url = URL.createObjectURL(rec.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const researchStore = useWorkspaceResearch();
  const workspaceReports = useMemo(
    () => reports ?? researchStore.getWorkspaceReports(activeWorkspace.id),
    [reports, researchStore, activeWorkspace.id],
  );
  const workspaceClips = useMemo(
    () => clips ?? researchStore.getWorkspaceClips(activeWorkspace.id),
    [clips, researchStore, activeWorkspace.id],
  );

  useEffect(() => {
    if (!activeReport) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setActiveReport(null);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [activeReport]);

  const currentActiveReport = useMemo(() => {
    if (!activeReport) return null;
    return workspaceReports.find((r) => r.id === activeReport.id) ?? null;
  }, [activeReport, workspaceReports]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (openMenuRef.current?.contains(target) ||
          openMenuTriggerRef.current?.contains(target))
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpenMenu(null);
      }
    };
    const onScroll = (event: Event) => {
      if (
        event.target instanceof Node &&
        openMenuRef.current?.contains(event.target)
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const onResize = () => {
      setOpenMenu(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [openMenu]);

  const activeTabs = useMemo(
    () => workspaceTabs.filter((t) => !t.closing),
    [workspaceTabs],
  );

  const openContentTabs = useMemo(
    () =>
      activeTabs.filter(
        (t) =>
          t.internalPage !== "workspaces" &&
          Boolean(t.initialUrl || t.internalPage),
      ),
    [activeTabs],
  );

  const pinnedTabCount = useMemo(
    () => openContentTabs.filter((t) => Boolean(t.pinned)).length,
    [openContentTabs],
  );

  const webTabCount = useMemo(
    () => activeTabs.filter((t) => Boolean(t.initialUrl && !t.internalPage)).length,
    [activeTabs],
  );

  const workspaceFolders = useMemo(
    () => folders.filter((f) => f.workspaceId === activeWorkspace.id),
    [folders, activeWorkspace.id],
  );

  const folderById = useMemo(() => {
    const map = new Map<string, TabFolder>();
    for (const folder of workspaceFolders) {
      map.set(folder.id, folder);
    }
    return map;
  }, [workspaceFolders]);

  const folderTabCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tab of openContentTabs) {
      if (tab.folderId) {
        counts.set(tab.folderId, (counts.get(tab.folderId) ?? 0) + 1);
      }
    }
    return counts;
  }, [openContentTabs]);

  const hasFilterPills = pinnedTabCount > 0 || workspaceFolders.length > 0;

  const effectiveFilter = useMemo(() => {
    if (activeFilter === "all") return "all";
    if (activeFilter === "pinned") return pinnedTabCount > 0 ? "pinned" : "all";
    return folderById.has(activeFilter) ? activeFilter : "all";
  }, [activeFilter, pinnedTabCount, folderById]);

  const filteredTabs = useMemo(() => {
    const byFolder =
      effectiveFilter === "all"
        ? openContentTabs
        : effectiveFilter === "pinned"
          ? openContentTabs.filter((t) => Boolean(t.pinned))
          : openContentTabs.filter((t) => t.folderId === effectiveFilter);
    if (searchMode !== "tabs") return byFolder;
    const q = query.trim().toLowerCase();
    if (!q) return byFolder;
    return byFolder.filter(
      (t) =>
        (t.title || "").toLowerCase().includes(q) ||
        (t.url || t.initialUrl || "").toLowerCase().includes(q),
    );
  }, [effectiveFilter, openContentTabs, query, searchMode]);

  function openExternalLink(url: string) {
    if (onOpenUrl) {
      onOpenUrl(url);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handleDeleteReport(reportId: string) {
    if (onDeleteReport) {
      onDeleteReport(reportId);
    } else {
      researchStore.deleteReport(reportId);
    }
    setActiveReport((prev) => (prev?.id === reportId ? null : prev));
  }

  function handleExportReport(report: ResearchReport) {
    if (onExportReport) {
      onExportReport(report);
    } else {
      exportResearchReportMarkdown(report);
    }
  }

  function handleDeleteClip(clipId: string) {
    if (onDeleteClip) {
      onDeleteClip(clipId);
    } else {
      researchStore.deleteClip(clipId);
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    if (searchMode === "research") {
      if (onRunDeepResearch) {
        onRunDeepResearch(trimmed);
      } else {
        onAskAI(trimmed);
      }
      onQueryChange("");
      return;
    }

    if (searchMode === "web") {
      if (onOpenUrl) {
        if (isUrlLike(trimmed)) {
          onOpenUrl(trimmed);
        } else {
          onOpenUrl(buildSearchUrl(searchEngineId ?? "google", trimmed));
        }
      } else {
        onAskAI(trimmed);
      }
      onQueryChange("");
      return;
    }

    if (filteredTabs.length > 0) {
      onSelectTab(filteredTabs[0].id);
      onQueryChange("");
      return;
    }
    if (onOpenUrl && isUrlLike(trimmed)) {
      onOpenUrl(trimmed);
      onQueryChange("");
      return;
    }
    onAskAI(trimmed);
    onQueryChange("");
  }

  const activeOmniMode = OMNI_MODES.find((mode) => mode.id === searchMode) ?? OMNI_MODES[0];

  function handleCardKeyDown(e: KeyboardEvent<HTMLDivElement>, tabId: number) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectTab(tabId);
    }
  }

  return (
    <div className="flex-1 flex min-h-0 w-full bg-surface overflow-hidden">
      {embeddedSidebar}
      <main className="flex-1 min-w-0 flex flex-col min-h-0 bg-surface overflow-hidden">
      {/* Top Workspace Header Bar */}
      <header className="w-full px-6 py-3 border-b border-outline-subtle/60 flex items-center justify-between gap-4 shrink-0 bg-surface">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{
              backgroundColor: activeWorkspace.color,
              boxShadow: `0 0 10px ${activeWorkspace.color}66`,
            }}
            aria-hidden="true"
          />
          <span className="font-title text-[14px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
            {activeWorkspace.name} Workspace
          </span>
          <span className="font-body text-body-sm text-on-surface-variant tabular-nums shrink-0">
            ·{" "}
            {openContentTabs.length === 0
              ? "0 open tabs"
              : `${openContentTabs.length} ${openContentTabs.length === 1 ? "tab" : "tabs"}`}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            title="Workspace state is saved locally"
            className="hidden sm:inline-flex items-center gap-1.5 bg-surface-container-low border border-outline-subtle/70 rounded-full px-2.5 py-0.5 text-[11px] font-label text-on-surface-variant"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${isDark ? "bg-emerald-400" : "bg-emerald-600"}`}
              aria-hidden="true"
            />
            Saved locally
          </span>

          {activeWorkspace.isolatedSession && (
            <span
              title="Separate cookies and logins for this workspace"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container-low border border-outline-subtle/70 text-[11px] font-label text-on-surface-variant"
            >
              <span className="material-symbols-outlined text-[13px] text-primary" aria-hidden="true">shield_person</span>
              Isolated
            </span>
          )}

          {webTabCount >= 2 && (
            <button
              type="button"
              onClick={onSummarizeWorkspace}
              className="tactile-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 hover:border-outline-focus/40 font-label text-[12px] text-on-surface-variant hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <AxiomAiIcon size={14} className="text-primary shrink-0" />
              <span>Summarize</span>
            </button>
          )}

          {onExportSnapshot && (
            <button
              type="button"
              onClick={onExportSnapshot}
              title="Export snapshot"
              aria-label="Export snapshot"
              className="tactile-press w-7 h-7 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                download
              </span>
            </button>
          )}

          {onImportSnapshot && (
            <>
              <input
                ref={snapshotInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportSnapshot(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => snapshotInputRef.current?.click()}
                title="Import snapshot"
                aria-label="Import snapshot"
                className="tactile-press w-7 h-7 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  upload_file
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onEditWorkspace(activeWorkspace)}
            title="Edit workspace"
            aria-label="Edit workspace"
            className="tactile-press w-7 h-7 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              tune
            </span>
          </button>
        </div>
      </header>

      {/* Top Workspace Switcher Strip (shown only when no embedded sidebar is rendered) */}
      {!embeddedSidebar && workspaces && workspaces.length > 0 && (
        <nav
          aria-label="Workspace switcher"
          className="w-full px-6 py-2 border-b border-outline-subtle/50 bg-surface-container-low/40 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0"
        >
          {workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspace.id;
            const count =
              tabCountByWorkspace?.[ws.id] ?? (isActive ? openContentTabs.length : 0);

            return (
              <button
                key={ws.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectWorkspace?.(ws.id)}
                style={
                  isActive
                    ? {
                        backgroundColor: `${ws.color}1c`,
                        borderColor: `${ws.color}66`,
                      }
                    : undefined
                }
                className={`tactile-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-label text-[12px] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  isActive
                    ? "text-on-surface font-medium"
                    : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ws.color }}
                  aria-hidden="true"
                />
                <span
                  className="material-symbols-outlined text-[14px] shrink-0"
                  style={isActive ? { color: ws.color } : undefined}
                  aria-hidden="true"
                >
                  {ws.icon}
                </span>
                <span>{ws.name}</span>
                <span className="text-[11px] opacity-75 tabular-nums">{count}</span>
                {ws.isolatedSession && (
                  <span
                    className="material-symbols-outlined text-[13px] text-primary shrink-0"
                    title="Isolated session"
                    aria-hidden="true"
                  >
                    shield_person
                  </span>
                )}
              </button>
            );
          })}

          {onCreateWorkspace && (
            <button
              type="button"
              onClick={onCreateWorkspace}
              className="tactile-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-outline-subtle/80 hover:border-outline-focus/50 bg-transparent hover:bg-surface-container font-label text-[12px] text-on-surface-variant hover:text-on-surface whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                add
              </span>
              <span>New</span>
            </button>
          )}
        </nav>
      )}

      {/* Scrollable Workspace Overview Canvas */}
      <div className="ws-view-fade flex-1 overflow-y-auto overflow-x-hidden px-6 py-8 flex flex-col items-center relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[340px]"
          style={{
            background: "radial-gradient(640px 260px at 50% 0%, rgb(var(--c-primary) / 0.08), transparent 72%)",
          }}
        />

        <div className="relative z-10 w-full max-w-4xl flex flex-col gap-8">
          {/* Upgraded Omni-Search Bar with Mode Chips */}
          <section aria-label="Workspace omni-search" className="w-full max-w-2xl mx-auto flex flex-col items-center gap-2.5">
            <form
              role="search"
              onSubmit={handleSearchSubmit}
              className="w-full flex items-center gap-2.5 h-12 px-4 rounded-2xl bg-surface-container-low/95 hover:bg-surface-container border border-outline-subtle focus-within:border-outline-focus focus-within:ring-2 focus-within:ring-outline-focus/20 transition-all shadow-[0_8px_24px_-14px_rgba(15,23,42,0.22)]"
            >
              <span
                className={`material-symbols-outlined text-[18px] shrink-0 transition-colors ${
                  searchMode === "research" ? "text-primary" : "text-on-surface-variant"
                }`}
                aria-hidden="true"
              >
                {activeOmniMode.icon}
              </span>
              <input
                ref={homeSearchInputRef}
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder={activeOmniMode.placeholder}
                aria-label={activeOmniMode.placeholder}
                className="flex-1 min-w-0 bg-transparent border-0 p-0 font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
              />
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => onQueryChange("")}
                  aria-label="Clear search"
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const trimmed = query.trim();
                  if (searchMode === "research") {
                    if (trimmed) {
                      if (onRunDeepResearch) {
                        onRunDeepResearch(trimmed);
                      } else {
                        onAskAI(trimmed);
                      }
                      onQueryChange("");
                    } else {
                      setSearchMode("research");
                      homeSearchInputRef.current?.focus();
                    }
                    return;
                  }
                  if (searchMode === "web" && trimmed && onOpenUrl) {
                    onOpenUrl(
                      isUrlLike(trimmed)
                        ? trimmed
                        : buildSearchUrl(searchEngineId ?? "google", trimmed),
                    );
                    onQueryChange("");
                    return;
                  }
                  onAskAI(
                    trimmed ||
                      `Summarize the key topics and main points across all open tabs in the ${activeWorkspace.name} workspace.`,
                  );
                  if (trimmed) onQueryChange("");
                }}
                title={
                  searchMode === "research"
                    ? "Run Deep Research"
                    : searchMode === "web"
                      ? "Search the Web"
                      : "Ask Axiom AI"
                }
                aria-label={
                  searchMode === "research"
                    ? "Run Deep Research"
                    : searchMode === "web"
                      ? "Search the Web"
                      : "Ask Axiom AI"
                }
                className="tactile-press w-8 h-8 rounded-xl inline-flex items-center justify-center text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
              >
                {searchMode === "research" ? (
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    arrow_forward
                  </span>
                ) : (
                  <AxiomAiIcon size={17} className="shrink-0" />
                )}
              </button>
            </form>

            <div
              role="group"
              aria-label="Search mode"
              className="flex items-center justify-center gap-1.5 flex-wrap"
            >
              {OMNI_MODES.map((mode) => {
                const isSelected = searchMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSearchMode(mode.id);
                      homeSearchInputRef.current?.focus();
                    }}
                    className={`tactile-press inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-label text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                      isSelected
                        ? "bg-primary/12 border-primary/40 text-on-surface font-medium"
                        : "bg-surface-container-low border-outline-subtle text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                    }`}
                  >
                    {mode.icon === "axiom-ai" ? (
                      <AxiomAiIcon
                        size={14}
                        className={`shrink-0 ${isSelected ? "text-primary" : "text-on-surface-variant"}`}
                      />
                    ) : (
                      <span
                        className={`material-symbols-outlined text-[13px] ${
                          isSelected ? "text-primary" : "text-on-surface-variant"
                        }`}
                        aria-hidden="true"
                      >
                        {mode.icon}
                      </span>
                    )}
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Research Reports Bento Section */}
          <section aria-labelledby="research-reports-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 flex-wrap px-1">
              <div className="flex items-center gap-2">
                <AxiomAiIcon size={16} className="text-primary shrink-0" />
                <h2
                  id="research-reports-heading"
                  className="font-label text-label-md text-neutral-90"
                >
                  Research Reports
                </h2>
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                  {workspaceReports.length}
                </span>
              </div>
            </div>

            {workspaceReports.length === 0 ? (
              <div className="rounded-xl bg-surface-container-low/75 border border-dashed border-outline-subtle px-6 py-5 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <AxiomAiIcon size={20} className="text-primary shrink-0" />
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <h3 className="font-title text-[13.5px] font-medium text-on-surface">
                    No research reports saved yet
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Select Deep Research in the search bar above to generate structured documentation reports for this workspace.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {workspaceReports.map((report) => (
                  <article
                    key={report.id}
                    className="group rounded-xl bg-surface-container-low/90 hover:bg-surface-container border border-outline-subtle hover:border-outline-focus/45 p-4 flex flex-col gap-3 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/12 border border-primary/25 font-label text-[10.5px] font-medium text-primary shrink-0">
                        <AxiomAiIcon size={12} className="shrink-0" />
                        Deep Research
                      </span>

                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-label text-[11px] text-on-surface-variant truncate tabular-nums">
                          {report.sources.length > 0
                            ? `${report.sources.length} ${report.sources.length === 1 ? "source" : "sources"}`
                            : "No external citations"}{" "}
                          · {formatRelativeTime(report.updatedAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: "report",
                              id: report.id,
                              label: report.title,
                            })
                          }
                          aria-label={`Delete report ${report.title}`}
                          title="Delete report"
                          className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-red-500 hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                      <h3 className="font-title text-[14.5px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
                        {report.title}
                      </h3>
                      <p className="font-body text-body-sm text-on-surface-variant line-clamp-2">
                        {stripMarkdownForPreview(report.summary || "") || "No executive summary available."}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setActiveReport(report)}
                        className="tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container border border-outline-subtle hover:border-primary/40 hover:bg-surface-container-high font-label text-[12px] text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">
                          menu_book
                        </span>
                        <span>Read Report</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExportReport(report)}
                        className="tactile-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-transparent hover:bg-surface-container-high border border-outline-subtle/80 font-label text-[12px] text-on-surface-variant hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          download
                        </span>
                        <span>Export MD</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Open Tabs Visual Cards Grid */}
          {openContentTabs.length === 0 ? (
            <section aria-label="Workspace ready" className="w-full">
              <div className="rounded-xl bg-surface-container-low/70 border border-outline-subtle/70 px-6 py-8 flex flex-col items-center justify-center text-center gap-3">
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center border border-outline-subtle/60"
                  style={{
                    backgroundColor: `${activeWorkspace.color}18`,
                    color: activeWorkspace.color,
                  }}
                >
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    {activeWorkspace.icon}
                  </span>
                </div>
                <div className="flex flex-col gap-1 max-w-md">
                  <h2 className="font-title text-[14px] leading-5 font-medium tracking-[-0.01em] text-on-surface">
                    Your {activeWorkspace.name} workspace is ready
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Search above or open a site to see live tab previews here
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onAddTab?.()}
                    className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-subtle/80 hover:border-outline-focus/40 font-label text-[12px] text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      add
                    </span>
                    <span>New Tab</span>
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section aria-labelledby="open-tabs-heading" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 flex-wrap px-1">
                <div className="flex items-center gap-2">
                  <h2
                    id="open-tabs-heading"
                    className="font-label text-label-md text-neutral-90"
                  >
                    Open Tabs
                  </h2>
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                    {filteredTabs.length}
                  </span>
                </div>

                {hasFilterPills && (
                  <div
                    role="group"
                    aria-label="Filter open tabs"
                    className="flex items-center gap-1.5 flex-wrap"
                  >
                    <button
                      type="button"
                      aria-pressed={effectiveFilter === "all"}
                      onClick={() => setActiveFilter("all")}
                      style={
                        effectiveFilter === "all"
                          ? {
                              backgroundColor: "rgb(var(--c-primary) / 0.14)",
                              borderColor: "rgb(var(--c-primary) / 0.42)",
                            }
                          : undefined
                      }
                      className={`tactile-press inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                        effectiveFilter === "all"
                          ? "text-on-surface font-medium"
                          : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      <span>All</span>
                      <span className="opacity-70 tabular-nums">{openContentTabs.length}</span>
                    </button>

                    {pinnedTabCount > 0 && (
                      <button
                        type="button"
                        aria-pressed={effectiveFilter === "pinned"}
                        onClick={() => setActiveFilter("pinned")}
                        style={
                          effectiveFilter === "pinned"
                            ? {
                                backgroundColor: "rgb(var(--c-primary) / 0.14)",
                                borderColor: "rgb(var(--c-primary) / 0.42)",
                              }
                            : undefined
                        }
                        className={`tactile-press inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                          effectiveFilter === "pinned"
                            ? "text-on-surface font-medium"
                            : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                        }`}
                      >
                        <span
                          className="material-symbols-outlined text-[12px]"
                          style={
                            effectiveFilter === "pinned"
                              ? { color: "rgb(var(--c-primary))" }
                              : undefined
                          }
                          aria-hidden="true"
                        >
                          keep
                        </span>
                        <span>Pinned</span>
                        <span className="opacity-70 tabular-nums">{pinnedTabCount}</span>
                      </button>
                    )}

                    {workspaceFolders.map((folder) => {
                      const isActive = effectiveFilter === folder.id;
                      const count = folderTabCounts.get(folder.id) ?? 0;

                      return (
                        <button
                          key={folder.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => setActiveFilter(folder.id)}
                          style={
                            isActive
                              ? {
                                  backgroundColor: "rgb(var(--c-primary) / 0.14)",
                                  borderColor: "rgb(var(--c-primary) / 0.42)",
                                }
                              : undefined
                          }
                          className={`tactile-press inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                            isActive
                              ? "text-on-surface font-medium"
                              : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                          }`}
                        >
                          <span
                            className="material-symbols-outlined text-[12px]"
                            style={isActive ? { color: "rgb(var(--c-primary))" } : undefined}
                            aria-hidden="true"
                          >
                            folder
                          </span>
                          <span>{folder.name}</span>
                          <span className="opacity-70 tabular-nums">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {filteredTabs.length === 0 ? (
                <div className="rounded-xl bg-surface-container-low/60 border border-outline-subtle/60 px-6 py-8 text-center">
                  <p className="font-body text-body-sm text-on-surface-variant">
                    No open tabs match this filter.
                  </p>
                </div>
              ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredTabs.map((tab, idx) => {
                  const tabTitle = getTabTitle(tab);
                  const tabUrl = getTabUrl(tab);
                  const tabSubtitle = getTabSubtitle(tab);
                  const folder = tab.folderId ? folderById.get(tab.folderId) : undefined;
                  const internalInfo = tab.internalPage
                    ? INTERNAL_PAGE_INFO[tab.internalPage]
                    : undefined;
                  const pillLabel = folder
                    ? folder.name
                    : tab.pinned
                      ? "Pinned"
                      : null;
                  const showMetaBadges = Boolean(
                    pillLabel || tab.audible || tab.muted || tab.sleeping,
                  );

                  return (
                    <div
                      key={tab.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectTab(tab.id)}
                      onKeyDown={(e) => handleCardKeyDown(e, tab.id)}
                      style={{ animationDelay: `${Math.min(idx * 40, 240)}ms` }}
                      className={`ws-card-enter tactile-press group relative rounded-xl bg-surface-container-low/85 hover:bg-surface-container border border-outline-subtle/80 hover:border-outline-focus/45 p-3.5 flex flex-col gap-3 text-left cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                        openMenu?.tabId === tab.id ? "z-30" : "z-0"
                      }`}
                    >
                      {/* Visual Preview Box */}
                      <div className="h-28 w-full rounded-lg bg-surface border border-outline-subtle/60 relative p-3 flex flex-col justify-between">
                        <div className="absolute inset-0 rounded-lg overflow-hidden pointer-events-none">
                          {tab.thumbnail ? (
                            <>
                              <img
                                src={tab.thumbnail}
                                alt=""
                                className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                              />
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/20"
                              />
                            </>
                          ) : (
                            <>
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 top-0 h-10"
                                style={{
                                  background: "linear-gradient(180deg, rgb(var(--c-primary) / 0.1) 0%, transparent 100%)",
                                }}
                              />

                              <CardPreviewWireframe
                                variant={tab.id % 3}
                                color="rgb(var(--c-primary))"
                              />
                            </>
                          )}

                          {tab.loading && (
                            <div
                              aria-hidden="true"
                              className="absolute inset-x-0 bottom-0 h-[2px] bg-transparent overflow-hidden"
                            >
                              <div className="loading-sweep-bar h-full w-2/5" />
                            </div>
                          )}
                        </div>

                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <span className="w-7 h-7 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center shrink-0">
                            {tab.loading ? (
                              <span
                                className="material-symbols-outlined text-[15px] text-primary is-spinning"
                                aria-hidden="true"
                              >
                                progress_activity
                              </span>
                            ) : internalInfo ? (
                              <span
                                className="material-symbols-outlined text-[15px] text-primary"
                                aria-hidden="true"
                              >
                                {internalInfo.icon}
                              </span>
                            ) : (
                              <SiteFavicon
                                url={tabUrl}
                                favicon={tab.favicon}
                                className="w-4 h-4 rounded-sm object-contain"
                                iconClassName="text-[15px] text-on-surface-variant"
                              />
                            )}
                          </span>

                          <div className="flex items-center gap-1 shrink-0">
                            {onSplitTab && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSplitTab(tab.id);
                                }}
                                aria-label={`Open ${tabTitle} in split view`}
                                title="Open in Split View"
                                className="w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                              >
                                <span
                                  className="material-symbols-outlined text-[13px]"
                                  aria-hidden="true"
                                >
                                  vertical_split
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePinTab(tab.id);
                              }}
                              aria-label={tab.pinned ? `Unpin ${tabTitle}` : `Pin ${tabTitle}`}
                              aria-pressed={Boolean(tab.pinned)}
                              title={tab.pinned ? "Unpin tab" : "Pin tab"}
                              className={`w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                tab.pinned
                                  ? "opacity-90"
                                  : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                              }`}
                              style={
                                tab.pinned
                                  ? {
                                      color: "rgb(var(--c-primary))",
                                      borderColor: "rgb(var(--c-primary) / 0.4)",
                                    }
                                  : undefined
                              }
                            >
                              <span
                                className="material-symbols-outlined text-[13px]"
                                aria-hidden="true"
                              >
                                keep
                              </span>
                            </button>

                            {(onMoveTabToFolder || onMoveTabToWorkspace) && (
                              <div
                                className="relative"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  ref={openMenu?.tabId === tab.id ? openMenuTriggerRef : undefined}
                                  type="button"
                                  aria-label={`More actions for ${tabTitle}`}
                                  aria-haspopup="menu"
                                  aria-expanded={openMenu?.tabId === tab.id}
                                  title="More actions"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setOpenMenu((prev) =>
                                      prev?.tabId === tab.id
                                        ? null
                                        : { tabId: tab.id, x: rect.right, y: rect.bottom },
                                    );
                                  }}
                                  className={`w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                    openMenu?.tabId === tab.id
                                      ? "opacity-100"
                                      : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                                  }`}
                                >
                                  <span
                                    className="material-symbols-outlined text-[13px]"
                                    aria-hidden="true"
                                  >
                                    more_horiz
                                  </span>
                                </button>

                                {openMenu?.tabId === tab.id &&
                                  createPortal(
                                    <div
                                      ref={openMenuRef}
                                      role="menu"
                                      onClick={(e) => e.stopPropagation()}
                                      onKeyDown={(e) => e.stopPropagation()}
                                      style={{
                                        position: "fixed",
                                        left: Math.min(Math.max(8, openMenu.x - 196), window.innerWidth - 204),
                                        top: Math.min(Math.max(8, openMenu.y + 6), Math.max(8, window.innerHeight - 280)),
                                        maxHeight: "calc(100vh - 16px)",
                                        overflowY: "auto",
                                      }}
                                      className="aether-menu-panel !w-[196px] z-[9999] rounded-lg bg-surface-container border border-outline-subtle shadow-[0_14px_34px_-10px_rgba(0,0,0,0.65)] py-1 flex flex-col"
                                    >
                                      {onMoveTabToFolder &&
                                        (workspaceFolders.length > 0 || tab.folderId) && (
                                          <>
                                            <div className="px-2.5 py-1 font-label text-[10px] uppercase tracking-wider text-on-surface-variant/80">
                                              Move to Folder
                                            </div>
                                            {workspaceFolders
                                              .filter((f) => f.id !== tab.folderId)
                                              .map((f) => (
                                                <button
                                                  key={f.id}
                                                  type="button"
                                                  role="menuitem"
                                                  onClick={() => {
                                                    onMoveTabToFolder(tab.id, f.id);
                                                    setOpenMenu(null);
                                                  }}
                                                  className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container-high focus:bg-surface-container-high outline-none focus:outline-none focus-visible:outline-none transition-colors"
                                                >
                                                  <span
                                                    className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0"
                                                    aria-hidden="true"
                                                  >
                                                    folder
                                                  </span>
                                                  <span className="truncate">{f.name}</span>
                                                </button>
                                              ))}
                                            {tab.folderId && (
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  onMoveTabToFolder(tab.id, undefined);
                                                  setOpenMenu(null);
                                                }}
                                                className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container-high focus:bg-surface-container-high outline-none focus:outline-none focus-visible:outline-none transition-colors"
                                              >
                                                <span
                                                  className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0"
                                                  aria-hidden="true"
                                                >
                                                  folder_off
                                                </span>
                                                <span>Remove from folder</span>
                                              </button>
                                            )}
                                          </>
                                        )}

                                      {onMoveTabToWorkspace &&
                                        (workspaces ?? []).some((ws) => ws.id !== activeWorkspace.id) && (
                                          <>
                                            {onMoveTabToFolder &&
                                              (workspaceFolders.length > 0 || tab.folderId) && (
                                                <div className="my-1 h-px bg-outline-subtle/60" />
                                              )}
                                            <div className="px-2.5 py-1 font-label text-[10px] uppercase tracking-wider text-on-surface-variant/80">
                                              Move to Workspace
                                            </div>
                                            {(workspaces ?? [])
                                              .filter((ws) => ws.id !== activeWorkspace.id)
                                              .map((ws) => (
                                                <button
                                                  key={ws.id}
                                                  type="button"
                                                  role="menuitem"
                                                  onClick={() => {
                                                    onMoveTabToWorkspace(tab.id, ws.id);
                                                    setOpenMenu(null);
                                                  }}
                                                  className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container-high focus:bg-surface-container-high outline-none focus:outline-none focus-visible:outline-none transition-colors"
                                                >
                                                  <span
                                                    className="material-symbols-outlined text-[14px] shrink-0"
                                                    style={{ color: ws.color }}
                                                    aria-hidden="true"
                                                  >
                                                    {ws.icon}
                                                  </span>
                                                  <span className="truncate">{ws.name}</span>
                                                </button>
                                              ))}
                                          </>
                                        )}
                                    </div>,
                                    document.body,
                                  )}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCloseTab(tab.id);
                              }}
                              aria-label={`Close ${tabTitle}`}
                              title="Close tab"
                              className="w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                            >
                              <span
                                className="material-symbols-outlined text-[13px]"
                                aria-hidden="true"
                              >
                                close
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Card Meta */}
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <h3 className="font-title text-[13.5px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
                          {tabTitle}
                        </h3>

                        {showMetaBadges && (
                          <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                            {pillLabel && (
                              <span className="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 font-label text-[11px] text-on-surface-variant">
                                {folder ? (
                                  <span
                                    className="material-symbols-outlined text-[12px] shrink-0 text-primary"
                                    aria-hidden="true"
                                  >
                                    folder
                                  </span>
                                ) : (
                                  <span
                                    className="material-symbols-outlined text-[12px] shrink-0 text-primary"
                                    aria-hidden="true"
                                  >
                                    keep
                                  </span>
                                )}
                                <span className="truncate">{pillLabel}</span>
                              </span>
                            )}

                            {(tab.audible || tab.muted) && (
                              <span
                                title={tab.muted ? "Muted" : "Playing audio"}
                                className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 text-on-surface-variant shrink-0"
                              >
                                <span
                                  className="material-symbols-outlined text-[12px]"
                                  aria-hidden="true"
                                >
                                  {tab.muted ? "volume_off" : "volume_up"}
                                </span>
                              </span>
                            )}

                            {tab.sleeping && (
                              <span
                                title="Tab is sleeping to save memory"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 font-label text-[11px] text-on-surface-variant shrink-0"
                              >
                                <span
                                  className="material-symbols-outlined text-[12px]"
                                  aria-hidden="true"
                                >
                                  bedtime
                                </span>
                                <span>Sleeping</span>
                              </span>
                            )}
                          </div>
                        )}

                        {tabSubtitle && (
                          <p className="font-body text-body-sm text-on-surface-variant truncate">
                            {tabSubtitle}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </section>
          )}

          {/* Files & Media Section (IndexedDB per workspace) */}
          <section
            aria-labelledby="workspace-files-heading"
            onDragOver={(e) => {
              if (!e.dataTransfer?.types?.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              if (!isFilesDragOver) setIsFilesDragOver(true);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setIsFilesDragOver(false);
            }}
            onDrop={(e) => {
              const dropped = e.dataTransfer?.files;
              if (!dropped || dropped.length === 0) return;
              e.preventDefault();
              e.stopPropagation();
              setIsFilesDragOver(false);
              void addWorkspaceFiles(dropped);
            }}
            className={`flex flex-col gap-3 rounded-2xl transition-colors ${
              isFilesDragOver ? "ring-2 ring-dashed ring-primary bg-primary/5 p-2 -m-2" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[15px] text-on-surface-variant" aria-hidden="true">
                  folder_open
                </span>
                <h2
                  id="workspace-files-heading"
                  className="font-label text-label-md text-neutral-90"
                >
                  Files &amp; Media
                </h2>
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                  {filteredWorkspaceFiles.length}
                </span>
              </div>

              <input
                ref={fileUploadInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const list = e.target.files;
                  if (list && list.length > 0) {
                    void addWorkspaceFiles(list);
                  }
                  e.target.value = "";
                }}
              />
              {filteredWorkspaceFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => fileUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-subtle font-label text-label-sm text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    add
                  </span>
                  Add Files
                </button>
              )}
            </div>

            {filesError && (
              <div
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 flex items-center justify-between gap-3 text-red-600 dark:text-red-400 font-body text-[12.5px]"
              >
                <span className="min-w-0">{filesError}</span>
                <button
                  type="button"
                  onClick={clearFilesError}
                  aria-label="Dismiss file error"
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-red-500/15 shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
                </button>
              </div>
            )}

            {filteredWorkspaceFiles.length === 0 ? (
              <button
                type="button"
                onClick={() => fileUploadInputRef.current?.click()}
                className={`w-full rounded-xl border border-dashed px-4 py-5 flex items-center justify-between gap-3 text-left transition-colors ${
                  isFilesDragOver
                    ? "border-primary bg-primary/10 text-on-surface"
                    : "border-outline-subtle bg-surface-container-low/60 hover:bg-surface-container-low text-on-surface-variant"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="material-symbols-outlined text-[20px] text-primary shrink-0" aria-hidden="true">
                    upload_file
                  </span>
                  <p className="font-body text-body-sm">
                    Drop images, PDFs, or any files here to keep them in this workspace.
                  </p>
                </div>
                <span className="shrink-0 font-label text-label-sm text-primary">
                  + Add Files
                </span>
              </button>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredWorkspaceFiles.map((file) => {
                  const isImage = file.kind === "image";
                  const isPdf = file.kind === "pdf";
                  return (
                    <article
                      key={file.id}
                      onClick={() => void handleOpenWorkspaceFile(file, false)}
                      className="group rounded-xl bg-surface-container-low/90 hover:bg-surface-container border border-outline-subtle overflow-hidden flex flex-col cursor-pointer transition-colors"
                    >
                      {isImage && file.thumbnailDataUrl ? (
                        <div className="h-40 w-full bg-surface-container-high/55 p-2 flex items-center justify-center overflow-hidden">
                          <img
                            src={file.thumbnailDataUrl}
                            alt={file.name}
                            className="max-w-full max-h-full object-contain rounded-md group-hover:scale-[1.02] transition-transform duration-200 motion-reduce:transition-none"
                          />
                        </div>
                      ) : (
                        <div
                          className={`h-24 w-full flex items-center justify-center ${
                            isPdf
                              ? "bg-red-500/10 text-red-600 dark:text-red-400"
                              : "bg-surface-container-high/60 text-on-surface-variant"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[32px]" aria-hidden="true">
                            {fileKindIcon(file)}
                          </span>
                        </div>
                      )}

                      <div className="p-3 flex flex-col gap-2 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p
                              className="font-label text-[12.5px] text-on-surface truncate"
                              title={file.name}
                            >
                              {file.name}
                            </p>
                            <p className="font-body text-[11px] text-on-surface-variant tabular-nums">
                              {formatFileSize(file.size)} · {new Date(file.addedAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div
                          className="mt-auto flex items-center justify-between gap-1.5 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isPdf && onOpenWorkspacePdf ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenWorkspaceFile(file, true)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-primary/15 hover:bg-primary/25 text-primary font-label text-[11px] transition-colors"
                            >
                              <AxiomAiIcon size={12} className="shrink-0" />
                              Ask AI
                            </button>
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              title="Download file"
                              aria-label={`Download ${file.name}`}
                              onClick={() => void triggerFileDownload(file)}
                              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                download
                              </span>
                            </button>
                            <button
                              type="button"
                              title="Remove from workspace"
                              aria-label={`Remove ${file.name}`}
                              onClick={() =>
                                setPendingDelete({
                                  kind: "file",
                                  id: file.id,
                                  label: file.name,
                                })
                              }
                              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container-high transition-colors"
                            >
                              <TrashBinIcon size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Saved Clips Horizontal Strip */}
          <section aria-labelledby="saved-clips-heading" className="flex flex-col gap-3 pb-4">
            <div className="flex items-center justify-between gap-2 flex-wrap px-1">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[15px] text-on-surface-variant" aria-hidden="true">
                  format_quote
                </span>
                <h2
                  id="saved-clips-heading"
                  className="font-label text-label-md text-neutral-90"
                >
                  Saved Clips
                </h2>
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                  {workspaceClips.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {workspaceClips.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      const digest = workspaceClips
                        .map((c, i) => `${i + 1}. "${c.quote}" (${c.sourceTitle || hostnameOf(c.sourceUrl)})`)
                        .join("\n");
                      onAskAI(
                        `Synthesize these saved clips from my ${activeWorkspace.name} workspace into key insights and connections:\n\n${digest}`,
                      );
                    }}
                    className="tactile-press inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/12 hover:bg-primary/20 border border-primary/30 font-label text-[11.5px] text-primary transition-colors"
                  >
                    <AxiomAiIcon size={13} className="shrink-0" />
                    <span>Synthesize with AI</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsAddingClip((prev) => !prev)}
                  className="tactile-press inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-subtle font-label text-[11.5px] text-on-surface transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    {isAddingClip ? "close" : "add"}
                  </span>
                  <span>{isAddingClip ? "Cancel" : "Add Clip"}</span>
                </button>
              </div>
            </div>

            {isAddingClip && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveManualClip();
                }}
                className="rounded-xl bg-surface-container-low border border-outline-subtle p-3.5 flex flex-col gap-2.5"
              >
                <textarea
                  value={newClipQuote}
                  onChange={(e) => setNewClipQuote(e.target.value)}
                  rows={2}
                  placeholder="Paste an excerpt, quote, or quick snippet…"
                  aria-label="Clip excerpt"
                  autoFocus
                  className="w-full resize-none rounded-lg bg-surface border border-outline-subtle focus:border-primary/50 focus:outline-none px-3 py-2 font-body text-[12.5px] text-on-surface placeholder:text-on-surface-variant"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={newClipSource}
                    onChange={(e) => setNewClipSource(e.target.value)}
                    placeholder="Optional source label or URL…"
                    aria-label="Clip source"
                    className="flex-1 min-w-[180px] h-8 rounded-lg bg-surface border border-outline-subtle focus:border-primary/50 focus:outline-none px-3 font-body text-[12px] text-on-surface placeholder:text-on-surface-variant"
                  />
                  <button
                    type="submit"
                    disabled={!newClipQuote.trim()}
                    className="tactile-press h-8 px-3.5 rounded-lg bg-primary text-on-primary hover:bg-primary/90 disabled:opacity-45 font-label text-[12px] transition-colors"
                  >
                    Save Clip
                  </button>
                </div>
              </form>
            )}

            {workspaceClips.length === 0 ? (
              <div className="rounded-xl bg-surface-container-low/60 border border-outline-subtle/70 px-4 py-3 flex items-center justify-between gap-3 text-on-surface-variant">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                    bookmark_add
                  </span>
                  <p className="font-body text-body-sm">
                    No saved clips yet — highlight excerpts on any page or in Reading Mode, or add one manually.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
                {workspaceClips.map((clip) => {
                  const domain = clip.sourceUrl === "axiom://workspaces" ? clip.sourceTitle || "Workspace" : hostnameOf(clip.sourceUrl);
                  return (
                    <article
                      key={clip.id}
                      className="group w-[280px] shrink-0 rounded-xl bg-surface-container-low/90 hover:bg-surface-container border border-outline-subtle p-3.5 flex flex-col justify-between gap-3 transition-colors"
                    >
                      <blockquote className="font-body text-[12.5px] leading-5 text-on-surface/90 line-clamp-3">
                        &ldquo;{clip.quote}&rdquo;
                      </blockquote>

                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (clip.sourceUrl !== "axiom://workspaces") openExternalLink(clip.sourceUrl);
                          }}
                          title={clip.sourceTitle || clip.sourceUrl}
                          className="inline-flex items-center gap-1.5 max-w-[140px] px-2 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant hover:text-on-surface transition-colors min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          {clip.sourceUrl === "axiom://workspaces" ? (
                            <span className="material-symbols-outlined text-[12px] text-primary shrink-0" aria-hidden="true">
                              sticky_note_2
                            </span>
                          ) : (
                            <SiteFavicon
                              url={clip.sourceUrl}
                              className="w-3.5 h-3.5 rounded-sm object-contain shrink-0"
                              iconClassName="text-[12px] text-on-surface-variant"
                            />
                          )}
                          <span className="truncate">{domain}</span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onAskAI(
                                `Explain and expand on this saved clip from ${clip.sourceTitle || domain}:\n\n"${clip.quote}"`,
                              )
                            }
                            title="Ask AI about this clip"
                            aria-label="Ask AI about this clip"
                            className="w-6 h-6 rounded-md inline-flex items-center justify-center text-primary hover:bg-primary/12 transition-colors"
                          >
                            <AxiomAiIcon size={13} className="shrink-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(clip.quote).then(() => {
                                setCopiedClipId(clip.id);
                                window.setTimeout(() => setCopiedClipId((prev) => (prev === clip.id ? null : prev)), 1400);
                              });
                            }}
                            title="Copy clip"
                            aria-label="Copy clip"
                            className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                          >
                            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                              {copiedClipId === clip.id ? "check" : "content_copy"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: "clip",
                                id: clip.id,
                                label: clip.sourceTitle || domain,
                              })
                            }
                            aria-label={`Delete clip from ${clip.sourceTitle || domain}`}
                            title="Delete clip"
                            className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-red-500 hover:bg-surface-container-high transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                          >
                            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                              close
                            </span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Accessible In-Page Academic Research Paper Modal */}
      {currentActiveReport && (() => {
        const docSections = extractDocSections(currentActiveReport.markdown || "");
        const paperTitle = toAcademicTitle(currentActiveReport.title);
        const formattedDate = new Date(currentActiveReport.updatedAt).toLocaleDateString(
          undefined,
          { year: "numeric", month: "long", day: "numeric" },
        );
        const wordCount = countWords(currentActiveReport.markdown || currentActiveReport.summary || "");
        const readMins = Math.max(1, Math.ceil(wordCount / 220));
        const isPaper = reportPaperTheme === "paper";
        const sheetBg = isPaper
          ? "bg-[#FCFBF8] text-[#1C1917] border-[#E7E5E4] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.45)]"
          : "bg-[#18181B] text-[#ECEBE8] border-white/10 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.65)]";
        const ruleColor = isPaper ? "border-[#D6D3D1]" : "border-white/15";
        const abstractRule = isPaper ? "border-[#292524]" : "border-white/50";
        const mutedInk = isPaper ? "text-[#57534E]" : "text-[#A8A29E]";

        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-[3px]"
          onClick={() => setActiveReport(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-reader-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-surface-container border border-outline-subtle shadow-[0_24px_64px_-20px_rgba(15,23,42,0.5)] flex flex-col overflow-hidden"
          >
            {/* Quiet Utility Toolbar (no AI/robot branding inside the paper) */}
            <header className="px-4 sm:px-5 py-2.5 border-b border-outline-subtle flex items-center justify-between gap-3 shrink-0 bg-surface-container-low/90">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[16px] text-on-surface-variant shrink-0" aria-hidden="true">
                  description
                </span>
                <span className="font-label text-[12px] font-medium text-on-surface truncate">
                  {paperTitle}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div
                  role="group"
                  aria-label="Paper appearance"
                  className="inline-flex items-center p-0.5 rounded-lg bg-surface-container border border-outline-subtle"
                >
                  <button
                    type="button"
                    aria-pressed={isPaper}
                    onClick={() => setReportPaperTheme("paper")}
                    className={`px-2 py-1 rounded-md font-label text-[11px] transition-colors ${
                      isPaper
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Paper
                  </button>
                  <button
                    type="button"
                    aria-pressed={!isPaper}
                    onClick={() => setReportPaperTheme("dark")}
                    className={`px-2 py-1 rounded-md font-label text-[11px] transition-colors ${
                      !isPaper
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Dark
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const text = [
                      paperTitle,
                      "",
                      currentActiveReport.summary ? `Abstract: ${stripMarkdownForPreview(currentActiveReport.summary)}` : "",
                      "",
                      currentActiveReport.markdown || "",
                    ].filter(Boolean).join("\n");
                    void navigator.clipboard?.writeText(text).then(() => {
                      setCopiedReportId(currentActiveReport.id);
                      window.setTimeout(() => setCopiedReportId((prev) => (prev === currentActiveReport.id ? null : prev)), 1800);
                    });
                  }}
                  className="tactile-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-subtle font-label text-[11.5px] text-on-surface transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    {copiedReportId === currentActiveReport.id ? "check" : "content_copy"}
                  </span>
                  <span>{copiedReportId === currentActiveReport.id ? "Copied" : "Copy"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => printStructuredReport(currentActiveReport, activeWorkspace.name)}
                  className="tactile-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-subtle font-label text-[11.5px] text-on-surface transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    print
                  </span>
                  <span>Print / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportReport(currentActiveReport)}
                  className="tactile-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-subtle font-label text-[11.5px] text-on-surface transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    download
                  </span>
                  <span>Export MD</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReport(null)}
                  aria-label="Close report reader"
                  className="tactile-press w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-3 sm:px-8 py-6 bg-black/15">
              <article
                className={`mx-auto max-w-[780px] rounded-sm border px-7 sm:px-14 py-9 sm:py-12 flex flex-col gap-6 ${sheetBg}`}
                style={{ fontFamily: 'Georgia, Cambria, "Times New Roman", serif' }}
              >
                {/* Running Header */}
                <div className={`flex items-center justify-between gap-4 pb-2 border-b text-[10.5px] uppercase tracking-[0.14em] ${ruleColor} ${mutedInk}`}>
                  <span>{activeWorkspace.name} · Research Paper</span>
                  <span className="tabular-nums">
                    {formattedDate}{wordCount > 0 ? ` · ${wordCount} words · ~${readMins} min` : ""}
                  </span>
                </div>

                {/* Centered Academic Title Block */}
                <div className="flex flex-col items-center text-center gap-2 pt-2 pb-1">
                  <h2
                    id="report-reader-title"
                    className="text-[26px] sm:text-[30px] leading-[1.2] font-bold tracking-[-0.015em]"
                  >
                    {paperTitle}
                  </h2>
                  <p className={`text-[13px] ${mutedInk}`}>
                    {activeWorkspace.name} Workspace Research Archive ·{" "}
                    {currentActiveReport.sources.length > 0
                      ? `${currentActiveReport.sources.length} ${currentActiveReport.sources.length === 1 ? "Reference" : "References"}`
                      : "No external citations"}
                  </p>
                </div>

                {/* Abstract (classic IEEE/Nature bounded by thin horizontal rules) */}
                {currentActiveReport.summary && (
                  <section
                    aria-label="Abstract"
                    className={`max-w-[600px] w-full mx-auto py-3.5 px-2 border-t border-b ${abstractRule}`}
                  >
                    <div className="text-center text-[10.5px] font-bold uppercase tracking-[0.2em] mb-1.5">
                      Abstract
                    </div>
                    <p className="text-[13.5px] leading-[1.7] italic text-justify [hyphens:auto]">
                      {stripMarkdownForPreview(currentActiveReport.summary)}
                    </p>
                  </section>
                )}

                {/* Inline Contents line (only when multiple sections exist) */}
                {docSections.length >= 2 && (
                  <nav
                    aria-label="Report contents"
                    className={`text-center text-[12px] pb-3 border-b ${ruleColor} ${mutedInk}`}
                  >
                    {docSections.map((sec, idx) => (
                      <span key={sec.id}>
                        {idx > 0 && <span className="mx-2 opacity-50">·</span>}
                        <button
                          type="button"
                          onClick={() => {
                            document.getElementById(sec.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                          }}
                          className="hover:underline underline-offset-2 transition-colors"
                        >
                          {hasLeadingNumber(sec.title) ? sec.title : `${idx + 1}. ${sec.title}`}
                        </button>
                      </span>
                    ))}
                  </nav>
                )}

                {/* Paper Body */}
                {currentActiveReport.markdown && (
                  <ReportMarkdownBody
                    markdown={currentActiveReport.markdown}
                    paperMode={isPaper}
                    onOpenLink={(url) => openExternalLink(url)}
                  />
                )}

                {/* IEEE Numeric References */}
                {currentActiveReport.sources.length > 0 && (
                  <section aria-labelledby="report-sources-heading" className={`pt-5 border-t ${ruleColor} flex flex-col gap-3`}>
                    <h3
                      id="report-sources-heading"
                      className={`text-[13.5px] font-bold uppercase tracking-[0.06em] pb-1 border-b ${ruleColor}`}
                    >
                      References
                    </h3>
                    <ol className="flex flex-col gap-2 text-[13px] leading-6">
                      {currentActiveReport.sources.map((source, idx) => {
                        const domain = source.domain || hostnameOf(source.url);
                        return (
                          <li key={source.id} className="grid grid-cols-[28px_1fr] gap-2 items-start">
                            <span className={`font-mono text-[12px] tabular-nums pt-0.5 ${mutedInk}`}>
                              [{idx + 1}]
                            </span>
                            <button
                              type="button"
                              onClick={() => openExternalLink(source.url)}
                              className="text-left hover:underline underline-offset-2 transition-colors min-w-0"
                            >
                              <span className="font-medium">{source.title || domain}.</span>{" "}
                              <span className={mutedInk}>{domain}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                )}

                {/* Running Footer */}
                <footer className={`mt-4 pt-3 border-t flex items-center justify-between text-[10.5px] uppercase tracking-[0.12em] ${ruleColor} ${mutedInk}`}>
                  <span>{activeWorkspace.name} Workspace</span>
                  <span>End of Document</span>
                </footer>
              </article>
            </div>
          </div>
        </div>
        );
      })()}
      {lightboxState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxState.meta.name}
          onClick={() => setLightboxState(null)}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-[90vw] max-h-[88vh] rounded-2xl bg-surface-container border border-outline-subtle shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-4 py-2.5 border-b border-outline-subtle flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-label text-label-md text-on-surface truncate">
                  {lightboxState.meta.name}
                </p>
                <p className="font-body text-[11px] text-on-surface-variant tabular-nums">
                  {formatFileSize(lightboxState.meta.size)}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void triggerFileDownload(lightboxState.meta)}
                  title="Download image"
                  aria-label="Download image"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({
                      kind: "file",
                      id: lightboxState.meta.id,
                      label: lightboxState.meta.name,
                      closeLightbox: true,
                    })
                  }
                  title="Remove from workspace"
                  aria-label="Remove from workspace"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container-high transition-colors"
                >
                  <TrashBinIcon size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxState(null)}
                  title="Close preview"
                  aria-label="Close preview"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
                </button>
              </div>
            </div>
            <div className="p-4 flex items-center justify-center overflow-auto bg-black/20">
              <img
                src={lightboxState.objectUrl}
                alt={lightboxState.meta.name}
                className="max-w-full max-h-[72vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={
          pendingDelete?.kind === "report"
            ? "Delete research report?"
            : pendingDelete?.kind === "clip"
              ? "Delete saved clip?"
              : "Remove file from workspace?"
        }
        description={
          pendingDelete
            ? pendingDelete.kind === "clip"
              ? `This will permanently remove the saved clip from "${pendingDelete.label}".`
              : `This will permanently remove "${pendingDelete.label}".`
            : "This action cannot be undone."
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (!target) return;
          if (target.kind === "report") {
            handleDeleteReport(target.id);
          } else if (target.kind === "clip") {
            handleDeleteClip(target.id);
          } else {
            void removeWorkspaceFile(target.id);
            if (target.closeLightbox) setLightboxState(null);
          }
        }}
      />
      </main>
    </div>
  );
}
