import { useEffect, useState } from "react";

export interface BookmarkEntry {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  createdAt: number;
}

const BOOKMARKS_KEY = "axiom-bookmarks";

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
    url: "https://www.notion.so",
    favicon: "https://www.notion.so/images/favicon.ico",
    createdAt: Date.now() - 70000,
  },
];

function normalizeUrl(value: string): string {
  try {
    const parsed = new URL(
      /^https?:\/\//i.test(value.trim())
        ? value.trim()
        : `https://${value.trim()}`
    );

    return (
      `${parsed.protocol}//${parsed.host}` +
      `${parsed.pathname.replace(/\/+$/, "") || "/"}` +
      `${parsed.search}${parsed.hash}`
    ).toLowerCase();
  } catch {
    return value.trim().replace(/\/+$/, "").toLowerCase();
  }
}

function loadBookmarks(): BookmarkEntry[] {
  try {
    const saved = localStorage.getItem(BOOKMARKS_KEY);

    if (saved !== null) {
      const parsed = JSON.parse(saved);

      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item) =>
            item &&
            typeof item.id === "string" &&
            typeof item.title === "string" &&
            typeof item.url === "string"
        );
      }
    }
  } catch (error) {
    console.error("[Bookmarks] Load failed:", error);
  }

  return DEFAULT_BOOKMARKS;
}

function persistBookmarks(items: BookmarkEntry[]): boolean {
  try {
    localStorage.setItem(
      BOOKMARKS_KEY,
      JSON.stringify(items)
    );

    // Verify that the data was actually written.
    const verification = localStorage.getItem(BOOKMARKS_KEY);

    if (verification !== JSON.stringify(items)) {
      console.error("[Bookmarks] Storage verification failed.");
      return false;
    }

    return true;
  } catch (error) {
    console.error("[Bookmarks] Save failed:", error);
    return false;
  }
}

export function useBookmarks() {
  const [bookmarks, setBookmarks] =
    useState<BookmarkEntry[]>(loadBookmarks);

  // Keep storage synchronized with React state.
  useEffect(() => {
    persistBookmarks(bookmarks);
  }, [bookmarks]);

  const isBookmarked = (url?: string): boolean => {
    if (!url?.trim()) return false;

    const normalized = normalizeUrl(url);

    return bookmarks.some(
      (item) => normalizeUrl(item.url) === normalized
    );
  };

  const addBookmark = (
    title: string,
    url: string,
    favicon?: string
  ): boolean => {
    const cleanTitle = title.trim();
    const cleanUrl = url.trim();

    if (!cleanTitle || !cleanUrl) return false;

    const normalized = normalizeUrl(cleanUrl);

    if (
      bookmarks.some(
        (item) => normalizeUrl(item.url) === normalized
      )
    ) {
      console.warn("[Bookmarks] Already exists:", cleanUrl);
      return false;
    }

    const newBookmark: BookmarkEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: cleanTitle,
      url: cleanUrl,
      favicon,
      createdAt: Date.now(),
    };

    const updated = [newBookmark, ...bookmarks];

    if (!persistBookmarks(updated)) {
      return false;
    }

    setBookmarks(updated);
    console.log("[Bookmarks] Successfully added:", newBookmark);

    return true;
  };

  const updateBookmark = (
    id: string,
    title: string,
    url: string
  ): boolean => {
    const cleanTitle = title.trim();
    const cleanUrl = url.trim();

    if (!cleanTitle || !cleanUrl) return false;

    const normalized = normalizeUrl(cleanUrl);

    const duplicate = bookmarks.some(
      (item) =>
        item.id !== id &&
        normalizeUrl(item.url) === normalized
    );

    if (duplicate) return false;

    const updated = bookmarks.map((item) =>
      item.id === id
        ? {
            ...item,
            title: cleanTitle,
            url: cleanUrl,
          }
        : item
    );

    if (!updated.some((item) => item.id === id)) {
      return false;
    }

    if (!persistBookmarks(updated)) {
      return false;
    }

    setBookmarks(updated);
    return true;
  };

  const removeBookmark = (id: string): void => {
    const updated = bookmarks.filter(
      (item) => item.id !== id
    );

    if (persistBookmarks(updated)) {
      setBookmarks(updated);
    }
  };

  const removeBookmarkByUrl = (url: string): void => {
    const normalized = normalizeUrl(url);

    const updated = bookmarks.filter(
      (item) => normalizeUrl(item.url) !== normalized
    );

    if (persistBookmarks(updated)) {
      setBookmarks(updated);
    }
  };

  const toggleBookmark = (
    title: string,
    url: string,
    favicon?: string
  ): boolean => {
    if (isBookmarked(url)) {
      removeBookmarkByUrl(url);
      return false;
    }

    return addBookmark(title, url, favicon);
  };

  return {
    bookmarks,
    isBookmarked,
    addBookmark,
    updateBookmark,
    removeBookmark,
    removeBookmarkByUrl,
    toggleBookmark,
  };
}

export default useBookmarks;