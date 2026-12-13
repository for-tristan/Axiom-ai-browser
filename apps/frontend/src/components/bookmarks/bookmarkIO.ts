import type { BookmarkEntry, BookmarkFolder, ImportedBookmark } from "../../hooks/useBookmarks";
import { BAR_ID, OTHER_ID } from "../../hooks/useBookmarks";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Standard Netscape bookmark file (importable by Chrome, Edge, Firefox...). */
export function buildBookmarksHtml(bookmarks: BookmarkEntry[], folders: BookmarkFolder[]): string {
  const link = (b: BookmarkEntry) =>
    `        <DT><A HREF="${esc(b.url)}" ADD_DATE="${Math.floor(b.createdAt / 1000)}">${esc(b.title)}</A>`;
  const section = (name: string, id: string) => {
    const items = bookmarks.filter((b) => (b.folderId || BAR_ID) === id);
    return `    <DT><H3>${esc(name)}</H3>\n    <DL><p>\n${items.map(link).join("\n")}\n    </DL><p>`;
  };
  return [
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    "<TITLE>Bookmarks</TITLE>",
    "<H1>Bookmarks</H1>",
    "<DL><p>",
    section("Bookmarks bar", BAR_ID),
    section("Other bookmarks", OTHER_ID),
    ...folders.map((f) => section(f.name, f.id)),
    "</DL><p>",
  ].join("\n");
}

export function downloadTextFile(filename: string, text: string, mime = "text/html") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function parseHtml(text: string): ImportedBookmark[] {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const out: ImportedBookmark[] = [];
  doc.querySelectorAll("a[href]").forEach((a) => {
    const url = a.getAttribute("href") || "";
    // find the closest enclosing folder heading
    let folder: string | undefined;
    let el: Element | null = a.parentElement;
    while (el && !folder) {
      if (el.tagName === "DL") {
        const prev = el.previousElementSibling;
        if (prev && prev.tagName === "H3") folder = prev.textContent?.trim() || undefined;
      }
      el = el.parentElement;
    }
    const add = Number(a.getAttribute("add_date"));
    out.push({
      title: (a.textContent || "").trim(),
      url,
      folder,
      createdAt: add ? add * 1000 : undefined,
    });
  });
  return out;
}

function parseJson(text: string): ImportedBookmark[] {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : Array.isArray(data?.bookmarks) ? data.bookmarks : [];
  return list
    .filter((x: { url?: unknown }) => x && typeof x.url === "string")
    .map((x: { title?: string; url: string; createdAt?: number; folder?: string }) => ({
      title: x.title || x.url,
      url: x.url,
      createdAt: x.createdAt,
      folder: x.folder,
    }));
}

export async function parseBookmarksFile(file: File): Promise<ImportedBookmark[]> {
  const text = await file.text();
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return parseJson(trimmed);
  return parseHtml(text);
}
