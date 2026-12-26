import { useCallback, useEffect, useRef, useState } from "react";

export type ArchivedTab = {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  workspaceId: string;
  archivedAt: number;
};

export type AutoArchiveHours = 0 | 6 | 12 | 24;

const ARCHIVED_TABS_KEY = "axiom-archived-tabs";
const AUTO_ARCHIVE_HOURS_KEY = "axiom-auto-archive-hours";
const MAX_ARCHIVED_TABS = 100;
const DEFAULT_AUTO_ARCHIVE_HOURS: AutoArchiveHours = 12;

function isValidAutoArchiveHours(value: unknown): value is AutoArchiveHours {
  return value === 0 || value === 6 || value === 12 || value === 24;
}

function isArchivableUrl(url: string | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower === "about:blank" ||
    lower.startsWith("axiom://") ||
    lower.startsWith("about:") ||
    lower.startsWith("data:") ||
    lower.startsWith("javascript:")
  ) {
    return false;
  }
  return true;
}

function loadAutoArchiveHours(): AutoArchiveHours {
  try {
    const raw = localStorage.getItem(AUTO_ARCHIVE_HOURS_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidAutoArchiveHours(parsed)) return parsed;
    }
  } catch (e) {
    console.error("Failed to parse auto-archive hours from storage", e);
  }
  return DEFAULT_AUTO_ARCHIVE_HOURS;
}

function loadArchivedTabs(): ArchivedTab[] {
  try {
    const raw = localStorage.getItem(ARCHIVED_TABS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter((item): item is ArchivedTab => {
        if (!item || typeof item !== "object") return false;
        const entry = item as Partial<ArchivedTab>;
        return (
          typeof entry.id === "string" &&
          typeof entry.title === "string" &&
          typeof entry.url === "string" &&
          isArchivableUrl(entry.url) &&
          typeof entry.workspaceId === "string" &&
          entry.workspaceId.length > 0 &&
          typeof entry.archivedAt === "number" &&
          Number.isFinite(entry.archivedAt)
        );
      })
      .map((entry) => ({
        id: entry.id,
        title: entry.title,
        url: entry.url,
        ...(typeof entry.favicon === "string" && entry.favicon ? { favicon: entry.favicon } : {}),
        workspaceId: entry.workspaceId,
        archivedAt: entry.archivedAt,
      }))
      .sort((a, b) => b.archivedAt - a.archivedAt);
    return valid.slice(0, MAX_ARCHIVED_TABS);
  } catch (e) {
    console.error("Failed to parse archived tabs from storage", e);
    return [];
  }
}

function makeArchiveKey(workspaceId: string, url: string): string {
  return `${workspaceId}\0${url}`;
}

export function useArchivedTabs() {
  const [archivedTabs, setArchivedTabs] = useState<ArchivedTab[]>(loadArchivedTabs);
  const [autoArchiveHours, setAutoArchiveHoursState] =
    useState<AutoArchiveHours>(loadAutoArchiveHours);

  const archivedTabsRef = useRef<ArchivedTab[]>(archivedTabs);

  useEffect(() => {
    archivedTabsRef.current = archivedTabs;
    try {
      localStorage.setItem(ARCHIVED_TABS_KEY, JSON.stringify(archivedTabs));
    } catch (e) {
      console.error("Failed to save archived tabs", e);
    }
  }, [archivedTabs]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_ARCHIVE_HOURS_KEY, JSON.stringify(autoArchiveHours));
    } catch (e) {
      console.error("Failed to save auto-archive hours", e);
    }
  }, [autoArchiveHours]);

  const setAutoArchiveHours = useCallback((hours: AutoArchiveHours) => {
    if (!isValidAutoArchiveHours(hours)) return;
    setAutoArchiveHoursState(hours);
  }, []);

  const archiveTabs = useCallback(
    (
      items: Array<{
        title: string;
        url: string;
        favicon?: string;
        workspaceId: string;
      }>,
    ) => {
      if (!items.length) return;
      const now = Date.now();
      const prev = archivedTabsRef.current;
      const existingByKey = new Map<string, ArchivedTab>();
      for (const entry of prev) {
        existingByKey.set(makeArchiveKey(entry.workspaceId, entry.url), entry);
      }

      const incomingByKey = new Map<string, ArchivedTab>();
      for (const item of items) {
        if (!item.workspaceId || !isArchivableUrl(item.url)) continue;
        const cleanUrl = item.url.trim();
        const key = makeArchiveKey(item.workspaceId, cleanUrl);
        const existing = existingByKey.get(key);
        const cleanTitle = item.title?.trim() || existing?.title || cleanUrl;
        const cleanFavicon = item.favicon || existing?.favicon;

        // Re-inserting removes earlier duplicate within the same batch so newest order wins
        if (incomingByKey.has(key)) {
          incomingByKey.delete(key);
        }
        incomingByKey.set(key, {
          id: existing?.id ?? `arch-${now}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleanTitle,
          url: cleanUrl,
          ...(cleanFavicon ? { favicon: cleanFavicon } : {}),
          workspaceId: item.workspaceId,
          archivedAt: now,
        });
      }

      if (incomingByKey.size === 0) return;

      const dedupedPrev = prev.filter(
        (entry) => !incomingByKey.has(makeArchiveKey(entry.workspaceId, entry.url)),
      );
      const next = [...Array.from(incomingByKey.values()), ...dedupedPrev].slice(
        0,
        MAX_ARCHIVED_TABS,
      );
      archivedTabsRef.current = next;
      setArchivedTabs(next);
    },
    [],
  );

  const restoreArchivedTab = useCallback((id: string): ArchivedTab | undefined => {
    const target = archivedTabsRef.current.find((entry) => entry.id === id);
    if (!target) return undefined;
    const next = archivedTabsRef.current.filter((entry) => entry.id !== id);
    archivedTabsRef.current = next;
    setArchivedTabs(next);
    return target;
  }, []);

  const removeArchivedTab = useCallback((id: string): void => {
    const next = archivedTabsRef.current.filter((entry) => entry.id !== id);
    if (next.length === archivedTabsRef.current.length) return;
    archivedTabsRef.current = next;
    setArchivedTabs(next);
  }, []);

  const clearWorkspaceArchive = useCallback((workspaceId: string): void => {
    if (!workspaceId) return;
    const next = archivedTabsRef.current.filter((entry) => entry.workspaceId !== workspaceId);
    if (next.length === archivedTabsRef.current.length) return;
    archivedTabsRef.current = next;
    setArchivedTabs(next);
  }, []);

  return {
    archivedTabs,
    autoArchiveHours,
    setAutoArchiveHours,
    archiveTabs,
    restoreArchivedTab,
    removeArchivedTab,
    clearWorkspaceArchive,
  };
}
