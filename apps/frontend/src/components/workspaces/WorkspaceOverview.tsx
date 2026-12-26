import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { SiteFavicon } from "../common/SiteFavicon";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import { AxiomMascot } from "../common/AxiomMascot";
import { ChromeIcon } from "../common/ChromeIcon";
import { TrashBinIcon } from "../common/ToolbarIcons";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { detectSearchIntent } from "../search/detectSearchIntent";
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
  onAutoGroupTabs?: () => void;
  onArchiveWorkspaceTabs?: () => void;
  onRestoreSession?: () => void;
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
  onAskAI,
  onOpenUrl,
  onAddTab,
  onSelectTab,
  onCloseTab,
  onEditWorkspace,
  onSummarizeWorkspace,
  onAutoGroupTabs,
  onArchiveWorkspaceTabs,
  onRestoreSession,
  onExportSnapshot,
  onImportSnapshot,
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
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [searchModeMenuOpen, setSearchModeMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const searchModeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!overflowMenuOpen && !searchModeMenuOpen) return;
    function handleOutside(e: globalThis.MouseEvent) {
      if (
        overflowMenuOpen &&
        overflowMenuRef.current &&
        !overflowMenuRef.current.contains(e.target as Node)
      ) {
        setOverflowMenuOpen(false);
      }
      if (
        searchModeMenuOpen &&
        searchModeMenuRef.current &&
        !searchModeMenuRef.current.contains(e.target as Node)
      ) {
        setSearchModeMenuOpen(false);
      }
    }
    function handleKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        setOverflowMenuOpen(false);
        setSearchModeMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [overflowMenuOpen, searchModeMenuOpen]);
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
      {/* Scrollable Editorial Dashboard Canvas */}
      <div className="ws-view-fade flex-1 overflow-y-auto overflow-x-hidden [container-type:inline-size] px-6 sm:px-8 py-7 sm:py-8">
        <div className="mx-auto w-full max-w-5xl flex flex-col gap-6">
          {/* Header */}
          <header className="flex flex-col @[640px]:flex-row @[640px]:items-start @[640px]:justify-between gap-4">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <h1 className="font-editorial text-[28px] sm:text-[32px] leading-[1.15] font-medium tracking-[-0.02em] text-on-surface truncate">
                  {activeWorkspace.name}
                </h1>
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeWorkspace.color }}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => onEditWorkspace(activeWorkspace)}
                  title="Edit workspace"
                  aria-label="Edit workspace"
                  className="tactile-press w-7 h-7 rounded-[7px] inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-transparent hover:border-outline-subtle/70 transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <ChromeIcon name="edit" size={14} />
                </button>
              </div>
              {(() => {
                const sleepingCount = openContentTabs.filter((t) => t.sleeping).length;
                const latestActiveAt = openContentTabs.reduce<number | null>(
                  (max, t) =>
                    typeof t.lastActiveAt === "number" && (max === null || t.lastActiveAt > max)
                      ? t.lastActiveAt
                      : max,
                  null,
                );
                const metaParts: string[] = [
                  `${openContentTabs.length} ${openContentTabs.length === 1 ? "tab" : "tabs"}`,
                ];
                if (latestActiveAt !== null) {
                  metaParts.push(`active ${formatRelativeTime(latestActiveAt)}`);
                }
                if (sleepingCount > 0) {
                  metaParts.push(`${sleepingCount} sleeping`);
                }
                return (
                  <p className="font-body text-[12.5px] text-on-surface-variant tabular-nums">
                    {metaParts.join(" · ")}
                    {activeWorkspace.isolatedSession ? " · Isolated profile" : ""}
                  </p>
                );
              })()}
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {onAutoGroupTabs && openContentTabs.length >= 2 && (
                <button
                  type="button"
                  onClick={onAutoGroupTabs}
                  className="tactile-press h-8 px-3 rounded-[7px] inline-flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 font-label text-[12px] text-on-surface transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <AxiomAiIcon size={14} className="text-primary shrink-0" />
                  <span>Group with AI</span>
                </button>
              )}

              {onArchiveWorkspaceTabs && (
                <button
                  type="button"
                  onClick={onArchiveWorkspaceTabs}
                  className="tactile-press h-8 px-3 rounded-[7px] inline-flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 font-label text-[12px] text-on-surface transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <ChromeIcon name="inventory_2" size={14} className="text-on-surface-variant" />
                  <span>Archive</span>
                </button>
              )}

              {onRestoreSession && (
                <button
                  type="button"
                  onClick={onRestoreSession}
                  className="tactile-press h-8 px-3 rounded-[7px] inline-flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 font-label text-[12px] text-on-surface transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <ChromeIcon name="restore" size={14} className="text-on-surface-variant" />
                  <span>Restore session</span>
                </button>
              )}

              {(webTabCount >= 2 || onExportSnapshot || onImportSnapshot) && (
                <div ref={overflowMenuRef} className="relative">
                  {onImportSnapshot && (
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
                  )}
                  <button
                    type="button"
                    aria-label="More workspace actions"
                    aria-haspopup="menu"
                    aria-expanded={overflowMenuOpen}
                    onClick={() => setOverflowMenuOpen((prev) => !prev)}
                    className="tactile-press h-8 w-8 rounded-[7px] inline-flex items-center justify-center bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 text-on-surface-variant hover:text-on-surface transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <ChromeIcon name="more_horiz" size={16} />
                  </button>
                  {overflowMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-9 z-40 min-w-[196px] rounded-[8px] border border-outline-subtle bg-surface-container-low p-1 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)]"
                    >
                      {webTabCount >= 2 && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            onSummarizeWorkspace();
                          }}
                          className="w-full px-2.5 py-2 rounded-[6px] flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container transition-colors duration-150"
                        >
                          <AxiomAiIcon size={14} className="text-primary shrink-0" />
                          <span>Summarize workspace</span>
                        </button>
                      )}
                      {onExportSnapshot && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            onExportSnapshot();
                          }}
                          className="w-full px-2.5 py-2 rounded-[6px] flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container transition-colors duration-150"
                        >
                          <ChromeIcon name="download" size={14} className="text-on-surface-variant" />
                          <span>Export snapshot</span>
                        </button>
                      )}
                      {onImportSnapshot && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            snapshotInputRef.current?.click();
                          }}
                          className="w-full px-2.5 py-2 rounded-[6px] flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container transition-colors duration-150"
                        >
                          <ChromeIcon name="upload_file" size={14} className="text-on-surface-variant" />
                          <span>Import snapshot</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </header>

          {/* Editorial Search Bar (matches HomeSearchComposer) */}
          <section aria-label="Workspace search" className="w-full">
            <form
              role="search"
              onSubmit={handleSearchSubmit}
              style={{
                boxShadow: searchFocused
                  ? "var(--c-search-glow-focus)"
                  : "var(--c-search-glow-idle)",
              }}
              className={`w-full min-h-[54px] px-4 py-2 rounded-[8px] bg-surface-container-low border border-outline-subtle/80 flex items-center gap-3 transition-[box-shadow,transform] duration-150 ease-out motion-reduce:transition-none ${
                searchFocused ? "-translate-y-[1px]" : ""
              }`}
            >
              <ChromeIcon
                name="search"
                size={18}
                className="text-on-surface-variant/80 shrink-0"
              />
              <input
                ref={homeSearchInputRef}
                type="text"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onChange={(e) => {
                  const next = e.target.value;
                  onQueryChange(next);
                  const intent = detectSearchIntent(next);
                  if (intent === "url") {
                    setSearchMode("web");
                  } else if (intent === "ask" && searchMode === "web") {
                    setSearchMode("tabs");
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Tab" && !e.shiftKey) {
                    e.preventDefault();
                    setSearchMode((prev) =>
                      prev === "tabs" ? "web" : prev === "web" ? "research" : "tabs",
                    );
                  }
                }}
                placeholder="Search tabs or ask Axiom…"
                aria-label="Search tabs or ask Axiom"
                className="flex-1 min-w-0 bg-transparent border-0 p-0 font-editorial text-[19px] sm:text-[21px] leading-snug text-on-surface placeholder:text-on-surface-variant/65 caret-primary focus:ring-0 focus:outline-none"
              />
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => onQueryChange("")}
                  aria-label="Clear search"
                  className="w-6 h-6 rounded-[6px] inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150 shrink-0"
                >
                  <ChromeIcon name="close" size={14} />
                </button>
              )}
              <div ref={searchModeMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={searchModeMenuOpen}
                  title={`Switch search mode (${activeOmniMode.label})`}
                  onClick={() => setSearchModeMenuOpen((prev) => !prev)}
                  className="tactile-press h-8 px-2.5 rounded-[6px] inline-flex items-center gap-1.5 bg-surface-container hover:bg-surface-container-high border border-outline-subtle/70 font-label text-[12px] text-on-surface transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  {searchMode === "web" ? (
                    <ChromeIcon name="search" size={13} className="text-on-surface-variant" />
                  ) : (
                    <AxiomAiIcon size={13} className="text-primary shrink-0" />
                  )}
                  <span>
                    {searchMode === "research"
                      ? "Deep Research"
                      : searchMode === "web"
                        ? "Web"
                        : "Ask Axiom"}
                  </span>
                  <ChromeIcon
                    name="chevron_down"
                    size={12}
                    className={`text-on-surface-variant transition-transform duration-150 ${
                      searchModeMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {searchModeMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Workspace search modes"
                    className="absolute right-0 top-10 z-50 min-w-[260px] rounded-[8px] border border-outline-subtle bg-surface-container-low p-1 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)]"
                  >
                    {(
                      [
                        {
                          id: "tabs" as OmniSearchMode,
                          title: "Ask Axiom",
                          desc: "Search tabs or ask AI about this space",
                          icon: "axiom-ai",
                        },
                        {
                          id: "web" as OmniSearchMode,
                          title: "Web",
                          desc: "Search the web or open a URL",
                          icon: "search",
                        },
                        {
                          id: "research" as OmniSearchMode,
                          title: "Deep Research",
                          desc: "Generate a multi-source research report",
                          icon: "axiom-ai",
                        },
                      ] as const
                    ).map((opt) => {
                      const isActive = searchMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isActive}
                          onClick={() => {
                            const trimmed = query.trim();
                            setSearchModeMenuOpen(false);
                            if (isActive && trimmed) {
                              if (opt.id === "research") {
                                if (onRunDeepResearch) {
                                  onRunDeepResearch(trimmed);
                                } else {
                                  onAskAI(trimmed);
                                }
                              } else if (opt.id === "web" && onOpenUrl) {
                                onOpenUrl(
                                  isUrlLike(trimmed)
                                    ? trimmed
                                    : buildSearchUrl(searchEngineId ?? "google", trimmed),
                                );
                              } else {
                                onAskAI(trimmed);
                              }
                              onQueryChange("");
                              return;
                            }
                            setSearchMode(opt.id);
                            homeSearchInputRef.current?.focus();
                          }}
                          className={`w-full px-2.5 py-2 rounded-[6px] flex items-start gap-2.5 text-left transition-colors duration-150 ${
                            isActive
                              ? "bg-surface-container text-on-surface"
                              : "text-on-surface hover:bg-surface-container/70"
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {opt.icon === "axiom-ai" ? (
                              <AxiomAiIcon
                                size={14}
                                className={isActive ? "text-primary" : "text-on-surface-variant"}
                              />
                            ) : (
                              <ChromeIcon
                                name="search"
                                size={14}
                                className={isActive ? "text-primary" : "text-on-surface-variant"}
                              />
                            )}
                          </span>
                          <span className="flex flex-col gap-0.5 min-w-0 flex-1">
                            <span className="font-label text-[12px] font-medium leading-4">
                              {opt.title}
                            </span>
                            <span className="font-body text-[11px] text-on-surface-variant leading-snug">
                              {opt.desc}
                            </span>
                          </span>
                          {isActive && (
                            <ChromeIcon
                              name="check"
                              size={13}
                              className="text-primary mt-0.5 shrink-0"
                            />
                          )}
                        </button>
                      );
                    })}

                    {webTabCount >= 2 && (
                      <>
                        <div className="my-1 border-t border-outline-subtle/70" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setSearchModeMenuOpen(false);
                            onSummarizeWorkspace();
                          }}
                          className="w-full px-2.5 py-2 rounded-[6px] flex items-center gap-2.5 text-left font-label text-[12px] text-on-surface hover:bg-surface-container transition-colors duration-150"
                        >
                          <AxiomAiIcon size={14} className="text-primary shrink-0" />
                          <span>Summarize workspace</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </form>
          </section>

          {/* Balanced 12-Column Editorial Dashboard Grid */}
          <div className="grid grid-cols-1 @[780px]:grid-cols-12 gap-5 items-start">
            {/* Open Tabs (8 cols) */}
            <section
              aria-labelledby="open-tabs-heading"
              className="@[780px]:col-span-8 flex flex-col gap-3 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <h2
                    id="open-tabs-heading"
                    className="font-editorial text-[19px] leading-6 font-medium text-on-surface"
                  >
                    Open Tabs
                  </h2>
                  <span className="font-label text-[11.5px] text-on-surface-variant tabular-nums">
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
                      className={`tactile-press inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border font-label text-[11px] transition-colors duration-150 ${
                        effectiveFilter === "all"
                          ? "bg-primary/12 border-primary/35 text-on-surface font-medium"
                          : "bg-transparent border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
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
                        className={`tactile-press inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border font-label text-[11px] transition-colors duration-150 ${
                          effectiveFilter === "pinned"
                            ? "bg-primary/12 border-primary/35 text-on-surface font-medium"
                            : "bg-transparent border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
                        }`}
                      >
                        <ChromeIcon name="keep" size={11} />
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
                          className={`tactile-press inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border font-label text-[11px] transition-colors duration-150 ${
                            isActive
                              ? "bg-primary/12 border-primary/35 text-on-surface font-medium"
                              : "bg-transparent border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
                          }`}
                        >
                          <ChromeIcon name="folder" size={11} />
                          <span>{folder.name}</span>
                          <span className="opacity-70 tabular-nums">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {openContentTabs.length === 0 ? (
                <div className="rounded-[8px] border border-outline-subtle/70 bg-surface-container-low px-5 py-6 flex items-center justify-between gap-4">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h3 className="font-title text-[13.5px] font-medium text-on-surface">
                      Your {activeWorkspace.name} space is ready
                    </h3>
                    <p className="font-body text-[12.5px] text-on-surface-variant">
                      Open a tab or search above to see live previews here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddTab?.()}
                    className="tactile-press h-8 px-3 rounded-[7px] bg-surface-container hover:bg-surface-container-high border border-outline-subtle/80 font-label text-[12px] text-on-surface inline-flex items-center gap-1.5 shrink-0 transition-colors duration-150"
                  >
                    <ChromeIcon name="add" size={14} />
                    <span>New Tab</span>
                  </button>
                </div>
              ) : filteredTabs.length === 0 ? (
                <div className="rounded-[8px] border border-outline-subtle/70 bg-surface-container-low px-5 py-6 text-center">
                  <p className="font-body text-[12.5px] text-on-surface-variant">
                    No open tabs match this filter.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 @[520px]:grid-cols-2 gap-3">
                  {filteredTabs.map((tab, idx) => {
                    const tabTitle = getTabTitle(tab);
                    const tabUrl = getTabUrl(tab);
                    const tabSubtitle = getTabSubtitle(tab);
                    const internalInfo = tab.internalPage
                      ? INTERNAL_PAGE_INFO[tab.internalPage]
                      : undefined;

                    return (
                      <div
                        key={tab.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectTab(tab.id)}
                        onKeyDown={(e) => handleCardKeyDown(e, tab.id)}
                        style={{ animationDelay: `${Math.min(idx * 30, 180)}ms` }}
                        className={`ws-card-enter tactile-press group relative rounded-[8px] bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 hover:border-outline-focus/35 p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                          openMenu?.tabId === tab.id ? "z-30" : "z-0"
                        }`}
                      >
                        <div className="flex flex-col justify-between gap-2 min-w-0 flex-1 self-stretch">
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <h3 className="font-title text-[13.5px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
                              {tabTitle}
                            </h3>
                            {tabSubtitle && (
                              <p className="font-body text-[12px] text-on-surface-variant truncate">
                                {tabSubtitle}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 min-w-0">
                            {tab.sleeping ? (
                              <span className="inline-flex items-center gap-1 font-label text-[11px] text-on-surface-variant">
                                <ChromeIcon name="bedtime" size={12} />
                                <span>Sleeping</span>
                              </span>
                            ) : (
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  tab.active ? "bg-primary" : "bg-outline-subtle"
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            {tab.pinned && (
                              <ChromeIcon name="keep" size={11} className="text-on-surface-variant" />
                            )}
                            {(tab.audible || tab.muted) && (
                              <ChromeIcon
                                name={tab.muted ? "volume_off" : "volume_up"}
                                size={12}
                                className="text-on-surface-variant"
                              />
                            )}
                          </div>
                        </div>

                        <div className="relative w-20 h-14 rounded-[6px] border border-outline-subtle/60 bg-surface overflow-hidden shrink-0 flex items-center justify-center">
                          {tab.thumbnail ? (
                            <img
                              src={tab.thumbnail}
                              alt=""
                              className="w-full h-full object-cover object-top"
                            />
                          ) : internalInfo ? (
                            <ChromeIcon
                              name={internalInfo.icon}
                              size={18}
                              className="text-primary/80"
                            />
                          ) : tabUrl ? (
                            <SiteFavicon
                              url={tabUrl}
                              favicon={tab.favicon}
                              className="w-5 h-5 rounded-sm object-contain"
                              iconClassName="text-[18px] text-on-surface-variant"
                            />
                          ) : (
                            <AxiomAiIcon size={18} className="text-primary/80" />
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCloseTab(tab.id);
                            }}
                            title="Close tab"
                            aria-label={`Close ${tabTitle}`}
                            className="absolute top-1 right-1 w-5 h-5 rounded-[5px] bg-surface/90 border border-outline-subtle/70 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150"
                          >
                            <ChromeIcon name="close" size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Notes & Clips (4 cols) */}
            <section
              aria-labelledby="saved-clips-heading"
              className="@[780px]:col-span-4 flex flex-col gap-3 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="saved-clips-heading"
                  className="font-editorial text-[19px] leading-6 font-medium text-on-surface"
                >
                  Notes &amp; Clips
                </h2>
                <button
                  type="button"
                  onClick={() => setIsAddingClip((prev) => !prev)}
                  className="tactile-press inline-flex items-center gap-1 px-2 py-1 rounded-[6px] font-label text-[11.5px] text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors duration-150"
                >
                  <ChromeIcon name={isAddingClip ? "close" : "add"} size={13} />
                  <span>{isAddingClip ? "Cancel" : "Add note"}</span>
                </button>
              </div>

              {isAddingClip && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveManualClip();
                  }}
                  className="rounded-[8px] bg-surface-container-low border border-outline-subtle/80 p-3 flex flex-col gap-2"
                >
                  <textarea
                    value={newClipQuote}
                    onChange={(e) => setNewClipQuote(e.target.value)}
                    rows={2}
                    placeholder="Write a quick note or paste a quote…"
                    aria-label="Clip excerpt"
                    autoFocus
                    className="w-full resize-none rounded-[6px] bg-surface border border-outline-subtle focus:border-primary/50 focus:outline-none px-2.5 py-2 font-body text-[12.5px] text-on-surface placeholder:text-on-surface-variant"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newClipSource}
                      onChange={(e) => setNewClipSource(e.target.value)}
                      placeholder="Source (optional)"
                      aria-label="Clip source"
                      className="flex-1 min-w-0 h-8 rounded-[6px] bg-surface border border-outline-subtle focus:border-primary/50 focus:outline-none px-2.5 font-body text-[12px] text-on-surface placeholder:text-on-surface-variant"
                    />
                    <button
                      type="submit"
                      disabled={!newClipQuote.trim()}
                      className="tactile-press h-8 px-3 rounded-[6px] bg-primary text-on-primary hover:bg-primary/90 disabled:opacity-45 font-label text-[12px] transition-colors duration-150 shrink-0"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              {workspaceClips.length === 0 ? (
                <div className="rounded-[8px] border border-outline-subtle/70 bg-surface-container-low p-4 text-on-surface-variant">
                  <p className="font-body text-[12.5px] leading-5">
                    No notes or clips yet. Save excerpts from Reading Mode or add a quick note above.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {workspaceClips.map((clip) => {
                    const domain =
                      clip.sourceUrl === "axiom://workspaces"
                        ? clip.sourceTitle || "Workspace"
                        : hostnameOf(clip.sourceUrl);
                    return (
                      <article
                        key={clip.id}
                        className="group rounded-[8px] bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 border-l-2 border-l-primary p-3 flex flex-col gap-2 transition-colors duration-150"
                      >
                        <blockquote className="font-body text-[12.5px] leading-5 text-on-surface/90 line-clamp-3">
                          {clip.quote}
                        </blockquote>
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (clip.sourceUrl !== "axiom://workspaces") {
                                openExternalLink(clip.sourceUrl);
                              }
                            }}
                            title={clip.sourceTitle || clip.sourceUrl}
                            className="font-label text-[11px] text-on-surface-variant hover:text-on-surface truncate transition-colors duration-150"
                          >
                            {domain}
                          </button>
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onAskAI(
                                  `Explain and expand on this saved clip from ${clip.sourceTitle || domain}:\n\n"${clip.quote}"`,
                                )
                              }
                              title="Ask AI about this clip"
                              aria-label="Ask AI about this clip"
                              className="w-6 h-6 rounded-[5px] inline-flex items-center justify-center text-primary hover:bg-primary/12 transition-colors duration-150"
                            >
                              <AxiomAiIcon size={12} className="shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(clip.quote).then(() => {
                                  setCopiedClipId(clip.id);
                                  window.setTimeout(
                                    () => setCopiedClipId((prev) => (prev === clip.id ? null : prev)),
                                    1400,
                                  );
                                });
                              }}
                              title="Copy note"
                              aria-label="Copy note"
                              className="w-6 h-6 rounded-[5px] inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150"
                            >
                              <ChromeIcon
                                name={copiedClipId === clip.id ? "check" : "content_copy"}
                                size={12}
                              />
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
                              title="Delete note"
                              aria-label={`Delete clip from ${clip.sourceTitle || domain}`}
                              className="w-6 h-6 rounded-[5px] inline-flex items-center justify-center text-on-surface-variant hover:text-red-500 hover:bg-surface-container-high transition-colors duration-150"
                            >
                              <ChromeIcon name="close" size={12} />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Research Reports (6 cols) */}
            <section
              aria-labelledby="research-reports-heading"
              className="@[780px]:col-span-6 flex flex-col gap-3 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2
                    id="research-reports-heading"
                    className="font-editorial text-[19px] leading-6 font-medium text-on-surface"
                  >
                    Research Reports
                  </h2>
                  {workspaceReports.length > 0 && (
                    <span className="font-label text-[11.5px] text-on-surface-variant tabular-nums">
                      {workspaceReports.length}
                    </span>
                  )}
                </div>
              </div>

              {workspaceReports.length === 0 ? (
                <div className="rounded-[8px] bg-surface-container-low border border-outline-subtle/70 px-5 py-4 flex items-center justify-between gap-4 min-h-[104px]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AxiomMascot size={38} className="shrink-0" />
                    <span className="font-title text-[13.5px] font-medium text-on-surface">
                      No reports yet
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMode("research");
                      homeSearchInputRef.current?.focus();
                    }}
                    className="tactile-press h-8 px-3 rounded-[7px] bg-surface-container hover:bg-surface-container-high border border-outline-subtle/80 font-label text-[12px] text-on-surface shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    New report
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {workspaceReports.map((report) => (
                    <article
                      key={report.id}
                      className="group rounded-[8px] bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 px-3.5 py-3 flex items-center justify-between gap-3 transition-colors duration-150"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveReport(report)}
                        className="flex flex-col gap-0.5 text-left min-w-0 flex-1"
                      >
                        <h3 className="font-title text-[13px] font-medium text-on-surface truncate">
                          {report.title}
                        </h3>
                        <span className="font-label text-[11px] text-on-surface-variant tabular-nums truncate">
                          {report.sources.length > 0
                            ? `${report.sources.length} ${report.sources.length === 1 ? "source" : "sources"}`
                            : "No citations"}{" "}
                          · {formatRelativeTime(report.updatedAt)}
                        </span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setActiveReport(report)}
                          className="h-7 px-2.5 rounded-[6px] border border-outline-subtle/70 bg-surface hover:bg-surface-container-high font-label text-[11px] text-on-surface transition-colors duration-150"
                        >
                          Read
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportReport(report)}
                          title="Export Markdown"
                          aria-label={`Export ${report.title}`}
                          className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150"
                        >
                          <ChromeIcon name="download" size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: "report",
                              id: report.id,
                              label: report.title,
                            })
                          }
                          title="Delete report"
                          aria-label={`Delete report ${report.title}`}
                          className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-on-surface-variant hover:text-red-500 hover:bg-surface-container-high transition-colors duration-150"
                        >
                          <ChromeIcon name="delete" size={13} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Files & Media (6 cols) */}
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
              className="@[780px]:col-span-6 flex flex-col gap-3 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2
                    id="workspace-files-heading"
                    className="font-editorial text-[19px] leading-6 font-medium text-on-surface"
                  >
                    Files &amp; Media
                  </h2>
                  {filteredWorkspaceFiles.length > 0 && (
                    <span className="font-label text-[11.5px] text-on-surface-variant tabular-nums">
                      {filteredWorkspaceFiles.length}
                    </span>
                  )}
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
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] font-label text-[11.5px] text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors duration-150"
                  >
                    <ChromeIcon name="add" size={13} />
                    <span>Add files</span>
                  </button>
                )}
              </div>

              {filesError && (
                <div
                  role="alert"
                  className="rounded-[8px] bg-red-500/10 border border-red-500/30 px-3 py-2 flex items-center justify-between gap-2 text-red-600 dark:text-red-400 font-body text-[12px]"
                >
                  <span className="min-w-0">{filesError}</span>
                  <button
                    type="button"
                    onClick={clearFilesError}
                    aria-label="Dismiss file error"
                    className="w-6 h-6 rounded-[5px] inline-flex items-center justify-center hover:bg-red-500/15 shrink-0"
                  >
                    <ChromeIcon name="close" size={13} />
                  </button>
                </div>
              )}

              {filteredWorkspaceFiles.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileUploadInputRef.current?.click()}
                  className={`w-full min-h-[104px] rounded-[8px] border border-dashed px-5 py-4 flex flex-col items-center justify-center gap-1.5 text-center transition-colors duration-150 ${
                    isFilesDragOver
                      ? "border-primary bg-primary/10 text-on-surface"
                      : "border-outline-subtle bg-surface-container-low/50 hover:bg-surface-container-low text-on-surface-variant"
                  }`}
                >
                  <ChromeIcon name="description" size={18} className="text-on-surface-variant" />
                  <span className="font-body text-[12.5px] text-on-surface-variant">
                    Drop images, PDFs, or files
                  </span>
                  <span className="font-label text-[12px] text-on-surface inline-flex items-center gap-1">
                    <ChromeIcon name="add" size={12} />
                    <span>Add files</span>
                  </span>
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  {filteredWorkspaceFiles.map((file) => {
                    const isPdf = file.kind === "pdf";
                    return (
                      <article
                        key={file.id}
                        onClick={() => void handleOpenWorkspaceFile(file, false)}
                        className="group rounded-[8px] bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 px-3 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors duration-150"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <ChromeIcon
                            name={fileKindIcon(file)}
                            size={16}
                            className={isPdf ? "text-primary" : "text-on-surface-variant"}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-label text-[12.5px] text-on-surface truncate" title={file.name}>
                              {file.name}
                            </p>
                            <p className="font-body text-[11px] text-on-surface-variant tabular-nums">
                              {formatFileSize(file.size)} · {new Date(file.addedAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isPdf && onOpenWorkspacePdf && (
                            <button
                              type="button"
                              onClick={() => void handleOpenWorkspaceFile(file, true)}
                              title="Ask AI about PDF"
                              className="h-6 px-2 rounded-[5px] inline-flex items-center gap-1 bg-primary/12 hover:bg-primary/20 text-primary font-label text-[11px] transition-colors duration-150"
                            >
                              <AxiomAiIcon size={11} className="shrink-0" />
                              <span>Ask AI</span>
                            </button>
                          )}
                          <button
                            type="button"
                            title="Download file"
                            aria-label={`Download ${file.name}`}
                            onClick={() => void triggerFileDownload(file)}
                            className="w-6 h-6 rounded-[5px] inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150"
                          >
                            <ChromeIcon name="download" size={13} />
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
                            className="w-6 h-6 rounded-[5px] inline-flex items-center justify-center text-on-surface-variant hover:text-red-500 hover:bg-surface-container-high transition-colors duration-150"
                          >
                            <TrashBinIcon size={13} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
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
