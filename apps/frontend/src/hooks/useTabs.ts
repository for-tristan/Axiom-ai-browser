import { useState, useRef } from "react";
import type { InternalPageId, Tab, StoredTab } from "../types/browser";

const MAX_CLOSED_TABS = 10;
const INITIAL_TABS: Tab[] = [{ id: 1, title: "New Tab", active: true, url: "" }];

const INTERNAL_PAGE_META: Record<InternalPageId, { title: string; url: string }> = {
  settings: { title: "Settings", url: "axiom://settings" },
  history: { title: "History", url: "axiom://history" },
  bookmarks: { title: "Bookmarks", url: "axiom://bookmarks" },
  downloads: { title: "Downloads", url: "axiom://downloads" },
};

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>(INITIAL_TABS);
  const activeTabIdRef = useRef(INITIAL_TABS[0].id);
  const nextTabIdRef = useRef(2);
  const closedTabsRef = useRef<StoredTab[]>([]);

  const activeTab = tabs.find((t) => t.active);

  function addTab(url = "", title?: string) {
    const newId = nextTabIdRef.current++;
    activeTabIdRef.current = newId;
    const internalMatch = url.match(/^axiom:\/\/(settings|history|bookmarks|downloads)$/i);
    const internalPage = internalMatch
      ? (internalMatch[1].toLowerCase() as InternalPageId)
      : undefined;

    setTabs((currentTabs) => [
      ...currentTabs.map((tab) => ({ ...tab, active: false })),
      {
        id: newId,
        title:
          title ??
          (internalPage
            ? INTERNAL_PAGE_META[internalPage].title
            : url
              ? hostnameOf(url)
              : "New Tab"),
        active: true,
        url,
        initialUrl: internalPage ? undefined : url || undefined,
        internalPage,
      },
    ]);
  }

  function closeTab(id: number) {
    if (tabs.length === 1) return;
    const closedIndex = tabs.findIndex((tab) => tab.id === id);
    if (closedIndex < 0) return;
    const closingTab = tabs[closedIndex];
    if (closingTab.closing) return;

    const restorableUrl = closingTab.url || closingTab.initialUrl;
    if (restorableUrl && !restorableUrl.startsWith("axiom://")) {
      closedTabsRef.current.push({
        url: restorableUrl,
        title: closingTab.title,
      });
      if (closedTabsRef.current.length > MAX_CLOSED_TABS) {
        closedTabsRef.current.shift();
      }
    }

    const closedTabWasActive = closingTab.active;
    const remainingTabs = tabs.filter((tab) => tab.id !== id);

    if (closedTabWasActive) {
      const nextActiveIndex = Math.min(closedIndex, remainingTabs.length - 1);
      const nextActiveTab = remainingTabs[nextActiveIndex];
      activeTabIdRef.current = nextActiveTab.id;
    }

    setTabs(
      tabs.map((tab) => {
        if (tab.id === id) return { ...tab, closing: true, active: false };
        if (closedTabWasActive) return { ...tab, active: tab.id === activeTabIdRef.current };
        return tab;
      })
    );

    window.setTimeout(() => {
      setTabs((current) => {
        const filtered = current.filter((tab) => tab.id !== id);
        if (filtered.length === 0) {
          const newId = nextTabIdRef.current++;
          activeTabIdRef.current = newId;
          return [{ id: newId, title: "New Tab", active: true, url: "" }];
        }
        return filtered;
      });
    }, 180);
  }

  function selectTab(id: number) {
    activeTabIdRef.current = id;
    setTabs((currentTabs) => currentTabs.map((tab) => ({ ...tab, active: tab.id === id })));
  }

  function reopenClosedTab() {
    const entry = closedTabsRef.current.pop();
    if (entry) addTab(entry.url, entry.title);
  }

  function updateTab(id: number, updates: Partial<Tab>) {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)));
  }

  return {
    tabs,
    setTabs,
    activeTab,
    addTab,
    closeTab,
    selectTab,
    reopenClosedTab,
    updateTab,
    activeTabId: activeTab?.id ?? tabs[0].id,
  };
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}