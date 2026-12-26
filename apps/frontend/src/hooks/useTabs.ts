import { useEffect, useRef, useState } from 'react';
import type { InternalPageId, Tab } from '../types/browser';

interface ClosedTabEntry {
  url: string;
  title: string;
  workspaceId?: string;
  pinned?: boolean;
  folderId?: string;
  favicon?: string;
  internalPage?: InternalPageId;
  pdfPath?: string;
}

const MAX_CLOSED_TABS = 10;
/** Upper bound on restored tabs, so a corrupted session can't open hundreds of webviews. */
const MAX_RESTORED_TABS = 30;
const SESSION_KEY = 'axiom-tabs-session';

interface SessionTab {
  url: string;
  title: string;
  favicon?: string;
  active?: boolean;
  workspaceId?: string;
  pinned?: boolean;
  folderId?: string;
}

/**
 * Read the previous run's tabs out of localStorage (and clear the key, so
 * the current run's saving never overwrites them). They are NOT restored
 * into the UI: startup always begins with a single New Tab, like Chrome.
 * Ctrl+Shift+T picks the stashed session up via reopenClosedTab().
 */
let cachedPendingSession: SessionTab[] | null = null;

function loadPendingSession(): SessionTab[] {
  if (cachedPendingSession !== null) return cachedPendingSession;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    const saved: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(saved)) {
      cachedPendingSession = [];
      return cachedPendingSession;
    }

    const session: SessionTab[] = [];
    for (const entry of saved.slice(0, MAX_RESTORED_TABS)) {
      if (!entry || typeof entry !== 'object') continue;
      const { url, title, favicon, active, workspaceId, pinned, folderId } = entry as Partial<SessionTab>;
      if (typeof title !== 'string' || typeof url !== 'string') continue;
      if (!/^https?:\/\//i.test(url)) continue; // only real pages reopen
      session.push({
        url,
        title: title.slice(0, 300),
        ...(typeof favicon === 'string' ? { favicon } : {}),
        ...(active === true ? { active: true } : {}),
        ...(typeof workspaceId === 'string' ? { workspaceId } : {}),
        ...(pinned === true ? { pinned: true } : {}),
        ...(typeof folderId === 'string' && pinned !== true ? { folderId } : {}),
      });
    }
    cachedPendingSession = session;
    return cachedPendingSession;
  } catch {
    cachedPendingSession = [];
    return cachedPendingSession;
  }
}

