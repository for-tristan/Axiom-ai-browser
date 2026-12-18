import { useEffect, useRef, useState } from 'react';
import type { InternalPageId, Tab, StoredTab } from '../types/browser';

const MAX_CLOSED_TABS = 10;
/** Upper bound on restored tabs, so a corrupted session can't open hundreds of webviews. */
const MAX_RESTORED_TABS = 30;
const SESSION_KEY = 'axiom-tabs-session';
const INITIAL_TABS: Tab[] = [{ id: 1, title: "New Tab", active: true, url: "" }];

interface SessionTab {
  url: string;
  title: string;
  favicon?: string;
  active?: boolean;
}

/**
 * Read the previous run's tabs out of localStorage (and clear the key, so
 * the current run's saving never overwrites them). They are NOT restored
 * into the UI: startup always begins with a single New Tab, like Chrome.
 * Ctrl+Shift+T picks the stashed session up via reopenClosedTab().
 */
function loadPendingSession(): SessionTab[] {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    const saved: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(saved)) return [];

    const session: SessionTab[] = [];
    for (const entry of saved.slice(0, MAX_RESTORED_TABS)) {
      if (!entry || typeof entry !== 'object') continue;
      const { url, title, favicon, active } = entry as Partial<SessionTab>;
      if (typeof title !== 'string' || typeof url !== 'string') continue;
      if (!/^https?:\/\//i.test(url)) continue; // only real pages reopen
      session.push({
        url,
        title: title.slice(0, 300),
        ...(typeof favicon === 'string' ? { favicon } : {}),
        ...(active === true ? { active: true } : {}),
      });
    }
    return session;
  } catch {
    return [];
  }
}

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>(INITIAL_TABS);
  const activeTabIdRef = useRef(INITIAL_TABS[0].id);
  const nextTabIdRef = useRef(INITIAL_TABS[0].id + 1);
  const closedTabsRef = useRef<StoredTab[]>([]);
  // The previous run's tabs, held in memory until the user asks for them.
  const pendingSessionRef = useRef<SessionTab[]>(loadPendingSession());

  const activeTab = tabs.find(t => t.active);

  // Persist the open tabs so the NEXT launch can reopen them via
  // Ctrl+Shift+T. Tabs that are playing their exit animation are skipped.
  useEffect(() => {
    try {
      const session: SessionTab[] = tabs
        .filter((tab) => !tab.closing)
        .map((tab) => ({ url: tab.url, title: tab.title, favicon: tab.favicon, active: tab.active }));
      if (session.length > 0) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch { /* storage unavailable: this session stays in memory only */ }
  }, [tabs]);

  function rememberClosed(tab: Tab) {
    closedTabsRef.current.push({ url: tab.url || tab.initialUrl || "", title: tab.title });
    if (closedTabsRef.current.length > MAX_CLOSED_TABS) {
      closedTabsRef.current.shift();
    }
  }

  function addTab(url = "", title?: string) {
    const newId = nextTabIdRef.current++;
    activeTabIdRef.current = newId;
    // An axiom:// URL (e.g. "axiom://downloads") is an *internal* page, not a
    // web page to load. Detect it here so the new tab renders the React page
    // component instead of a <webview> that tries to fetch the axiom:// URL
    // (which has no OS handler and shows a blank "get an app" dialog).
    const internalMatch = url.match(/^axiom:\/\/(settings|history|bookmarks|downloads)$/i);
    const internalPage = internalMatch
      ? (internalMatch[1].toLowerCase() as InternalPageId)
      : undefined;
    const internalTitle =
      internalPage === 'settings' ? 'Settings'
      : internalPage === 'history' ? 'History'
      : internalPage === 'bookmarks' ? 'Bookmarks'
      : internalPage === 'downloads' ? 'Downloads'
      : undefined;

    setTabs((currentTabs) => [
      ...currentTabs.map((tab) => ({ ...tab, active: false })),
      {
        id: newId,
        title: title ?? internalTitle ?? (url ? hostnameOf(url) : "New Tab"),
        active: true,
        url,
        initialUrl: internalPage ? undefined : url || undefined,
        internalPage,
      },
    ]);
    return newId;
  }

  // Open a local PDF file in its own in-app tab (rendered by PdfViewer), not a
  // separate OS window. Sets internalPage="pdf" + pdfPath; the address bar
  // shows axiom://pdf. Reuses the active tab if it's blank/internal, else
  // opens a new one — same UX as openInternalPage for the other internal pages.
  function openPdfTab(pdfPath: string, title?: string) {
    const newId = nextTabIdRef.current++;
    activeTabIdRef.current = newId;
    const fileTitle = title ?? (pdfPath.replace(/^.*[\\/]/, "") || "PDF");
    setTabs((currentTabs) => [
      ...currentTabs.map((tab) => ({ ...tab, active: false })),
      {
        id: newId,
        title: fileTitle,
        active: true,
        url: "axiom://pdf",
        initialUrl: undefined,
        internalPage: "pdf",
        pdfPath,
      },
    ]);
  }

  function closeTab(id: number) {
    if (tabs.length === 1) return;
    const closedIndex = tabs.findIndex((tab) => tab.id === id);
    if (closedIndex < 0) return;
    const closingTab = tabs[closedIndex];
    // Don't re-close a tab that's already animating out.
    if (closingTab.closing) return;

    if (closingTab.initialUrl) rememberClosed(closingTab);

    const closedTabWasActive = closingTab.active;
    const remainingTabs = tabs.filter((tab) => tab.id !== id);

    if (closedTabWasActive) {
      const nextActiveIndex = Math.min(closedIndex, remainingTabs.length - 1);
      const nextActiveTab = remainingTabs[nextActiveIndex];
      activeTabIdRef.current = nextActiveTab.id;
    }

    // Phase 1: mark the tab as closing so it plays the exit animation.
    // Switch the active tab immediately if needed so the UI updates
    // without waiting for the animation to finish.
    setTabs(tabs.map((tab) => {
      if (tab.id === id) return { ...tab, closing: true, active: false };
      if (closedTabWasActive) return { ...tab, active: tab.id === activeTabIdRef.current };
      return tab;
    }));

    // Phase 2: after the exit animation, remove the tab from state.
    window.setTimeout(() => {
      setTabs((current) => {
        const filtered = current.filter((tab) => tab.id !== id);
        // If we just removed the last tab, add a fresh New Tab.
        if (filtered.length === 0) {
          const newId = nextTabIdRef.current++;
          activeTabIdRef.current = newId;
          return [{ id: newId, title: "New Tab", active: true, url: "" }];
        }
        return filtered;
      });
    }, 180);
  }

  // Shared by "close others" / "close tabs to the right": plays the same
  // two-phase exit animation as closeTab. `anchorId` must not be in
  // `targets`; it becomes active if the active tab is among the closed ones.
  function removeTabs(targets: Tab[], anchorId: number) {
    if (targets.length === 0) return;
    const ids = new Set(targets.map((tab) => tab.id));
    for (const tab of targets) {
      if (tab.initialUrl) rememberClosed(tab);
    }
    const activeClosed = targets.some((tab) => tab.active);
    if (activeClosed) activeTabIdRef.current = anchorId;

    setTabs(tabs.map((tab) => {
      if (ids.has(tab.id)) return { ...tab, closing: true, active: false };
      if (activeClosed) return { ...tab, active: tab.id === anchorId };
      return tab;
    }));

    window.setTimeout(() => {
      setTabs((current) => current.filter((tab) => !ids.has(tab.id)));
    }, 180);
  }

  function closeOthers(id: number) {
    const anchor = tabs.find((tab) => tab.id === id && !tab.closing);
    if (!anchor) return;
    removeTabs(tabs.filter((tab) => tab.id !== id && !tab.closing), id);
  }

  function closeTabsToRight(id: number) {
    const index = tabs.findIndex((tab) => tab.id === id && !tab.closing);
    if (index < 0) return;
    removeTabs(tabs.filter((tab, i) => i > index && !tab.closing), id);
  }

  function duplicateTab(id: number) {
    const tab = tabs.find((t) => t.id === id && !t.closing);
    if (!tab) return;
    addTab(tab.url, tab.url ? tab.title : undefined);
  }

  function selectTab(id: number) {
    activeTabIdRef.current = id;
    setTabs((currentTabs) =>
      currentTabs.map((tab) => ({ ...tab, active: tab.id === id })),
    );
  }

  function reopenClosedTab() {
    // Fresh presses first reopen the tabs closed during this run.
    const entry = closedTabsRef.current.pop();
    if (entry) { addTab(entry.url, entry.title); return; }

    // Nothing left in this run: bring back the whole previous session in
    // one go (Chrome's Ctrl+Shift+T after a restart).
    const session = pendingSessionRef.current;
    if (session.length === 0) return;
    pendingSessionRef.current = [];

    const restored: Tab[] = session.map((item) => {
      const id = nextTabIdRef.current++;
      return {
        id,
        title: item.title,
        active: false,
        url: item.url,
        initialUrl: item.url,
        ...(item.favicon ? { favicon: item.favicon } : {}),
      };
    });
    const activeIndex = session.findIndex((item) => item.active === true);
    const activeId = restored[Math.max(0, activeIndex)].id;
    activeTabIdRef.current = activeId;
    setTabs(restored.map((tab) => ({ ...tab, active: tab.id === activeId })));
  }

  function updateTab(id: number, updates: Partial<Tab>) {
    setTabs(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
  }

  return {
    tabs,
    setTabs,
    activeTab,
    addTab,
    openPdfTab,
    closeTab,
    selectTab,
    reopenClosedTab,
    updateTab,
    closeOthers,
    closeTabsToRight,
    duplicateTab,
    activeTabId: activeTab?.id ?? tabs[0].id
  };
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
