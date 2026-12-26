import { useEffect, useState } from "react";

export interface BookmarkEntry {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  createdAt: number;
  /** Optional folder the bookmark lives in. Empty/undefined = All Bookmarks. */
  folder?: string;
}

const BOOKMARKS_KEY = "axiom-bookmarks";
const FOLDERS_KEY = "axiom-bookmark-folders";

const DEFAULT_BOOKMARKS: BookmarkEntry[] = [
  {
    id: "bm-1",
    title: "Google",
    url: "https://www.google.com",
    favicon: "https://www.google.com/favicon.ico",
    createdAt: Date.now() - 100000,
  },
  {
    id: "bm-2",
    title: "GitHub",
    url: "https://github.com",
    favicon: "https://github.githubassets.com/favicons/favicon.svg",
    createdAt: Date.now() - 90000,
  },
  {
    id: "bm-3",
    title: "YouTube",
    url: "https://www.youtube.com",
    favicon: "https://www.youtube.com/s/desktop/favicon.ico",
    createdAt: Date.now() - 80000,
  },
  {
    id: "bm-4",
    title: "Notion",
    url: "https://notion.so",
    favicon: "https://www.notion.so/images/favicon.ico",
    createdAt: Date.now() - 70000,
  },
];

const DEFAULT_FOLDERS = ["Design Systems", "AI Research", "Reading List"];

function normalizeBookmarkUrl(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

function createBookmarkEntry(
  title: string,
  url: string,
  favicon?: string,
  folder?: string,
): BookmarkEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    title: title.trim() || url,
    url: url.trim(),
    favicon,
    createdAt: Date.now(),
    folder: folder || undefined,
  };
}

function readJSON<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved) as T;
  } catch (e) {
    console.error(`Failed to parse ${key}`, e);
  }
  return fallback;
}

export function useBookmarks() {
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(() =>
    readJSON<BookmarkEntry[]>(BOOKMARKS_KEY, DEFAULT_BOOKMARKS),
  );
  const [folders, setFolders] = useState<string[]>(() =>
    readJSON<string[]>(FOLDERS_KEY, DEFAULT_FOLDERS),
  );

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch (e) {
      console.error("Failed to save bookmarks", e);
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
    } catch (e) {
      console.error("Failed to save folders", e);
    }
  }, [folders]);

  const isBookmarked = (url?: string) => {
    if (!url) return false;
    const cleanUrl = normalizeBookmarkUrl(url);
    return bookmarks.some((b) => normalizeBookmarkUrl(b.url) === cleanUrl);
  };

  const addBookmark = (title: string, url: string, favicon?: string, folder?: string) => {
    if (!url || isBookmarked(url)) return;
    const newBookmark = createBookmarkEntry(title, url, favicon, folder);
    setBookmarks((prev) => [newBookmark, ...prev]);
  };

  const removeBookmark = (id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const removeBookmarkByUrl = (url: string) => {
    const cleanUrl = normalizeBookmarkUrl(url);
    setBookmarks((prev) => prev.filter((b) => normalizeBookmarkUrl(b.url) !== cleanUrl));
  };

  const toggleBookmark = (title: string, url: string, favicon?: string): boolean => {
    if (isBookmarked(url)) {
      removeBookmarkByUrl(url);
      return false;
    } else {
      addBookmark(title, url, favicon);
      return true;
    }
  };

  /** Import Netscape HTML bookmarks, deduplicating against existing URLs, and return the imported count. */
  const importBookmarksHtml = (htmlText: string): number => {
    if (!htmlText || !htmlText.trim()) return 0;

    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const anchors = Array.from(doc.querySelectorAll("a[href]"));
    const seenUrls = new Set(bookmarks.map((b) => normalizeBookmarkUrl(b.url)));
    const imported: BookmarkEntry[] = [];

    for (const anchor of anchors) {
      const rawHref = (anchor.getAttribute("href") ?? "").trim();
      if (!/^https?:\/\//i.test(rawHref)) continue;

      const normalized = normalizeBookmarkUrl(rawHref);
      if (seenUrls.has(normalized)) continue;
      seenUrls.add(normalized);

      const rawTitle = (anchor.textContent ?? "").trim();
      const iconAttr = (anchor.getAttribute("icon") ?? "").trim();
      const favicon = /^(https?:|data:image\/)/i.test(iconAttr) ? iconAttr : undefined;
      imported.push(createBookmarkEntry(rawTitle || rawHref, rawHref, favicon));
    }

    if (imported.length > 0) {
      setBookmarks((prev) => {
        const existing = new Set(prev.map((b) => normalizeBookmarkUrl(b.url)));
        const fresh = imported.filter((entry) => !existing.has(normalizeBookmarkUrl(entry.url)));
        return fresh.length > 0 ? [...fresh, ...prev] : prev;
      });
    }

    return imported.length;
  };

  /** Move a bookmark into a folder (pass undefined to unsort). */
  const moveBookmark = (id: string, folder?: string) => {
    setBookmarks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, folder: folder || undefined } : b)),
    );
  };

  /** Create a new folder. No-op if the name already exists. */
  const addFolder = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setFolders((prev) => (prev.some((f) => f === trimmed) ? prev : [...prev, trimmed]));
  };

  /** Rename a folder and update every bookmark that was in it. */
  const renameFolder = (oldName: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return;
    setFolders((prev) =>
      prev.map((f) => (f === oldName ? trimmed : f)).filter(
        (f, i, arr) => arr.indexOf(f) === i,
      ),
    );
    setBookmarks((prev) =>
      prev.map((b) => (b.folder === oldName ? { ...b, folder: trimmed } : b)),
    );
  };

  /** Delete a folder; bookmarks that were in it become unsorted. */
  const removeFolder = (name: string) => {
    setFolders((prev) => prev.filter((f) => f !== name));
    setBookmarks((prev) =>
      prev.map((b) => (b.folder === name ? { ...b, folder: undefined } : b)),
    );
  };

  /** Reorder folders by moving sourceName to targetName's position. */
  const reorderFolders = (sourceName: string, targetName: string) => {
    if (!sourceName || !targetName || sourceName === targetName) return;
    setFolders((prev) => {
      const fromIndex = prev.indexOf(sourceName);
      const toIndex = prev.indexOf(targetName);
      if (fromIndex === -1 || toIndex === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  return {
    bookmarks,
    folders,
    isBookmarked,
    addBookmark,
    removeBookmark,
    removeBookmarkByUrl,
    toggleBookmark,
    importBookmarksHtml,
    moveBookmark,
    addFolder,
    renameFolder,
    removeFolder,
    reorderFolders,
  };
}
