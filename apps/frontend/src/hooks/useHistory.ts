import { useCallback, useEffect, useMemo, useState } from "react";

export interface HistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
  favicon?: string;
  thumbnail?: string;
}

export interface HistoryThumbnailEntry {
  url: string;
  dataUrl: string;
  updatedAt: number;
}

const HISTORY_KEY = "axiom-history";
const HISTORY_THUMBS_KEY = "axiom-history-thumbs";
const MAX_HISTORY = 1000;
const MAX_HISTORY_THUMBS = 12;

function normalizeThumbUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const origin = parsed.origin.toLowerCase();
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${origin}${path}${parsed.search}`;
  } catch {
    return trimmed.replace(/\/$/, "").toLowerCase();
  }
}

function readThumbnailCache(): HistoryThumbnailEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_THUMBS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter(
          (item): item is HistoryThumbnailEntry =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as HistoryThumbnailEntry).url === "string" &&
            typeof (item as HistoryThumbnailEntry).dataUrl === "string"
        )
        .slice(0, MAX_HISTORY_THUMBS);
    }
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed as Record<string, unknown>)
        .filter(([, value]) => typeof value === "string")
        .slice(0, MAX_HISTORY_THUMBS)
        .map(([url, dataUrl]) => ({
          url,
          dataUrl: dataUrl as string,
          updatedAt: Date.now(),
        }));
    }
  } catch (e) {
    console.error("Failed to parse history thumbnails from storage", e);
  }
  return [];
}

export function useHistory() {
  const [entries, setEntries] = useState<HistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error("Failed to parse history from storage", e);
    }
    return [
      {
        id: "hist-default-1",
        title: "Google",
        url: "https://www.google.com",
        visitedAt: Date.now() - 1000 * 60 * 35,
        favicon: "https://www.google.com/favicon.ico",
      },
      {
        id: "hist-default-2",
        title: "GitHub: Let's build from here",
        url: "https://github.com",
        visitedAt: Date.now() - 1000 * 60 * 120,
        favicon: "https://github.githubassets.com/favicons/favicon.svg",
      },
      {
        id: "hist-default-3",
        title: "YouTube",
        url: "https://www.youtube.com",
        visitedAt: Date.now() - 1000 * 60 * 60 * 24,
        favicon: "https://www.youtube.com/s/desktop/favicon.ico",
      },
    ];
  });

  const [thumbEntries, setThumbEntries] = useState<HistoryThumbnailEntry[]>(readThumbnailCache);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
    } catch (e) {
      console.error("Failed to save history", e);
    }
  }, [entries]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_THUMBS_KEY, JSON.stringify(thumbEntries));
    } catch (e) {
      try {
        localStorage.setItem(HISTORY_THUMBS_KEY, JSON.stringify(thumbEntries.slice(0, 4)));
      } catch {
        console.error("Failed to save history thumbnails", e);
      }
    }
  }, [thumbEntries]);

  const addEntry = useCallback((title: string, url: string, favicon?: string) => {
    if (!url || url === "about:blank" || url.startsWith("data:")) return;

    setEntries((prev) => {
      // Avoid duplicate consecutive entry within 10 seconds for same URL
      if (prev.length > 0 && prev[0].url === url && Date.now() - prev[0].visitedAt < 10000) {
        const titleChanged = Boolean(title && prev[0].title !== title);
        const faviconChanged = Boolean(favicon && prev[0].favicon !== favicon);
        if (titleChanged || faviconChanged) {
          const updated = [...prev];
          updated[0] = {
            ...updated[0],
            title: title || updated[0].title,
            favicon: favicon || updated[0].favicon,
          };
          return updated;
        }
        return prev;
      }

      const newEntry: HistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        title: title || url,
        url,
        visitedAt: Date.now(),
        favicon,
      };

      return [newEntry, ...prev.filter((e) => e.url !== url || Date.now() - e.visitedAt > 1000 * 60 * 60 * 24)].slice(
        0,
        MAX_HISTORY
      );
    });
  }, []);

  const removeEntries = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    setEntries((prev) => prev.filter((e) => !idSet.has(e.id)));
  }, []);

  const clearHistory = useCallback(() => {
    setEntries([]);
    setThumbEntries([]);
  }, []);

  const setHistoryThumbnail = useCallback((url: string, dataUrl: string) => {
    const key = normalizeThumbUrl(url);
    if (!key || !dataUrl || url === "about:blank") return;

    setThumbEntries((prev) => {
      const existing = prev.find((item) => normalizeThumbUrl(item.url) === key);
      if (existing && existing.dataUrl === dataUrl) {
        return prev;
      }
      const nextItem: HistoryThumbnailEntry = {
        url,
        dataUrl,
        updatedAt: Date.now(),
      };
      return [
        nextItem,
        ...prev.filter((item) => normalizeThumbUrl(item.url) !== key),
      ].slice(0, MAX_HISTORY_THUMBS);
    });
  }, []);

  const thumbnailByUrl = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of thumbEntries) {
      map[item.url] = item.dataUrl;
      const normalized = normalizeThumbUrl(item.url);
      if (normalized && !(normalized in map)) {
        map[normalized] = item.dataUrl;
      }
    }
    return map;
  }, [thumbEntries]);

  const getHistoryThumbnail = useCallback(
    (url: string): string | undefined => {
      if (!url) return undefined;
      return thumbnailByUrl[url] ?? thumbnailByUrl[normalizeThumbUrl(url)];
    },
    [thumbnailByUrl]
  );

  const entriesWithThumbnails = useMemo(
    () =>
      entries.map((entry) => {
        const thumbnail = getHistoryThumbnail(entry.url);
        return thumbnail ? { ...entry, thumbnail } : entry;
      }),
    [entries, getHistoryThumbnail]
  );

  const recentHistory = useMemo(() => {
    const seen = new Set<string>();
    const out: HistoryEntry[] = [];
    for (const entry of entriesWithThumbnails) {
      if (!entry.url || !/^https?:\/\//i.test(entry.url)) continue;
      const key = entry.url.replace(/\/$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
      if (out.length >= 6) break;
    }
    return out;
  }, [entriesWithThumbnails]);

  return {
    entries: entriesWithThumbnails,
    recentHistory,
    thumbnailByUrl,
    addEntry,
    removeEntries,
    clearHistory,
    setHistoryThumbnail,
    getHistoryThumbnail,
  };
}
