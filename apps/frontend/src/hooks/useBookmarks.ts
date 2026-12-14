import { useCallback, useEffect, useState } from "react";

export interface BookmarkEntry {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  createdAt: number;
  /** "bar" | "other" | id of a custom folder */
  folderId?: string;
}

export interface BookmarkFolder {
  id: string;
  name: string;
}

export const BAR_ID = "bar";
export const OTHER_ID = "other";

const BOOKMARKS_KEY = "axiom-bookmarks";
const FOLDERS_KEY = "axiom-bookmark-folders";

const DEFAULT_FOLDERS: BookmarkFolder[] = [
  { id: "design-systems", name: "Design Systems" },
  { id: "ai-research", name: "AI Research" },
  { id: "engineering", name: "Engineering" },
  { id: "reading-list", name: "Reading List" },
];

const day = (d: number) => new Date(2026, 11, d, 10, 0, 0).getTime();

const DEFAULT_BOOKMARKS: BookmarkEntry[] = [
  { id: "seed-1", title: "MDN CSS Anchor Positioning", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning", createdAt: day(12), folderId: "engineering" },
  { id: "seed-2", title: "Raycast Extensions API", url: "https://developers.raycast.com", createdAt: day(12) - 1000, folderId: BAR_ID },
  { id: "seed-3", title: "Stripe Design Tokens", url: "https://stripe.com", createdAt: day(11), folderId: "design-systems" },
  { id: "seed-4", title: "Linear Method & UI Craft", url: "https://linear.app", createdAt: day(11) - 1000, folderId: BAR_ID },
  { id: "seed-5", title: "Anthropic Prompt Engineering Guide", url: "https://docs.anthropic.com", createdAt: day(10), folderId: "ai-research" },
  { id: "seed-6", title: "Figma Variables Best Practices", url: "https://help.figma.com", createdAt: day(9), folderId: "design-systems" },
  { id: "seed-7", title: "Vercel AI SDK Documentation", url: "https://sdk.vercel.ai", createdAt: day(8), folderId: "ai-research" },
  { id: "seed-8", title: "GitHub — Browser Core", url: "https://github.com", createdAt: day(6), folderId: BAR_ID },
  { id: "seed-9", title: "Inter Variable Font Spec", url: "https://rsms.me/inter", createdAt: day(4), folderId: OTHER_ID },
];

// The four starter bookmarks used before the redesign (replaced by the list above).
const OLD_DEFAULT_IDS = ["bm-1", "bm-2", "bm-3", "bm-4"];
const SEED_KEY = "axiom-bookmarks-seed-v2";

const cleanUrl = (url: string) => url.replace(/\/$/, "").toLowerCase();
const uid = (p = "") => `${p}${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

function loadBookmarks(): BookmarkEntry[] {
  try {
    const saved = localStorage.getItem(BOOKMARKS_KEY);
    const stored: BookmarkEntry[] | null = saved
      ? (JSON.parse(saved) as BookmarkEntry[]).map((b) => ({ ...b, folderId: b.folderId || BAR_ID }))
      : null;
    if (!stored || stored.length === 0) return DEFAULT_BOOKMARKS;
    // one-time: swap the old 4 starter bookmarks for the 9 sample ones
    if (!localStorage.getItem(SEED_KEY)) {
      const base = stored.filter((b) => !OLD_DEFAULT_IDS.includes(b.id));
      const have = new Set(base.map((b) => cleanUrl(b.url)));
      const extra = DEFAULT_BOOKMARKS.filter((d) => !have.has(cleanUrl(d.url)));
      const merged = [...extra, ...base].sort((a, b) => b.createdAt - a.createdAt);
      return merged.length > 0 ? merged : DEFAULT_BOOKMARKS;
    }
    return stored;
  } catch (e) {
    console.error("Failed to parse bookmarks", e);
  }
  return DEFAULT_BOOKMARKS;
}

function loadFolders(): BookmarkFolder[] {
  try {
    const saved = localStorage.getItem(FOLDERS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as BookmarkFolder[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error("Failed to parse bookmark folders", e);
  }
  return DEFAULT_FOLDERS;
}

export interface ImportedBookmark {
  title: string;
  url: string;
  createdAt?: number;
  /** "bar", "other" or a folder name */
  folder?: string;
}

export function useBookmarks() {
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(loadBookmarks);
  const [folders, setFolders] = useState<BookmarkFolder[]>(loadFolders);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
      localStorage.setItem(SEED_KEY, "1");
    }
    catch (e) { console.error("Failed to save bookmarks", e); }
  }, [bookmarks]);

  useEffect(() => {
    try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders)); }
    catch (e) { console.error("Failed to save bookmark folders", e); }
  }, [folders]);

  const isBookmarked = (url?: string) => {
    if (!url) return false;
    const c = cleanUrl(url);
    return bookmarks.some((b) => cleanUrl(b.url) === c);
  };

  /** Returns true if the bookmark was added. */
  const addBookmark = (title: string, url: string, favicon?: string, folderId: string = BAR_ID): boolean => {
    if (!url || isBookmarked(url)) return false;
    const entry: BookmarkEntry = { id: uid(), title: title || url, url, favicon, createdAt: Date.now(), folderId };
    setBookmarks((prev) => [entry, ...prev]);
    return true;
  };

  const updateBookmark = (id: string, patch: Partial<Pick<BookmarkEntry, "title" | "url" | "folderId">>) => {
    setBookmarks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const moveBookmarks = (ids: string[], folderId: string) => {
    const set = new Set(ids);
    setBookmarks((prev) => prev.map((b) => (set.has(b.id) ? { ...b, folderId } : b)));
  };

  const removeBookmark = (id: string) => setBookmarks((prev) => prev.filter((b) => b.id !== id));

  const removeBookmarks = (ids: string[]) => {
    const set = new Set(ids);
    setBookmarks((prev) => prev.filter((b) => !set.has(b.id)));
  };

  /** Put back bookmarks that were just deleted (undo). */
  const restoreBookmarks = (items: BookmarkEntry[]) => {
    setBookmarks((prev) => {
      const have = new Set(prev.map((b) => b.id));
      return [...prev, ...items.filter((i) => !have.has(i.id))].sort((a, b) => b.createdAt - a.createdAt);
    });
  };

  const removeBookmarkByUrl = (url: string) => {
    const c = cleanUrl(url);
    setBookmarks((prev) => prev.filter((b) => cleanUrl(b.url) !== c));
  };

  const toggleBookmark = (title: string, url: string, favicon?: string): boolean => {
    if (isBookmarked(url)) { removeBookmarkByUrl(url); return false; }
    addBookmark(title, url, favicon);
    return true;
  };

  /* ---------------- folders ---------------- */
  const addFolder = (name: string): string | null => {
    const n = name.trim();
    if (!n) return null;
    const existing = folders.find((f) => f.name.toLowerCase() === n.toLowerCase());
    if (existing) return existing.id;
    const id = uid("f-");
    setFolders((prev) => [...prev, { id, name: n }]);
    return id;
  };

  const renameFolder = (id: string, name: string) => {
    const n = name.trim();
    if (!n) return;
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name: n } : f)));
  };

  /** Deleting a folder moves its bookmarks to "Other Bookmarks". */
  const removeFolder = (id: string) => {
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setBookmarks((prev) => prev.map((b) => (b.folderId === id ? { ...b, folderId: OTHER_ID } : b)));
  };

  /* ---------------- import ---------------- */
  /** Returns how many new bookmarks were added (duplicates are skipped). */
  const importBookmarks = useCallback((items: ImportedBookmark[]): number => {
    const seen = new Set(bookmarks.map((b) => cleanUrl(b.url)));
    const nextFolders = [...folders];
    const resolveFolder = (name?: string): string => {
      if (!name) return OTHER_ID;
      const low = name.trim().toLowerCase();
      if (low === "bar" || low === "bookmarks bar" || low === "bookmarks toolbar" || low === "favorites bar") return BAR_ID;
      if (low === "other" || low === "other bookmarks" || low === "other favorites") return OTHER_ID;
      const found = nextFolders.find((f) => f.name.toLowerCase() === low);
      if (found) return found.id;
      const f = { id: uid("f-"), name: name.trim() };
      nextFolders.push(f);
      return f.id;
    };
    const added: BookmarkEntry[] = [];
    for (const it of items) {
      if (!it.url || !/^https?:\/\//i.test(it.url)) continue;
      const c = cleanUrl(it.url);
      if (seen.has(c)) continue;
      seen.add(c);
      added.push({
        id: uid(),
        title: it.title || it.url,
        url: it.url,
        createdAt: it.createdAt || Date.now(),
        folderId: resolveFolder(it.folder),
      });
    }
    if (added.length) {
      setFolders(nextFolders);
      setBookmarks((prev) => [...added, ...prev]);
    }
    return added.length;
  }, [bookmarks, folders]);

  return {
    bookmarks,
    folders,
    isBookmarked,
    addBookmark,
    updateBookmark,
    moveBookmarks,
    removeBookmark,
    removeBookmarks,
    restoreBookmarks,
    removeBookmarkByUrl,
    toggleBookmark,
    addFolder,
    renameFolder,
    removeFolder,
    importBookmarks,
  };
}