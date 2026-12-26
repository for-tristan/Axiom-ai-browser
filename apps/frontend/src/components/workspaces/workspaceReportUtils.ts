import type { ResearchReport } from "../../types/workspace";

export function formatRelativeTime(timestamp: number): string {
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

export function isUrlLike(value: string): boolean {
  return /^(https?:\/\/)?(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#]\S*)?$/i.test(
    value,
  );
}

export function stripMarkdownForPreview(text: string): string {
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

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

export function extractDocSections(markdown: string): Array<{ id: string; title: string }> {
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

export function toAcademicTitle(text: string): string {
  const trimmed = text
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /\s*(?:[-–—|]\s*(?:Google\s+Search|بحث\s+Google|Google\s+بحث|بحث\s+جوجل|Google|Bing|DuckDuckGo|Wikipedia|ويكيبيديا|YouTube|Reddit))\s*$/i,
      "",
    )
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();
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

export function countWords(text: string): number {
  const cleaned = stripMarkdownForPreview(text);
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function hasLeadingNumber(text: string): boolean {
  return /^(\d+(\.\d+)*[.)]?|[IVXLCDM]+\.)\s+/.test(text.trim());
}

export function isSummaryRedundantWithBody(
  summary: string,
  markdown: string,
): boolean {
  const cleanSummary = stripMarkdownForPreview(summary)
    .replace(/(?:\.{3}|…)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!cleanSummary) return true;

  const bodyWithoutHeadings = markdown
    .split(/\r?\n/)
    .filter((line) => !/^\s*#{1,3}\s+/.test(line))
    .join(" ");
  const cleanBody = stripMarkdownForPreview(bodyWithoutHeadings)
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!cleanBody) return true;

  const prefixLen = Math.min(cleanSummary.length, 60);
  if (cleanBody.startsWith(cleanSummary.slice(0, prefixLen))) return true;
  if (cleanBody.includes(cleanSummary.slice(0, Math.min(cleanSummary.length, 80)))) {
    return true;
  }
  return false;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function printStructuredReport(report: ResearchReport, workspaceName: string) {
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
<div class="author">${escapeHtml(workspaceName)} Workspace${report.sources.length > 0 ? ` · ${report.sources.length} ${report.sources.length === 1 ? "Reference" : "References"}` : ""}</div>
${report.summary && !isSummaryRedundantWithBody(report.summary, report.markdown || "") ? `<div class="abstract"><div class="abstract-label">Abstract</div><p>${formatInline(stripMarkdownForPreview(report.summary))}</p></div>` : ""}
${htmlParts.join("\n")}
${sourcesHtml}
<div class="running-foot"><span>${escapeHtml(workspaceName)} Workspace</span><span>End of Document</span></div>
</body></html>`);
  printWin.document.close();
  printWin.focus();
  window.setTimeout(() => { printWin.print(); }, 250);
}
