import { useMemo } from "react";
import type { ReactNode } from "react";
import {
  hasLeadingNumber,
  slugifyHeading,
  stripMarkdownForPreview,
} from "./workspaceReportUtils";

function renderInlineMarkdown(
  text: string,
  onOpenLink?: (url: string) => void,
  paperMode = true,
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
          className={
            paperMode
              ? "text-[#B44A26] underline decoration-[#B44A26]/40 hover:decoration-[#B44A26] underline-offset-2"
              : "text-[#E07A56] underline decoration-[#E07A56]/40 hover:decoration-[#E07A56] underline-offset-2"
          }
        >
          {label}
        </a>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={index}
          className={
            paperMode
              ? "px-1.5 py-0.5 rounded bg-[#F5F4F0] border border-[#D6D3D1] font-mono text-[12px] text-[#1C1917]"
              : "px-1.5 py-0.5 rounded bg-white/[0.08] border border-white/15 font-mono text-[12px] text-[#ECEBE8]"
          }
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong
          key={index}
          className={paperMode ? "font-semibold text-[#0C0A09]" : "font-semibold text-[#F5F5F4]"}
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em
          key={index}
          className={paperMode ? "italic text-[#1C1917]" : "italic text-[#ECEBE8]"}
        >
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

export function ReportMarkdownBody({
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
              {renderInlineMarkdown(block.text, onOpenLink, paperMode)}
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
              {renderInlineMarkdown(numbered, onOpenLink, paperMode)}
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
              {renderInlineMarkdown(numbered, onOpenLink, paperMode)}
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
                <p key={qIdx}>{renderInlineMarkdown(qLine, onOpenLink, paperMode)}</p>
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
                        {renderInlineMarkdown(h, onOpenLink, paperMode)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx > 0 ? `border-t ${ruleSubtle}` : ""}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className={`px-3 py-2 align-top ${ink}`}>
                          {renderInlineMarkdown(cell, onOpenLink, paperMode)}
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
                <li key={iIdx}>{renderInlineMarkdown(item, onOpenLink, paperMode)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "ol") {
          return (
            <ol key={idx} className="list-decimal pl-7 space-y-1.5">
              {block.items.map((item, iIdx) => (
                <li key={iIdx}>{renderInlineMarkdown(item, onOpenLink, paperMode)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className={`text-justify [hyphens:auto] ${ink}`}>
            {renderInlineMarkdown(block.text, onOpenLink, paperMode)}
          </p>
        );
      })}
    </div>
  );
}