export function useTabs(activeWorkspaceId: string) {
  const [tabs, setTabs] = useState<Tab[]>(() => [
    { id: 1, title: "New Tab", active: true, url: "", workspaceId: activeWorkspaceId, lastActiveAt: Date.now() },
  ]);
  const activeTabIdRef = useRef(1);
  const nextTabIdRef = useRef(2);
  const activeWorkspaceIdRef = useRef(activeWorkspaceId);
  const lastActiveTabByWorkspaceRef = useRef<Record<string, number>>({});
  const closedTabsRef = useRef<ClosedTabEntry[]>([]);
  // The previous run's tabs, held in memory until the user asks for them.
  const pendingSessionRef = useRef<SessionTab[]>(loadPendingSession());

  useEffect(() => {
    activeWorkspaceIdRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);

  const activeTab = tabs.find(t => t.active);

  // Persist the open tabs so the NEXT launch can reopen them via
  // Ctrl+Shift+T. Tabs that are playing their exit animation are skipped.
  useEffect(() => {
    try {
      const session: SessionTab[] = tabs
        .filter((tab) => !tab.closing)
        .map((tab) => ({
          url: tab.url,
          title: tab.title,
          favicon: tab.favicon,
          active: tab.active,
          workspaceId: tab.workspaceId,
          pinned: tab.pinned,
          folderId: tab.folderId,
        }));
      if (session.length > 0) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch { /* storage unavailable: this session stays in memory only */ }
  }, [tabs]);

  function rememberClosed(tab: Tab) {
    closedTabsRef.current.push({
      url: tab.url || tab.initialUrl || "",
      title: tab.title,
      workspaceId: tab.workspaceId,
      pinned: tab.pinned,
      folderId: tab.folderId,
      favicon: tab.favicon,
      internalPage: tab.internalPage,
      pdfPath: tab.pdfPath,
    });
    if (closedTabsRef.current.length > MAX_CLOSED_TABS) {
      closedTabsRef.current.shift();
    }
  }

  function addTab(
    url = "",
    title?: string,
    workspaceIdOverride?: string,
    options?: { background?: boolean },
  ) {
    const newId = nextTabIdRef.current++;
    const targetWs = workspaceIdOverride ?? activeWorkspaceIdRef.current;
    const activate = targetWs === activeWorkspaceIdRef.current && !options?.background;
    if (activate) activeTabIdRef.current = newId;

    // An axiom:// URL (e.g. "axiom://downloads") is an *internal* page, not a
    // web page to load. Detect it here so the new tab renders the React page
    // component instead of a <webview> that tries to fetch the axiom:// URL.
    const internalMatch = url.match(/^axiom:\/\/(settings|history|bookmarks|downloads|workspaces)$/i);
    const internalPage = internalMatch
      ? (internalMatch[1].toLowerCase() as InternalPageId)
      : undefined;
    const internalTitle =
      internalPage === 'settings' ? 'Settings'
      : internalPage === 'history' ? 'History'
      : internalPage === 'bookmarks' ? 'Bookmarks'
      : internalPage === 'downloads' ? 'Downloads'
      : internalPage === 'workspaces' ? 'Workspaces'
      : undefined;

    setTabs((currentTabs) => [
      ...currentTabs.map((tab) => (activate ? { ...tab, active: false } : tab)),
      {
        id: newId,
        title: title ?? internalTitle ?? (url ? hostnameOf(url) : "New Tab"),
        active: activate,
        url,
        initialUrl: internalPage ? undefined : url || undefined,
        mountedWebviewUrl: internalPage ? undefined : url || undefined,
        internalPage,
        workspaceId: targetWs,
        lastActiveAt: Date.now(),
      },
    ]);
    return newId;
  }

  // Open a local PDF file in its own in-app tab (rendered by PdfViewer).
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
        workspaceId: activeWorkspaceIdRef.current,
      },
    ]);
  }

  function closeTab(id: number) {
    const closedIndex = tabs.findIndex((tab) => tab.id === id);
    if (closedIndex < 0) return;
    const closingTab = tabs[closedIndex];
    // Don't re-close a tab that's already animating out.
    if (closingTab.closing) return;

    const wsId = closingTab.workspaceId ?? activeWorkspaceIdRef.current;
    const wsTabs = tabs.filter((tab) => (tab.workspaceId ?? activeWorkspaceIdRef.current) === wsId && !tab.closing);
    if (wsTabs.length <= 1) return;

    if (closingTab.initialUrl || closingTab.internalPage || closingTab.pdfPath) {
      rememberClosed(closingTab);
    }

    const closedTabWasActive = closingTab.active;
    const wsClosedIndex = wsTabs.findIndex((tab) => tab.id === id);
    const remainingWsTabs = wsTabs.filter((tab) => tab.id !== id);

    if (closedTabWasActive) {
      const nextActiveIndex = Math.min(Math.max(0, wsClosedIndex), remainingWsTabs.length - 1);
      const nextActiveTab = remainingWsTabs[nextActiveIndex];
      activeTabIdRef.current = nextActiveTab.id;
    }

    // Phase 1: mark the tab as closing so it plays the exit animation.
    setTabs((current) => current.map((tab) => {
      if (tab.id === id) return { ...tab, closing: true, active: false };
      if (closedTabWasActive) return { ...tab, active: tab.id === activeTabIdRef.current };
      return tab;
    }));

    // Phase 2: after the exit animation, remove the tab from state.
    window.setTimeout(() => {
      setTabs((current) => {
        const filtered = current.filter((tab) => tab.id !== id);
        const remainingInWs = filtered.filter(
          (tab) => (tab.workspaceId ?? activeWorkspaceIdRef.current) === wsId,
        );
        if (remainingInWs.length === 0) {
          const newId = nextTabIdRef.current++;
          if (wsId === activeWorkspaceIdRef.current) activeTabIdRef.current = newId;
          return [
            ...filtered,
            {
              id: newId,
              title: "New Tab",
              active: wsId === activeWorkspaceIdRef.current,
              url: "",
              workspaceId: wsId,
            },
          ];
        }
        return filtered;
      });
    }, 180);
  }

  // Shared by "close others" / "close tabs to the right": plays the same
  // two-phase exit animation as closeTab.
  function removeTabs(targets: Tab[], anchorId: number) {
    if (targets.length === 0) return;
    const ids = new Set(targets.map((tab) => tab.id));
    for (const tab of targets) {
      if (tab.initialUrl || tab.internalPage || tab.pdfPath) rememberClosed(tab);
    }
    const activeClosed = targets.some((tab) => tab.active);
    if (activeClosed) activeTabIdRef.current = anchorId;

    setTabs((current) => current.map((tab) => {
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
    const wsId = anchor.workspaceId ?? activeWorkspaceIdRef.current;
    removeTabs(
      tabs.filter(
        (tab) =>
          (tab.workspaceId ?? activeWorkspaceIdRef.current) === wsId &&
          tab.id !== id &&
          !tab.closing &&
          !tab.pinned,
      ),
      id,
    );
  }

  function closeTabsToRight(id: number) {
    const anchor = tabs.find((tab) => tab.id === id && !tab.closing);
    if (!anchor) return;
    const wsId = anchor.workspaceId ?? activeWorkspaceIdRef.current;
    const wsTabs = tabs.filter(
      (tab) => (tab.workspaceId ?? activeWorkspaceIdRef.current) === wsId && !tab.closing,
    );
    const wsIndex = wsTabs.findIndex((tab) => tab.id === id);
    if (wsIndex < 0) return;
    removeTabs(wsTabs.filter((tab, i) => i > wsIndex && !tab.pinned), id);
  }

  function duplicateTab(id: number) {
    const tab = tabs.find((t) => t.id === id && !t.closing);
    if (!tab) return;
    addTab(tab.url, tab.url ? tab.title : undefined, tab.workspaceId);
  }

  function togglePinTab(id: number) {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== id) return tab;
        const nextPinned = !tab.pinned;
        return {
          ...tab,
          pinned: nextPinned,
          ...(nextPinned ? { folderId: undefined } : {}),
        };
      }),
    );
  }

  function moveTabToFolder(tabId: number, folderId: string | undefined) {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== tabId) return tab;
        return {
          ...tab,
          folderId,
          ...(folderId ? { pinned: false } : {}),
        };
      }),
    );
  }

  function clearFolderFromTabs(folderId: string) {
    setTabs((prev) =>
      prev.map((tab) => (tab.folderId === folderId ? { ...tab, folderId: undefined } : tab)),
    );
  }

  function moveTabToWorkspace(tabId: number, targetWorkspaceId: string) {
    const target = tabs.find((t) => t.id === tabId && !t.closing);
    if (!target) return;
    const sourceWsId = target.workspaceId ?? activeWorkspaceIdRef.current;
    if (sourceWsId === targetWorkspaceId) return;

    const sourceRemaining = tabs.filter(
      (t) =>
        (t.workspaceId ?? activeWorkspaceIdRef.current) === sourceWsId &&
        t.id !== tabId &&
        !t.closing,
    );

    const movedWasActive = target.active;
    let nextActiveId = activeTabIdRef.current;
    let spawnNewTabInSource = false;

    if (sourceRemaining.length === 0) {
      spawnNewTabInSource = true;
      if (movedWasActive) {
        nextActiveId = nextTabIdRef.current++;
        activeTabIdRef.current = nextActiveId;
      }
    } else if (movedWasActive) {
      nextActiveId = sourceRemaining[0].id;
      activeTabIdRef.current = nextActiveId;
    }

    setTabs((prev) => {
      const updated = prev.map((t) => {
        if (t.id === tabId) {
          return { ...t, workspaceId: targetWorkspaceId, folderId: undefined, active: false };
        }
        if (movedWasActive) {
          return { ...t, active: t.id === nextActiveId };
        }
        return t;
      });
      if (spawnNewTabInSource) {
        const newId = movedWasActive ? nextActiveId : nextTabIdRef.current++;
        updated.push({
          id: newId,
          title: "New Tab",
          active: movedWasActive,
          url: "",
          workspaceId: sourceWsId,
        });
      }
      return updated;
    });
  }

  function switchWorkspace(targetWorkspaceId: string): number {
    const currentWsId = activeWorkspaceIdRef.current;
    lastActiveTabByWorkspaceRef.current[currentWsId] = activeTabIdRef.current;
    activeWorkspaceIdRef.current = targetWorkspaceId;

    const targetTabs = tabs.filter(
      (t) => (t.workspaceId ?? currentWsId) === targetWorkspaceId && !t.closing,
    );

    if (targetTabs.length === 0) {
      const newId = nextTabIdRef.current++;
      activeTabIdRef.current = newId;
      lastActiveTabByWorkspaceRef.current[targetWorkspaceId] = newId;
      setTabs((prev) => [
        ...prev.map((t) => ({ ...t, active: false })),
        {
          id: newId,
          title: "New Tab",
          active: true,
          url: "",
          workspaceId: targetWorkspaceId,
        },
      ]);
      return newId;
    }

    const rememberedId = lastActiveTabByWorkspaceRef.current[targetWorkspaceId];
    const nextTab =
      targetTabs.find((t) => t.id === rememberedId) ?? targetTabs[0];
    activeTabIdRef.current = nextTab.id;
    lastActiveTabByWorkspaceRef.current[targetWorkspaceId] = nextTab.id;
    setTabs((prev) => prev.map((t) => ({ ...t, active: t.id === nextTab.id })));
    return nextTab.id;
  }

  function reassignWorkspaceTabs(deletedWorkspaceId: string, fallbackWorkspaceId: string) {
    setTabs((prev) =>
      prev.map((t) =>
        t.workspaceId === deletedWorkspaceId ? { ...t, workspaceId: fallbackWorkspaceId } : t,
      ),
    );
  }

  function selectTab(id: number) {
    activeTabIdRef.current = id;
    const now = Date.now();
    setTabs((currentTabs) =>
      currentTabs.map((tab) =>
        tab.id === id
          ? { ...tab, active: true, sleeping: false, lastActiveAt: now }
          : { ...tab, active: false },
      ),
    );
  }

  function toggleMuteTab(id: number): boolean {
    const target = tabs.find((t) => t.id === id);
    const nextMuted = !target?.muted;
    setTabs((prev) =>
      prev.map((tab) => (tab.id === id ? { ...tab, muted: nextMuted } : tab)),
    );
    return nextMuted;
  }

  function sleepTab(id: number) {
    setTabs((prev) =>
      prev.map((tab) => {
        if (
          tab.id !== id ||
          tab.active ||
          tab.pinned ||
          !tab.initialUrl ||
          tab.internalPage
        ) {
          return tab;
        }
        return { ...tab, sleeping: true, loading: false, audible: false };
      }),
    );
  }

  function wakeTab(id: number) {
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === id ? { ...tab, sleeping: false, lastActiveAt: Date.now() } : tab,
      ),
    );
  }

  function setTabThumbnail(id: number, thumbnail: string) {
    setTabs((prev) =>
      prev.map((tab) => (tab.id === id ? { ...tab, thumbnail } : tab)),
    );
  }

  function reopenClosedTab(
    validWorkspaceIds?: ReadonlyArray<string> | ReadonlySet<string>,
  ): Tab | undefined {
    const resolveWorkspaceId = (workspaceId: string | undefined): string => {
      if (!workspaceId) return activeWorkspaceIdRef.current;
      if (!validWorkspaceIds) return workspaceId;
      const exists = Array.isArray(validWorkspaceIds)
        ? validWorkspaceIds.includes(workspaceId)
        : (validWorkspaceIds as ReadonlySet<string>).has(workspaceId);
      return exists ? workspaceId : activeWorkspaceIdRef.current;
    };

    const entry = closedTabsRef.current.pop();
    if (entry) {
      const targetWs = resolveWorkspaceId(entry.workspaceId);
      const isInternal = Boolean(entry.internalPage || entry.pdfPath);
      const newId = nextTabIdRef.current++;
      activeTabIdRef.current = newId;
      const reopenedTab: Tab = {
        id: newId,
        title: entry.title,
        active: true,
        url: entry.url,
        initialUrl: isInternal ? undefined : entry.url || undefined,
        mountedWebviewUrl: isInternal ? undefined : entry.url || undefined,
        internalPage: entry.internalPage,
        ...(entry.pdfPath ? { pdfPath: entry.pdfPath } : {}),
        workspaceId: targetWs,
        ...(entry.pinned ? { pinned: true } : {}),
        ...(entry.folderId && !entry.pinned ? { folderId: entry.folderId } : {}),
        ...(entry.favicon ? { favicon: entry.favicon } : {}),
        lastActiveAt: Date.now(),
      };
      setTabs((currentTabs) => [
        ...currentTabs.map((tab) => ({ ...tab, active: false })),
        reopenedTab,
      ]);
      return reopenedTab;
    }

    const session = pendingSessionRef.current;
    if (session.length === 0) return undefined;
    pendingSessionRef.current = [];

    const restored: Tab[] = session.map((item) => {
      const id = nextTabIdRef.current++;
      return {
        id,
        title: item.title,
        active: false,
        url: item.url,
        initialUrl: item.url,
        mountedWebviewUrl: item.url,
        workspaceId: resolveWorkspaceId(item.workspaceId),
        ...(item.pinned ? { pinned: true } : {}),
        ...(item.folderId && !item.pinned ? { folderId: item.folderId } : {}),
        ...(item.favicon ? { favicon: item.favicon } : {}),
      };
    });
    const activeIndex = Math.max(0, session.findIndex((item) => item.active === true));
    const activeRestored = restored[activeIndex];
    const activeId = activeRestored.id;
    activeTabIdRef.current = activeId;
    const nextTabs = restored.map((tab) => ({ ...tab, active: tab.id === activeId }));
    setTabs(nextTabs);
    return nextTabs[activeIndex];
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
    togglePinTab,
    toggleMuteTab,
    sleepTab,
    wakeTab,
    setTabThumbnail,
    moveTabToFolder,
    clearFolderFromTabs,
    moveTabToWorkspace,
    switchWorkspace,
    reassignWorkspaceTabs,
    activeTabId: activeTab?.id ?? tabs[0]?.id ?? 1,
  };
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
